/// <reference types="node" />
// Runs the real migrations on PGlite (Postgres compiled to WASM), with small
// stand-ins for the parts of Supabase the migrations refer to.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const root = join(import.meta.dirname, '../../supabase');

const SHIM = `
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage; create schema extensions;
  grant usage on schema auth, storage, extensions to authenticated, anon;
  create table auth.users (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  create publication supabase_realtime;
`;

export async function createDb(opts: { seed?: boolean; dataDir?: string } = {}) {
  const pg = await PGlite.create({ dataDir: opts.dataDir, extensions: { pg_trgm } });
  // A saved database already has the schema.
  if ((await pg.query(`select 1 from pg_namespace where nspname = 'private'`)).rows.length) return pg;
  await pg.exec(SHIM);
  const dir = join(root, 'migrations');
  for (const f of readdirSync(dir).sort()) {
    try {
      await pg.exec(readFileSync(join(dir, f), 'utf8'));
    } catch (e) {
      throw new Error(`${f}: ${(e as Error).message}`);
    }
  }
  if (opts.seed) await pg.exec(readFileSync(join(root, 'seed.sql'), 'utf8'));
  return pg;
}

/** Runs statements the way the API does: as the "authenticated" role with a user id, under RLS. */
export async function as<T = any>(pg: PGlite, uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return pg.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return (await tx.query<any>(sql, params)).rows as T[];
  });
}

export async function rpc<T = any>(pg: PGlite, uid: string | null, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const names = Object.keys(args);
  const list = names.map((n, i) => `${n} => $${i + 1}`).join(', ');
  const values = names.map((n) => {
    const v = args[n];
    return v !== null && typeof v === 'object' && !(Array.isArray(v) && v.every((x) => typeof x === 'string')) ? JSON.stringify(v) : v;
  });
  const rows = await as<any>(pg, uid, `select ${fn}(${list}) as r`, values);
  return rows[0]?.r as T;
}

export async function newUser(pg: PGlite, name: string, role = 'batter') {
  const { rows } = await pg.query<{ id: string }>('insert into auth.users default values returning id');
  const uid = rows[0].id;
  const [profile] = await as(pg, uid, 'insert into profiles (user_id, full_name, role) values ($1, $2, $3) returning *', [uid, name, role]);
  const playerId = await rpc<string>(pg, uid, 'get_my_player_id');
  return { uid, profile, playerId };
}
