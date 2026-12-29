import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, test } from 'vitest';

import { ballFields, makeEvent, reduceInnings } from '@/domain/scoring';
import type { MatchBundle } from '@/domain/types';
import { as, createDb, newUser, rpc } from './support/db';

let pg: PGlite;
type User = Awaited<ReturnType<typeof newUser>>;
let asha: User, ben: User;
const createTeam = async (u: User, name: string) => {
  const id = randomUUID();
  await as(pg, u.uid, 'insert into teams (id, owner_id, name) values ($1, $2, $3)', [id, u.profile.id, name]);
  return id;
};
const manual = (p: string, n = 11) => Array.from({ length: n }, (_, i) => ({ name: `${p} ${i + 1}` }));

beforeAll(async () => {
  pg = await createDb({ seed: true });
  asha = await newUser(pg, 'Asha Rao', 'all_rounder');
  ben = await newUser(pg, 'Ben Stone', 'bowler');
});

describe('access control', () => {
  test('no session means no data', async () => {
    await expect(as(pg, null, 'select * from teams')).rejects.toThrow(/permission denied/);
    await expect(rpc(pg, null, 'my_teams')).rejects.toThrow(/permission denied/);
  });
  test('profiles are private and cannot be edited or forged by others', async () => {
    expect(await as(pg, ben.uid, 'select id from profiles')).toHaveLength(1);
    expect(await as(pg, ben.uid, `update profiles set full_name = 'Hacked' where id = $1 returning id`, [asha.profile.id])).toHaveLength(0);
    await expect(as(pg, ben.uid, `insert into profiles (user_id, full_name, role) values ($1, 'Fake', 'batter')`, [asha.uid])).rejects.toThrow();
    await expect(as(pg, ben.uid, `update profiles set player_code = 'PL-AAAAAA'`)).rejects.toThrow(/permission denied/);
    await expect(as(pg, ben.uid, `update players set full_name = 'x'`)).rejects.toThrow(/permission denied/);
  });
  test('scores and statistics cannot be written directly', async () => {
    for (const t of ['matches', 'innings', 'ball_events', 'batting_stats', 'bowling_stats', 'fielding_stats', 'tournament_standings', 'tournament_fixtures', 'match_players']) {
      await expect(as(pg, asha.uid, `delete from ${t}`), t).rejects.toThrow(/permission denied/);
    }
    await expect(as(pg, asha.uid, 'select * from recovery_codes')).rejects.toThrow(/permission denied/);
    await expect(as(pg, asha.uid, 'select * from push_tokens')).rejects.toThrow(/permission denied/);
    await expect(rpc(pg, asha.uid, 'private.finish_match', { p_match_id: randomUUID(), p: {} })).rejects.toThrow(/permission denied/);
  });
  test('storage writes stay in your own folder', async () => {
    await as(pg, asha.uid, `insert into storage.objects (bucket_id, name) values ('media', $1)`, [`${asha.uid}/a.jpg`]);
    await expect(as(pg, ben.uid, `insert into storage.objects (bucket_id, name) values ('media', $1)`, [`${asha.uid}/b.jpg`])).rejects.toThrow(/row-level security/);
  });
});

