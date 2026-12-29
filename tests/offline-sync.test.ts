// The phone's real scoring store and SQLite code, talking to the real SQL functions over a bad connection.
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, expect, test, vi } from 'vitest';

import type { MatchBundle, MatchOp } from '@/domain/types';
import { createDb, newUser, rpc } from './support/db';
import { playMatch, rng } from './support/sim';

const net = vi.hoisted(() => ({ mode: 'ok' as 'ok' | 'down' | 'flaky', rand: (() => 0) as () => number, apply: null as any, get: null as any, calls: 0 }));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const d = new DatabaseSync(':memory:');
    const flat = (a: any[]) => (Array.isArray(a[0]) ? a[0] : a);
    return {
      execAsync: async (sql: string) => d.exec(sql),
      runAsync: async (sql: string, ...a: any[]) => d.prepare(sql).run(...flat(a)),
      getFirstAsync: async (sql: string, ...a: any[]) => d.prepare(sql).get(...flat(a)) ?? null,
      getAllAsync: async (sql: string, ...a: any[]) => d.prepare(sql).all(...flat(a)),
      withTransactionAsync: async (fn: () => Promise<void>) => {
        d.exec('BEGIN');
        try { await fn(); d.exec('COMMIT'); } catch (e) { d.exec('ROLLBACK'); throw e; }
      },
    };
  },
}));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'android' } }));
vi.mock('@react-native-community/netinfo', () => ({ default: { addEventListener: () => () => undefined } }));
vi.mock('@/lib/id', () => ({ newId: () => randomUUID() }));
vi.mock('@/lib/query', () => ({ queryClient: { setQueryData: () => undefined, invalidateQueries: async () => undefined } }));
vi.mock('@/services/api', () => ({
  matchApi: {
    apply: async (id: string, ops: MatchOp[]) => {
      net.calls++;
      if (net.mode === 'down') throw new TypeError('Network request failed');
      const roll = net.mode === 'flaky' ? net.rand() : 1;
      if (roll < 0.25) throw new TypeError('Network request failed');
      const result = await net.apply(id, ops);
      // The server saved it, but the phone never hears back: the case that causes double scoring.
      if (roll < 0.5) throw new TypeError('Network request failed');
      return result;
    },
    get: async (id: string) => {
      if (net.mode === 'down') throw new TypeError('Network request failed');
      return net.get(id);
    },
  },
}));

const { useScoring, syncAll, syncMatch } = await import('@/store/scoring');
const { localDb } = await import('@/lib/local-db');

let pg: PGlite, uid: string, team: string;
beforeAll(async () => {
  pg = await createDb();
  uid = (await newUser(pg, 'Asha Rao')).uid;
  team = (await pg.query<{ id: string }>(`insert into teams (owner_id, name) select id, 'Reds' from profiles returning id`)).rows[0].id;
  net.apply = (id: string, ops: MatchOp[]) => rpc(pg, uid, 'apply_match_ops', { p_match_id: id, p_ops: ops });
  net.get = (id: string) => rpc(pg, uid, 'get_match', { p_match_id: id });
});

async function newMatch() {
  const id = randomUUID();
  const side = (p: string) => Array.from({ length: 5 }, (_, i) => ({ name: `${p} Player ${i + 1}` }));
  await rpc(pg, uid, 'create_match', { p: { id, type: 'friendly', format: 'custom', overs: 3, players_per_side: 5, scheduled_at: new Date().toISOString(),
    side_a: { team_id: team, players: side('Red') }, side_b: { name: 'Blues', players: side('Blue') } } });
  return id;
}
const score = (ops: MatchOp[]) => ops.forEach(({ op_id, ...op }) => useScoring.getState().dispatch(op as any));
const settle = async (id: string) => { do { await syncMatch(id); } while (await localDb.pendingCount(id)); };
const same = (server: MatchBundle, local: MatchBundle) => {
  expect(server.innings.map((i) => i.events.map((e) => e.id))).toEqual(local.innings.map((i) => i.events.map((e) => e.id)));
  for (const k of ['status', 'score_a', 'wickets_a', 'balls_a', 'score_b', 'wickets_b', 'balls_b', 'result_text'] as const) expect(server.match[k], k).toEqual(local.match[k]);
};

test('a whole match scored offline, restored after a restart, then synced exactly once', async () => {
  const id = await newMatch();
  await useScoring.getState().open(id);
  const { ops } = playMatch(useScoring.getState().bundle!, rng(4));
  net.mode = 'down';
  score(ops.slice(0, 20));
  await vi.waitFor(async () => expect(await localDb.pendingCount(id)).toBe(20));
  expect((await net.get(id)).match.status).toBe('upcoming');
  // Restart: memory is gone, the device storage is not.
  const before = useScoring.getState().bundle;
  useScoring.setState({ bundle: null, pending: 0 });
  await useScoring.getState().open(id);
  expect(useScoring.getState().bundle).toEqual(before);
  expect(useScoring.getState().pending).toBe(20);
  score(ops.slice(20));
  await vi.waitFor(async () => expect(await localDb.pendingCount(id)).toBe(ops.length));
  net.mode = 'ok';
  await syncAll();
  await settle(id);
  same(await net.get(id), useScoring.getState().bundle!);
  expect(useScoring.getState().sync).toBe('synced');
});

test.each([1, 2, 3])('flaky connection with lost replies never loses or repeats a ball, seed %i', async (seed) => {
  const id = await newMatch();
  await useScoring.getState().open(id);
  const { ops } = playMatch(useScoring.getState().bundle!, rng(seed * 10));
  net.rand = rng(seed);
  net.mode = 'flaky';
  for (const op of ops) {
    score([op]);
    if (net.rand() < 0.2) await new Promise((r) => setTimeout(r, 2));
  }
  await vi.waitFor(async () => expect(await localDb.pendingCount(id)).toBeLessThanOrEqual(ops.length));
  await settle(id);
  net.mode = 'ok';
  await settle(id);
  same(await net.get(id), useScoring.getState().bundle!);
});

test('a second scorer causes a conflict, keeps local balls, and can be resolved', async () => {
  const id = await newMatch();
  await useScoring.getState().open(id);
  const { ops } = playMatch(useScoring.getState().bundle!, rng(77));
  score(ops.slice(0, 6));
  await settle(id);
  const other = JSON.parse(JSON.stringify(ops[6])) as MatchOp;
  other.op_id = randomUUID();
  if (other.type === 'event') other.data.id = randomUUID();
  await net.apply(id, [other]);
  score(ops.slice(6, 9));
  await vi.waitFor(() => expect(useScoring.getState().sync).toBe('conflict'));
  expect(await localDb.pendingCount(id)).toBeGreaterThan(0);
  await useScoring.getState().useServerVersion();
  expect(await localDb.pendingCount(id)).toBe(0);
  same(await net.get(id), useScoring.getState().bundle!);
});
