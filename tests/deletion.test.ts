/// <reference types="node" />
// Deleting something in the app must remove it from the database, without damaging anyone else's record.
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, test } from 'vitest';

import type { MatchBundle } from '@/domain/types';
import { as, createDb, newUser, rpc } from './support/db';
import { playMatch, rng } from './support/sim';

let pg: PGlite;
type User = Awaited<ReturnType<typeof newUser>>;
let asha: User, ben: User;
const count = async (table: string, where = 'true', params: unknown[] = []) => Number((await pg.query<{ c: string }>(`select count(*) as c from ${table} where ${where}`, params)).rows[0].c);
const manual = (p: string, n: number) => Array.from({ length: n }, (_, i) => ({ name: `${p} ${i + 1}` }));

beforeEach(async () => {
  pg = await createDb();
  asha = await newUser(pg, 'Asha Rao');
  ben = await newUser(pg, 'Ben Stone');
});

async function team(u: User, name: string, players: object[] = []) {
  const id = randomUUID();
  await as(pg, u.uid, `insert into teams (id, owner_id, name, logo_url) values ($1, $2, $3, 'https://x/logo.jpg')`, [id, u.profile.id, name]);
  for (const p of players) await rpc(pg, u.uid, 'add_team_player', { p_team_id: id, p_squad: 'xi', ...p });
  return id;
}
async function match(u: User, teamId: string, a: object[], b: object[], opponent: string | null = null, play = true) {
  const id = randomUUID();
  await rpc(pg, u.uid, 'create_match', { p: { id, type: 'friendly', format: 'custom', overs: 1, players_per_side: 2, scheduled_at: new Date().toISOString(), side_a: { team_id: teamId, players: a }, side_b: { team_id: opponent, name: 'Blues', players: b } } });
  if (play) {
    const { ops } = playMatch(await rpc<MatchBundle>(pg, u.uid, 'get_match', { p_match_id: id }), rng(3));
    await rpc(pg, u.uid, 'apply_match_ops', { p_match_id: id, p_ops: ops });
  }
  return id;
}
const runs = async (u: User) => (await rpc<any>(pg, u.uid, 'get_player', { p_player_id: u.playerId })).stats;

describe('matches', () => {
  test('deleting a match removes every trace of it', async () => {
    const t = await team(asha, 'Reds');
    const id = await match(asha, t, [{ player_id: asha.playerId }, ...manual('Red', 1)], [{ player_id: ben.playerId }, ...manual('Blue', 1)]);
    expect((await runs(ben)).matches).toBe(1);
    expect(await count('notifications', `data ->> 'match_id' = $1`, [id])).toBeGreaterThan(0);
    await expect(rpc(pg, ben.uid, 'delete_match', { p_match_id: id })).rejects.toThrow(/Only the person who created/);
    await rpc(pg, asha.uid, 'delete_match', { p_match_id: id });
    for (const tb of ['matches', 'match_players', 'innings', 'ball_events', 'batting_stats', 'bowling_stats', 'fielding_stats', 'match_scorers', 'private.match_ops']) expect(await count(tb), tb).toBe(0);
    expect(await count('notifications', `data ->> 'match_id' = $1`, [id])).toBe(0);
    expect(await count('players', 'profile_id is null')).toBe(0); // the typed-in players went too
    expect((await runs(ben)).matches).toBe(0);
    await rpc(pg, asha.uid, 'delete_match', { p_match_id: id }); // a repeated tap is harmless
  });
  test('scoring a deleted match says so', async () => {
    const id = await match(asha, await team(asha, 'Reds'), manual('R', 2), manual('B', 2), null, false);
    await rpc(pg, asha.uid, 'delete_match', { p_match_id: id });
    await expect(rpc(pg, asha.uid, 'apply_match_ops', { p_match_id: id, p_ops: [{ op_id: randomUUID(), type: 'pause', data: {} }] })).rejects.toThrow('Match not found.');
  });
  test('typed-in players used elsewhere survive', async () => {
    const t = await team(asha, 'Reds', [{ p_manual: { name: 'Shared Sam' } }, { p_manual: { name: 'Only Olly' } }]);
    const ps = (await rpc<any>(pg, asha.uid, 'get_team', { p_team_id: t })).players;
    const id = await match(asha, t, ps.map((p: any) => ({ player_id: p.player_id, name: p.name })), manual('B', 2));
    await rpc(pg, asha.uid, 'delete_match', { p_match_id: id });
    expect(await count('players', 'profile_id is null')).toBe(2);
    await as(pg, asha.uid, 'delete from team_players where id = $1', [ps[1].id]);
    expect((await pg.query<any>('select full_name from players where profile_id is null')).rows).toEqual([{ full_name: 'Shared Sam' }]);
  });
});

