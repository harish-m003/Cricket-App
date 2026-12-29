// The phone and the server calculate scores independently. Both must always agree.
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, expect, test } from 'vitest';

import { reduceInnings } from '@/domain/scoring';
import type { MatchBundle } from '@/domain/types';
import { createDb, newUser, rpc } from './support/db';
import { playMatch, rng } from './support/sim';

let pg: PGlite;
let uid: string;
let team: string;
beforeAll(async () => {
  pg = await createDb();
  uid = (await newUser(pg, 'Asha Rao')).uid;
  team = (await pg.query<{ id: string }>(`insert into teams (owner_id, name) select id, 'Reds' from profiles returning id`)).rows[0].id;
});

const squad = (p: string, n: number) => Array.from({ length: n + 2 }, (_, i) => ({ name: `${p} Player ${i + 1}`, role: 'batter', is_playing: i < n, is_keeper: i === 0 }));

async function run(seed: number, overs: number, size: number, forceTie = false) {
  const id = randomUUID();
  await rpc(pg, uid, 'create_match', { p: {
    id, type: 'friendly', format: 'custom', overs, players_per_side: size, scheduled_at: new Date().toISOString(),
    side_a: { team_id: team, players: squad('Red', size) }, side_b: { name: 'Blues', players: squad('Blue', size) },
  } });
  const start = await rpc<MatchBundle>(pg, uid, 'get_match', { p_match_id: id });
  const { bundle, ops } = playMatch(start, rng(seed), { forceTie });
  // Send in uneven batches, repeating some, as a flaky connection would.
  const rand = rng(seed + 1);
  for (let i = 0; i < ops.length; ) {
    const batch = ops.slice(i, i + 1 + Math.floor(rand() * 90));
    await rpc(pg, uid, 'apply_match_ops', { p_match_id: id, p_ops: batch });
    if (rand() < 0.3) await rpc(pg, uid, 'apply_match_ops', { p_match_id: id, p_ops: batch });
    i += batch.length;
  }
  const server = await rpc<any>(pg, uid, 'get_match', { p_match_id: id });
  for (const k of ['status', 'result_type', 'winner_side', 'result_text', 'player_of_match', 'score_a', 'wickets_a', 'balls_a', 'score_b', 'wickets_b', 'balls_b'] as const) {
    expect(server.match[k], k).toEqual(bundle.match[k]);
  }
  expect(server.innings).toHaveLength(bundle.innings.length);
  for (const [n, inn] of bundle.innings.entries()) {
    const s = reduceInnings(inn, bundle.players, size);
    const sv = server.innings[n];
    expect(sv).toMatchObject({
      runs: s.runs, wickets: s.wickets, legal_balls: s.legalBalls, wides: s.extras.wides, noballs: s.extras.noballs,
      byes: s.extras.byes, legbyes: s.extras.legbyes, target: inn.target, end_reason: inn.end_reason,
    });
    expect(sv.events.map((e: any) => e.id)).toEqual(inn.events.map((e) => e.id));
    const rows = async (t: string, cols: string) => (await pg.query<any>(`select match_player_id as id, ${cols} from ${t} where innings_id = $1`, [inn.id])).rows;
    const by = (xs: any[]) => [...xs].sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(by(await rows('batting_stats', 'runs, balls, fours, sixes, is_out, how_out'))).toEqual(by(s.batters.map((b) => ({
      id: b.id, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, is_out: b.out, how_out: b.dismissal?.type ?? 'not_out' }))));
    expect(by(await rows('bowling_stats', 'legal_balls, runs, wickets, maidens, wides, noballs, dots'))).toEqual(by(s.bowlers.map((b) => ({
      id: b.id, legal_balls: b.balls, runs: b.runs, wickets: b.wickets, maidens: b.maidens, wides: b.wides, noballs: b.noballs, dots: b.dots }))));
    expect(by(await rows('fielding_stats', 'catches, stumpings, run_outs'))).toEqual(by(s.fielders.map((f) => ({
      id: f.id, catches: f.catches, stumpings: f.stumpings, run_outs: f.runOuts }))));
  }
  return bundle;
}

test.each([1, 2, 3, 4, 5, 6, 7, 8])('T5-length match, seed %i', async (seed) => { await run(seed, 5, 11); });
test.each([11, 12, 13])('small-sided match, seed %i', async (seed) => { await run(seed, 3, 4); });
test('T20-length match', async () => { await run(21, 20, 11); });
test.each([31, 32, 33])('tie decided by Super Over, seed %i', async (seed) => {
  const b = await run(seed, 2, 11, true);
  expect(b.innings.length).toBeGreaterThan(2);
});