describe('teams', () => {
  test('three-team limit, freed by deletion', async () => {
    const u = await newUser(pg, 'Cara Lim');
    const ids = [await createTeam(u, 'One'), await createTeam(u, 'Two'), await createTeam(u, 'Three')];
    await expect(createTeam(u, 'Four')).rejects.toThrow('You can create a maximum of 3 teams.');
    await expect(as(pg, u.uid, 'insert into teams (owner_id, name) values ($1, $2), ($1, $3)', [u.profile.id, 'x4', 'x5'])).rejects.toThrow(/maximum of 3/);
    await as(pg, u.uid, 'delete from teams where id = $1', [ids[0]]);
    await createTeam(u, 'Four');
    await expect(as(pg, u.uid, 'insert into teams (owner_id, name) values ($1, $2)', [asha.profile.id, 'Not mine'])).rejects.toThrow(/row-level security/);
    await expect(as(pg, u.uid, 'update teams set owner_id = null')).rejects.toThrow(/permission denied/);
  });
  test('squad rules', async () => {
    const team = await createTeam(asha, 'Rules XI');
    const add = (args: object) => rpc<string>(pg, asha.uid, 'add_team_player', { p_team_id: team, ...args });
    const benRow = await add({ p_player_id: ben.playerId, p_squad: 'xi' });
    await expect(add({ p_player_id: ben.playerId })).rejects.toThrow(/already in this team/);
    for (const m of manual('Mo', 10)) await add({ p_manual: m, p_squad: 'xi' });
    await expect(add({ p_manual: { name: 'Twelfth' }, p_squad: 'xi' })).rejects.toThrow(/already has 11/);
    const reserve = await add({ p_manual: { name: 'Twelfth', jersey_number: 12 }, p_squad: 'reserve' });
    await rpc(pg, asha.uid, 'update_team_player', { p_id: reserve, p_patch: {}, p_swap_with: benRow });
    await rpc(pg, asha.uid, 'update_team_player', { p_id: reserve, p_patch: { is_captain: true } });
    await rpc(pg, asha.uid, 'update_team_player', { p_id: benRow, p_patch: { is_captain: true, display_name: 'Benny', jersey_number: 99 } });
    const t = await rpc(pg, asha.uid, 'get_team', { p_team_id: team });
    expect(t.players.filter((p: any) => p.squad === 'xi')).toHaveLength(11);
    expect(t.players.filter((p: any) => p.is_captain).map((p: any) => p.name)).toEqual(['Benny']);
    // Team-specific edits never reach the player's own profile.
    expect((await as(pg, ben.uid, 'select full_name, jersey_number from profiles'))[0]).toEqual({ full_name: 'Ben Stone', jersey_number: null });
    await expect(rpc(pg, ben.uid, 'add_team_player', { p_team_id: team, p_manual: { name: 'Sneaky' } })).rejects.toThrow(/owner or a manager/);
    await rpc(pg, asha.uid, 'update_team_player', { p_id: benRow, p_patch: { is_manager: true } });
    await rpc(pg, ben.uid, 'update_team_player', { p_id: reserve, p_patch: { jersey_number: 5 } });
    await expect(rpc(pg, ben.uid, 'update_team_player', { p_id: benRow, p_patch: { is_manager: true } })).rejects.toThrow(/owner can choose/);
    await rpc(pg, asha.uid, 'add_team_player', { p_team_id: team, p_replace: reserve, p_manual: { name: 'Swap In' } });
    expect(await as(pg, ben.uid, `select type from notifications`)).toEqual([{ type: 'team_invitation' }]);
    await rpc(pg, ben.uid, 'leave_team', { p_team_id: team });
    expect((await rpc(pg, asha.uid, 'get_team', { p_team_id: team })).players.some((p: any) => p.player_id === ben.playerId)).toBe(false);
  });
});

test('search by name, partial id and exact id; hidden players only by exact id', async () => {
  const q = async (s: string) => (await as<any>(pg, asha.uid, 'select * from search_all($1)', [s]));
  expect((await q('ben st')).map((r) => r.name)).toContain('Ben Stone');
  expect((await q('harbour'))[0]).toMatchObject({ kind: 'team', name: 'Demo Harbour Hawks' });
  expect(await q('%')).toHaveLength(0);
  expect(await q('%%')).toHaveLength(0);
  await as(pg, ben.uid, 'update profiles set is_searchable = false');
  expect(await q('Ben Stone')).toHaveLength(0);
  expect((await q(ben.profile.player_code.toLowerCase()))[0].name).toBe('Ben Stone');
  await as(pg, ben.uid, 'update profiles set is_searchable = true');
});

test('recovery code moves the account once', async () => {
  const old = await newUser(pg, 'Dia Shah');
  await createTeam(old, 'Movers');
  const code = await rpc<string>(pg, old.uid, 'create_recovery_code');
  const fresh = (await pg.query<{ id: string }>('insert into auth.users default values returning id')).rows[0].id;
  await expect(rpc(pg, fresh, 'recover_account', { p_code: 'WRONG-WRONG-WRONG-WRONG' })).rejects.toThrow(/not valid/);
  expect(await rpc(pg, fresh, 'recover_account', { p_code: ` ${code.toLowerCase()} ` })).toBe(old.profile.id);
  expect(await rpc<any[]>(pg, fresh, 'my_teams')).toHaveLength(1);
  expect(await rpc<any[]>(pg, old.uid, 'my_teams')).toHaveLength(0);
  await expect(rpc(pg, old.uid, 'recover_account', { p_code: code })).rejects.toThrow(/already used/);
});