test('deleting a team removes it, its squad and its logo, and keeps finished matches', async () => {
  const t = await team(asha, 'Reds', [{ p_player_id: ben.playerId }, { p_manual: { name: 'Bench Bob' } }]);
  const id = await match(asha, t, [{ player_id: asha.playerId }, ...manual('R', 1)], manual('B', 2));
  await as(pg, asha.uid, 'delete from teams where id = $1', [t]);
  expect([await count('teams'), await count('team_players'), await count('players', `full_name = 'Bench Bob'`)]).toEqual([0, 0, 0]);
  expect((await rpc<any>(pg, asha.uid, 'get_match', { p_match_id: id })).match).toMatchObject({ team_a_name: 'Reds', team_a_logo: null, team_a_id: null });
  expect(await count('notifications', `data ->> 'team_id' = $1`, [t])).toBe(0);
  expect((await runs(asha)).matches).toBe(1);
});

test('changing or removing a photo updates old scorecards', async () => {
  await as(pg, asha.uid, `update profiles set photo_url = 'https://x/a.jpg'`);
  await match(asha, await team(asha, 'Reds'), [{ player_id: asha.playerId }, ...manual('R', 1)], manual('B', 2));
  expect(await count('match_players', `photo_url = 'https://x/a.jpg'`)).toBe(1);
  await as(pg, asha.uid, 'update profiles set photo_url = null');
  await as(pg, asha.uid, `update teams set logo_url = 'https://x/new.jpg'`);
  expect(await count('match_players', 'photo_url is not null')).toBe(0);
  expect(await count('matches', `team_a_logo = 'https://x/new.jpg'`)).toBe(1);
});

describe('tournaments', () => {
  async function tournament() {
    const id = randomUUID();
    await as(pg, asha.uid, `insert into tournaments (id, organizer_id, name, organizer_name, start_date, end_date, team_count, overs, players_per_side, format) values ($1, $2, 'City Cup', 'Asha', '2027-01-01', '2027-01-09', 3, 1, 2, 'league')`, [id, asha.profile.id]);
    const tt: string[] = [];
    for (const n of ['One', 'Two', 'Three']) {
      tt.push(await rpc<string>(pg, asha.uid, 'add_tournament_team', { p_tournament_id: id, p_name: n }));
      await rpc(pg, asha.uid, 'set_tournament_players', { p_tt_id: tt.at(-1), p_players: [...(n === 'One' ? [{ player_id: ben.playerId, name: 'Ben Stone' }] : manual(n, 1)), { name: `${n} Last` }] });
    }
    const fx = [[0, 1], [0, 2], [1, 2]].map(([a, b], i) => ({ id: randomUUID(), stage: 'league', round: i + 1, label: `Match ${i + 1}`, position: i, home_id: tt[a], away_id: tt[b] }));
    await rpc(pg, asha.uid, 'save_fixtures', { p_tournament_id: id, p_fixtures: fx });
    const teams = (await rpc<any>(pg, asha.uid, 'get_tournament', { p_id: id })).teams;
    const start = async (i: number) => {
      const mid = randomUUID();
      await rpc(pg, asha.uid, 'create_match', { p: { id: mid, fixture_id: fx[i].id, scheduled_at: new Date().toISOString(), side_a: { players: teams.find((t: any) => t.id === fx[i].home_id).players }, side_b: { players: teams.find((t: any) => t.id === fx[i].away_id).players } } });
      return mid;
    };
    const done = await start(0);
    await rpc(pg, asha.uid, 'apply_match_ops', { p_match_id: done, p_ops: playMatch(await rpc<MatchBundle>(pg, asha.uid, 'get_match', { p_match_id: done }), rng(8)).ops });
    return { id, done, open: await start(1) };
  }
  const leftovers = async () => { for (const t of ['tournaments', 'tournament_teams', 'tournament_team_players', 'tournament_fixtures', 'tournament_standings', 'invitations']) expect(await count(t), t).toBe(0); };

  test('without its matches: finished ones stay on players’ records', async () => {
    const { id, done } = await tournament();
    await expect(rpc(pg, asha.uid, 'delete_match', { p_match_id: done })).rejects.toThrow(/counts towards a tournament/);
    await expect(rpc(pg, ben.uid, 'delete_tournament', { p_id: id })).rejects.toThrow(/Only the organizer/);
    await rpc(pg, asha.uid, 'delete_tournament', { p_id: id });
    await leftovers();
    expect((await pg.query<any>('select id, status from matches')).rows).toEqual([{ id: done, status: 'completed' }]);
    expect((await runs(ben)).matches).toBe(1);
    await rpc(pg, asha.uid, 'delete_match', { p_match_id: done }); // and can now be deleted on its own
    expect(await count('matches')).toBe(0);
  });
  test('with its matches: everything goes', async () => {
    const { id } = await tournament();
    await rpc(pg, asha.uid, 'delete_tournament', { p_id: id, p_delete_matches: true });
    await leftovers();
    expect([await count('matches'), await count('batting_stats'), await count('players', 'profile_id is null')]).toEqual([0, 0, 0]);
    expect((await runs(ben)).matches).toBe(0);
  });
});

