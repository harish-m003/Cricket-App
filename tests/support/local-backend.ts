// A small stand-in for Supabase, for trying the app without a cloud project:
//   npm run backend:local
//   EXPO_PUBLIC_SUPABASE_URL=http://localhost:54321 EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local npx expo start --web
// It runs the real migrations and enforces the same RLS. Data is kept in memory unless
// LOCAL_BACKEND_DATA names a folder. It does not verify tokens and has no Realtime (the app falls back to polling). Never deploy it.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { as, createDb, rpc } from './db.ts';

const pg = await createDb({ seed: true, dataDir: process.env.LOCAL_BACKEND_DATA });
const files = new Map<string, { type: string; body: Buffer }>();
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

function session(uid: string) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const user = {
    id: uid, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: uid, role: 'authenticated', exp })}.x`;
  return { access_token: token, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: uid, user };
}

function ident(s: string) {
  if (!/^[a-z_]+$/.test(s)) throw new Error(`bad identifier ${s}`);
  return s;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://localhost');
  const send = (status: number, body?: unknown) => {
    res.writeHead(status, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*, authorization',
      'access-control-allow-methods': '*',
      'content-type': 'application/json',
    });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') return send(204);

  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks);
  const json = () => (raw.length ? JSON.parse(raw.toString()) : {});
  let uid: string | null = null;
  try {
    const token = (req.headers.authorization ?? '').replace('Bearer ', '').split('.')[1];
    if (token) uid = JSON.parse(Buffer.from(token, 'base64url').toString()).sub ?? null;
  } catch {
    uid = null;
  }

  try {
    const path = url.pathname;
    if (path === '/auth/v1/signup') {
      const { rows } = await pg.query<{ id: string }>('insert into auth.users default values returning id');
      return send(200, session(rows[0].id));
    }
    if (path === '/auth/v1/token') return send(200, session(json().refresh_token));
    if (path === '/auth/v1/logout') return send(204);
    if (path === '/auth/v1/user') return send(200, session(uid!).user);

    const publicPrefix = '/storage/v1/object/public/';
    if (path.startsWith(publicPrefix)) {
      const f = files.get(path.slice(publicPrefix.length));
      if (!f) return send(404, {});
      res.writeHead(200, { 'content-type': f.type, 'access-control-allow-origin': '*' });
      return res.end(f.body);
    }
    if (path.startsWith('/storage/v1/object/list/')) {
      const { prefix } = json();
      const rows = await as<{ name: string }>(pg, uid, 'select name from storage.objects where starts_with(name, $1)', [`${prefix}/`]);
      return send(200, rows.map((r) => ({ id: r.name, name: r.name.slice(prefix.length + 1) })));
    }
    const objectPrefix = '/storage/v1/object/';
    if (req.method === 'DELETE' && path.startsWith(objectPrefix)) {
      const bucket = path.slice(objectPrefix.length);
      const gone = await as<{ name: string }>(pg, uid, 'delete from storage.objects where bucket_id = $1 and name = any ($2) returning name', [bucket, json().prefixes]);
      for (const g of gone) files.delete(`${bucket}/${g.name}`);
      return send(200, gone);
    }
    if (path.startsWith(objectPrefix)) {
      const key = decodeURIComponent(path.slice(objectPrefix.length));
      const [bucket, ...rest] = key.split('/');
      await as(pg, uid, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, rest.join('/')]);
      files.set(key, { type: String(req.headers['content-type']), body: raw });
      return send(200, { Key: key, Id: randomUUID() });
    }

    const rpcPrefix = '/rest/v1/rpc/';
    if (path.startsWith(rpcPrefix)) {
      const fn = ident(path.slice(rpcPrefix.length));
      const args = json();
      const { rows } = await pg.query<{ s: boolean }>('select bool_or(proretset) as s from pg_proc where proname = $1', [fn]);
      if (!rows[0].s) return send(200, await rpc(pg, uid, fn, args));
      const list = Object.keys(args).map((k, i) => `${ident(k)} => $${i + 1}`).join(', ');
      const wrapped = await as<any>(pg, uid, `select coalesce(json_agg(x), '[]') as r from ${fn}(${list}) x`, Object.values(args));
      return send(200, wrapped[0].r);
    }

    const restPrefix = '/rest/v1/';
    if (path.startsWith(restPrefix)) {
      const table = ident(path.slice(restPrefix.length));
      const params: unknown[] = [];
      const bind = (v: unknown) => {
        params.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
        return `$${params.length}`;
      };
      const where: string[] = [];
      let tail = '';
      for (const [k, v] of url.searchParams) {
        if (k === 'select' || k === 'columns') continue;
        if (k === 'order') {
          const [col, dir] = v.split('.');
          tail = ` order by ${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}${tail}`;
        } else if (k === 'limit' || k === 'offset') tail += ` ${k} ${Number(v)}`;
        else if (v === 'is.null') where.push(`${ident(k)} is null`);
        else if (v.startsWith('eq.')) where.push(`${ident(k)} = ${bind(v.slice(3))}`);
        else throw new Error(`filter not supported: ${k}=${v}`);
      }
      const cond = where.length ? ` where ${where.join(' and ')}` : '';
      const wantsRows = req.method === 'GET' || String(req.headers.prefer).includes('return=representation');
      const back = wantsRows ? ' returning *' : '';
      const body = req.method === 'POST' || req.method === 'PATCH' ? json() : {};
      const cols = Object.keys(body).map(ident);
      const statements: Record<string, () => string> = {
        GET: () => `select * from ${table}${cond}${tail}`,
        POST: () => `insert into ${table} (${cols}) values (${cols.map((c) => bind(body[c]))})${back}`,
        PATCH: () => `update ${table} set ${cols.map((c) => `${c} = ${bind(body[c])}`)}${cond}${back}`,
        DELETE: () => `delete from ${table}${cond}${back}`,
      };
      const rows = await as<any>(pg, uid, statements[req.method!](), params);
      if (String(req.headers.accept).includes('pgrst.object')) {
        if (rows.length === 1) return send(200, rows[0]);
        return send(406, { code: 'PGRST116', message: 'no rows', details: `The result contains ${rows.length} rows` });
      }
      return wantsRows ? send(200, rows) : send(204);
    }
    if (path === '/debug/counts') {
      const tables = ['auth.users', 'storage.objects', 'profiles', 'players', 'teams', 'matches', 'ball_events', 'tournaments', 'tournament_teams', 'notifications', 'recovery_codes'];
      const { rows } = await pg.query<any>(`select ${tables.map((t) => `(select count(*)::int from ${t}) as "${t}"`)}`);
      return send(200, rows[0]);
    }
    send(404, { message: `not implemented: ${path}` });
  } catch (e: any) {
    send(400, { code: e.code ?? 'XX000', message: e.message, hint: e.hint ?? null, details: e.detail ?? null });
  }
});

server.listen(54321, () => console.log('Local backend on http://localhost:54321'));