describe('live scoring', () => {
  let id: string, team: string;
  const op = (type: string, data: object = {}) => ({ op_id: randomUUID(), type, data });
  const send = (u: User, ...ops: object[]) => rpc(pg, u.uid, 'apply_match_ops', { p_match_id: id, p_ops: ops });
  const bundle = (u = asha) => rpc<MatchBundle>(pg, u.uid, 'get_match', { p_match_id: id });
  const args = (over: object = {}) => ({ p: {
    id: randomUUID(), type: 'friendly', format: 't5', scheduled_at: new Date().toISOString(),
    side_a: { team_id: team, players: [{ player_id: asha.playerId }, ...manual('Red', 10)] }, side_b: { name: 'Blues', players: manual('Blue') }, ...over } });
  beforeAll(async () => {
    await pg.exec('delete from teams where owner_id is not null');
    team = await createTeam(asha, 'Reds');
    id = await rpc(pg, asha.uid, 'create_match', args());
  });

  test('creation rules', async () => {
    const a = args();
    expect(await rpc(pg, asha.uid, 'create_match', a)).toBe(await rpc(pg, asha.uid, 'create_match', a));
    await expect(rpc(pg, ben.uid, 'create_match', args())).rejects.toThrow(/your own teams/);
    await expect(rpc(pg, asha.uid, 'create_match', args({ side_b: { name: 'Blues', players: [{ player_id: asha.playerId }] } }))).rejects.toThrow(/both teams/);
    await expect(rpc(pg, asha.uid, 'create_match', args({ side_b: { name: 'Blues', players: manual('B', 12) } }))).rejects.toThrow(/no more than 11/);
  });
  test('a standard match needs exactly eleven a side', async () => {
    const short = await rpc<string>(pg, asha.uid, 'create_match', args({ side_b: { name: 'Blues', players: manual('B', 10) } }));
    const start = [op('start', { toss_winner: 'a', toss_decision: 'bat' })];
    await expect(rpc(pg, asha.uid, 'apply_match_ops', { p_match_id: short, p_ops: start })).rejects.toThrow('Blues needs exactly 11 playing players (has 10)');
    await rpc(pg, asha.uid, 'update_match', { p_match_id: short, p: { side_b: manual('B', 11) } });
    await rpc(pg, asha.uid, 'apply_match_ops', { p_match_id: short, p_ops: start });
  });
  test('only scorers score, in order, and never twice', async () => {
    const b = await bundle();
    const A = b.players.filter((p) => p.side === 'a'), B = b.players.filter((p) => p.side === 'b');
    const innId = randomUUID();
    const start = [op('start', { toss_winner: 'a', toss_decision: 'bat' }),
      op('start_innings', { id: innId, number: 1, batting_side: 'a', opening_striker: A[0].id, opening_non_striker: A[1].id, opening_bowler: B[0].id })];
    await expect(send(ben, ...start)).rejects.toThrow(/authorized scorer/);
    await send(asha, ...start);
    const ball = async (runsBat: number) => {
      const cur = (await bundle()).innings[0];
      return op('event', makeEvent(cur, randomUUID(), ballFields(reduceInnings(cur, b.players, 11), { delivery: 'legal', runsBat })));
    };
    const four = await ball(4);
    const stale = await ball(6); // built from the same state by a second device
    await send(asha, four);
    await send(asha, four);
    expect((await bundle()).match.score_a).toBe(4);
    await expect(send(asha, stale)).rejects.toMatchObject({ hint: 'SYNC_CONFLICT' });
    // A failed batch leaves nothing behind.
    const good = await ball(1);
    await expect(send(asha, good, op('nonsense'))).rejects.toThrow(/Unknown operation/);
    expect((await bundle()).match.score_a).toBe(4);
    await send(asha, op('pause'));
    await expect(send(asha, good)).rejects.toThrow(/Resume/);
    await send(asha, op('resume'), good);
    await rpc(pg, asha.uid, 'set_match_scorer', { p_match_id: id, p_player_id: ben.playerId, p_allowed: true });
    await send(ben, await ball(2));
    expect((await bundle(ben)).match.score_a).toBe(7);
    const wrong = await ball(1);
    (wrong as any).data.bowler_id = A[5].id;
    await expect(send(asha, wrong)).rejects.toThrow(/right team/);
    await expect(send(asha, op('complete', {}))).rejects.toThrow(/Both innings/);
    await send(asha, op('complete', { abandoned: true }));
    expect((await bundle()).match).toMatchObject({ status: 'completed', result_type: 'no_result' });
    await expect(send(asha, op('pause'))).rejects.toMatchObject({ hint: 'SYNC_CONFLICT' });
  });
  test('deleting the team keeps the match and career record', async () => {
    await as(pg, asha.uid, 'delete from teams where id = $1', [team]);
    expect((await bundle()).match).toMatchObject({ team_a_id: null, team_a_name: 'Reds', score_a: 7 });
    const p = await rpc(pg, asha.uid, 'get_player', { p_player_id: asha.playerId });
    expect(p.stats).toMatchObject({ matches: 1, batting: { runs: 5, balls: 2, fours: 1 } });
    await as(pg, asha.uid, `update profiles set role = 'bowler', show_stats = false`);
    expect((await rpc(pg, asha.uid, 'get_player', { p_player_id: asha.playerId })).stats.batting.runs).toBe(5);
    expect((await rpc(pg, ben.uid, 'get_player', { p_player_id: asha.playerId })).stats).toBeNull();
  });
});