describe('account', () => {
  test('removes everything of mine, and keeps other people’s results without my name', async () => {
    const mine = await team(asha, 'Reds', [{ p_player_id: asha.playerId }, { p_manual: { name: 'Bench Bob' } }]);
    const theirs = await team(ben, 'Stones', [{ p_player_id: ben.playerId }, { p_player_id: asha.playerId }]);
    const priv = await match(asha, mine, [{ player_id: asha.playerId }, ...manual('R', 1)], manual('B', 2));
    const shared = await match(asha, mine, [{ player_id: asha.playerId }, ...manual('R', 1)], [{ player_id: ben.playerId }, ...manual('B', 1)], theirs);
    const unfinished = await match(asha, mine, [{ player_id: asha.playerId }, ...manual('R', 1)], [{ player_id: ben.playerId }, ...manual('B', 1)], theirs, false);
    const bens = await match(ben, theirs, [{ player_id: ben.playerId }, { player_id: asha.playerId }], manual('Z', 2));
    await rpc(pg, asha.uid, 'create_recovery_code');
    await rpc(pg, asha.uid, 'register_push_token', { p_token: 'ExponentPushToken[abc]', p_platform: 'android' });
    const before = await runs(ben);

    await rpc(pg, asha.uid, 'delete_account');

    expect(await count('auth.users', 'id = $1', [asha.uid])).toBe(0);
    expect([await count('profiles', 'id = $1', [asha.profile.id]), await count('players', 'id = $1', [asha.playerId]), await count('teams', 'id = $1', [mine])]).toEqual([0, 0, 0]);
    expect([await count('recovery_codes'), await count('push_tokens'), await count('notifications', 'profile_id = $1', [asha.profile.id])]).toEqual([0, 0, 0]);
    expect((await pg.query<any>('select id from matches order by id')).rows.map((r) => r.id)).toEqual([shared, bens].sort());
    expect([priv, unfinished].length).toBe(2);
    // My name appears nowhere in what is left.
    const everything = JSON.stringify([
      (await pg.query('select * from match_players')).rows, (await pg.query('select * from matches')).rows, (await pg.query('select * from players')).rows,
      (await pg.query('select * from team_players')).rows, (await pg.query('select * from notifications')).rows]);
    expect(everything).not.toContain('Asha');
    expect(everything).not.toContain(asha.profile.player_code);
    expect(await count('match_players', `name = 'Deleted player'`)).toBe(2);
    // Ben's team and career are exactly as they were.
    expect(await count('teams', 'id = $1', [theirs])).toBe(1);
    const after = await runs(ben);
    expect([after.matches, after.won, after.batting, after.bowling]).toEqual([before.matches, before.won, before.batting, before.bowling]);
    await expect(rpc(pg, asha.uid, 'delete_account')).rejects.toThrow(/profile first/);
  });

  test('also clears photos and sign-ins from phones the account was moved from', async () => {
    const file = (uid: string) => as(pg, uid, `insert into storage.objects (bucket_id, name) values ('media', $1)`, [`${uid}/avatars/a.jpg`]);
    await file(asha.uid);
    const code = await rpc<string>(pg, asha.uid, 'create_recovery_code');
    const phone2 = await newUser(pg, 'Temp Name');
    await rpc(pg, phone2.uid, 'recover_account', { p_code: code });
    expect(await count('profiles', `full_name = 'Temp Name'`)).toBe(0);
    expect(await count('players', `full_name = 'Temp Name'`)).toBe(0);
    await file(phone2.uid);
    await file(ben.uid);
    expect((await rpc<string[]>(pg, phone2.uid, 'my_media_folders')).sort()).toEqual([asha.uid, phone2.uid].sort());
    await as(pg, phone2.uid, `delete from storage.objects where bucket_id = 'media'`);
    expect((await pg.query<any>('select name from storage.objects')).rows).toEqual([{ name: `${ben.uid}/avatars/a.jpg` }]);
    await rpc(pg, phone2.uid, 'delete_account');
    expect((await pg.query<any>('select id from auth.users')).rows).toEqual([{ id: ben.uid }]);
  });

  test('nobody can call the internal removal functions', async () => {
    for (const [fn, args] of [['private.erase_profile', { p_profile: ben.profile.id }], ['private.remove_match', { p_match: randomUUID() }], ['private.remove_tournament', { p_tournament: randomUUID(), p_all_matches: true }]] as const) {
      await expect(rpc(pg, asha.uid, fn, args), fn).rejects.toThrow(/permission denied/);
    }
    await expect(rpc(pg, null, 'delete_account')).rejects.toThrow(/permission denied/);
  });
});

test('the update can be run on a database that already has it', async () => {
  const { readFileSync } = await import('node:fs');
  await pg.exec(readFileSync('supabase/migrations/20261224000100_delete_options.sql', 'utf8'));
  expect(await count('profiles')).toBe(2);
});
