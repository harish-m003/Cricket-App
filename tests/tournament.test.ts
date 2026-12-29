import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, expect, test } from 'vitest';

import { generateFixtures, type TournamentFormat } from '@/domain/fixtures';
import type { MatchBundle } from '@/domain/types';
import { as, createDb, newUser, rpc } from './support/db';
import { playMatch, rng } from './support/sim';

let pg: PGlite;
let org: Awaited<ReturnType<typeof newUser>>, rival: typeof org;
beforeAll(async () => {
  pg = await createDb();
  org = await newUser(pg, 'Olga Organizer');
  rival = await newUser(pg, 'Ravi Rival');
});

const make = async (format: TournamentFormat, teamCount: number, qualifiers = 4) => {
  const id = randomUUID();
  await as(pg, org.uid, `insert into tournaments (id, organizer_id, name, organizer_name, start_date, end_date, team_count, overs, players_per_side, format, qualifiers)
    values ($1, $2, 'City Cup', 'Olga', '2027-01-01', '2027-01-20', $3, 2, 3, $4, $5)`, [id, org.profile.id, teamCount, format, qualifiers]);
  return id;
};
const get = (id: string) => rpc<any>(pg, org.uid, 'get_tournament', { p_id: id });
const squad = (p: string) => ['One', 'Two', 'Three'].map((n, i) => ({ name: `${p} ${n}`, role: 'batter', is_keeper: i === 0 }));

async function playAll(id: string, seed: number) {
  const rand = rng(seed);
  for (let guard = 0; guard < 60; guard++) {
    const t = await get(id);
    const f = t.fixtures.find((x: any) => x.status === 'upcoming' && x.home_id && x.away_id);
    if (!f) return t;
    const side = (tt: string) => ({ players: t.teams.find((x: any) => x.id === tt).players });
    const mid = await rpc<string>(pg, org.uid, 'create_match', { p: { id: randomUUID(), fixture_id: f.id, scheduled_at: new Date().toISOString(), side_a: side(f.home_id), side_b: side(f.away_id) } });
    const b = await rpc<MatchBundle>(pg, org.uid, 'get_match', { p_match_id: mid });
    expect(b.is_knockout).toBe(f.stage === 'knockout');
    const { ops } = playMatch(b, rand);
    for (let i = 0; i < ops.length; i += 100) await rpc(pg, org.uid, 'apply_match_ops', { p_match_id: mid, p_ops: ops.slice(i, i + 100) });
  }
  throw new Error('tournament never finished');
}

async function filled(format: TournamentFormat, n: number, qualifiers = 4) {
  const id = await make(format, n, qualifiers);
  for (let i = 1; i <= n; i++) {
    const tt = await rpc<string>(pg, org.uid, 'add_tournament_team', { p_tournament_id: id, p_name: `Team ${i}` });
    await rpc(pg, org.uid, 'set_tournament_players', { p_tt_id: tt, p_players: squad(`T${i}`) });
  }
  const teams = (await get(id)).teams.map((t: any) => t.id);
  await rpc(pg, org.uid, 'save_fixtures', { p_tournament_id: id, p_fixtures: generateFixtures(format, teams, { legs: 1, qualifiers }, randomUUID) });
  return id;
}

test('registration: limits, duplicates, invitations and join requests', async () => {
  const id = await make('league', 2);
  const add = (args: object, u = org) => rpc(pg, u.uid, 'add_tournament_team', { p_tournament_id: id, ...args });
  const theirs = randomUUID();
  await as(pg, rival.uid, `insert into teams (id, owner_id, name) values ($1, $2, 'Rival XI')`, [theirs, rival.profile.id]);
  await rpc(pg, rival.uid, 'add_team_player', { p_team_id: theirs, p_player_id: rival.playerId, p_squad: 'xi' });
  await expect(add({ p_name: 'X' }, rival)).rejects.toThrow(/Only the organizer/);
  await add({ p_team_id: theirs });
  await expect(add({ p_name: 'rival xi' })).rejects.toThrow(/already registered/);
  const [inv] = await rpc<any[]>(pg, rival.uid, 'my_invitations');
  await rpc(pg, rival.uid, 'respond_invitation', { p_id: inv.id, p_accept: false });
  expect((await get(id)).teams).toHaveLength(0);
  await rpc(pg, rival.uid, 'request_to_join', { p_tournament_id: id, p_team_id: theirs });
  const [req] = await rpc<any[]>(pg, org.uid, 'my_invitations');
  await expect(rpc(pg, rival.uid, 'respond_invitation', { p_id: req.id, p_accept: true })).rejects.toThrow(/not found/);
  await rpc(pg, org.uid, 'respond_invitation', { p_id: req.id, p_accept: true });
  expect((await get(id)).teams[0]).toMatchObject({ status: 'accepted', players: [{ name: 'Ravi Rival' }] });
  await add({ p_name: 'Second' });
  await expect(add({ p_name: 'Third' })).rejects.toThrow(/already has 2 teams/);
  // Tournament teams never use up the organizer's three team slots.
  expect(await rpc<any[]>(pg, org.uid, 'my_teams')).toHaveLength(0);
});

test('league: standings and NRR match an independent calculation', async () => {
  const t = await playAll(await filled('league', 4), 5);
  expect(t.tournament.status).toBe('completed');
  expect(t.fixtures).toHaveLength(6);
  const table = new Map<string, any>(t.teams.map((x: any) => [x.id, { p: 0, w: 0, l: 0, t: 0, rf: 0, bf: 0, ra: 0, ba: 0 }]));
  for (const f of t.fixtures) {
    const m = await rpc<any>(pg, org.uid, 'get_match', { p_match_id: f.match_id });
    const tt = { a: f.home_id, b: f.away_id } as any;
    for (const s of ['a', 'b']) {
      const r = table.get(tt[s]);
      r.p++;
      if (!m.match.winner_side) r.t++; else if (m.match.winner_side === s) r.w++; else r.l++;
    }
    for (const i of m.innings.filter((x: any) => !x.is_super_over)) {
      const balls = i.end_reason === 'all_out' ? 12 : i.legal_balls;
      const bat = table.get(tt[i.batting_side]), bowl = table.get(tt[i.batting_side === 'a' ? 'b' : 'a']);
      bat.rf += i.runs; bat.bf += balls; bowl.ra += i.runs; bowl.ba += balls;
    }
  }
  for (const s of t.standings) {
    const r = table.get(s.tournament_team_id);
    expect([s.played, s.won, s.lost, s.tied, s.points]).toEqual([r.p, r.w, r.l, r.t, r.w * 2 + r.t]);
    expect(Number(s.nrr)).toBeCloseTo((r.rf * 6) / r.bf - (r.ra * 6) / r.ba, 2);
  }
  const pts = t.standings.map((s: any) => s.points);
  expect(pts).toEqual([...pts].sort((a: number, b: number) => b - a));
  expect(t.tournament.winner_id).toBe(t.standings[0].tournament_team_id);
  expect(t.player_of_tournament.name).toBeTruthy();
  const leaders = await rpc<any[]>(pg, org.uid, 'get_tournament_leaders', { p_id: t.tournament.id });
  const { rows } = await pg.query<any>('select sum(score_a + score_b) - sum((select sum(wides + noballs + byes + legbyes) from innings i where i.match_id = m.id and not is_super_over)) as r from matches m where tournament_id = $1', [t.tournament.id]);
  expect(leaders.reduce((n, l) => n + Number(l.runs), 0)).toBe(Number(rows[0].r));
});

test('knockout with byes runs through to a winner', async () => {
  const t = await playAll(await filled('knockout', 5), 9);
  expect(t.fixtures).toHaveLength(4);
  const final = t.fixtures.find((f: any) => f.label === 'Final');
  expect(t.tournament).toMatchObject({ status: 'completed', winner_id: final.winner_id });
  expect([final.home_id, final.away_id]).toContain(t.tournament.runner_up_id);
});

test('league + knockout seeds semi-finals from the table; cancel, walkover and lock rules', async () => {
  const id = await filled('league_knockout', 4);
  let t = await get(id);
  await expect(rpc(pg, org.uid, 'add_tournament_team', { p_tournament_id: id, p_name: 'Late' })).rejects.toThrow(/locked/);
  const semi = t.fixtures.find((f: any) => f.label === 'Semi-final 1');
  await expect(rpc(pg, org.uid, 'create_match', { p: { id: randomUUID(), fixture_id: semi.id, scheduled_at: new Date().toISOString() } })).rejects.toThrow(/not ready/);
  const f = t.fixtures[0];
  const mid = await rpc<string>(pg, org.uid, 'create_match', { p: { id: randomUUID(), fixture_id: f.id, scheduled_at: new Date().toISOString() } });
  await expect(rpc(pg, org.uid, 'save_fixtures', { p_tournament_id: id, p_fixtures: [] })).rejects.toThrow(/already started/);
  await rpc(pg, org.uid, 'apply_match_ops', { p_match_id: mid, p_ops: [{ op_id: randomUUID(), type: 'cancel', data: {} }] });
  expect((await get(id)).fixtures.find((x: any) => x.id === f.id)).toMatchObject({ status: 'upcoming', match_id: null });
  await expect(rpc(pg, rival.uid, 'award_fixture', { p_id: f.id, p_winner_id: f.home_id })).rejects.toThrow(/organizer/);
  await rpc(pg, org.uid, 'award_fixture', { p_id: f.id, p_winner_id: f.home_id });
  expect((await get(id)).standings.find((s: any) => s.tournament_team_id === f.home_id)).toMatchObject({ played: 1, won: 1, points: 2 });
  t = await playAll(id, 3);
  const semis = t.fixtures.filter((x: any) => x.label.startsWith('Semi'));
  const rank = (r: number) => t.standings[r - 1].tournament_team_id;
  expect(semis.map((s: any) => [s.home_id, s.away_id])).toEqual([[rank(1), rank(4)], [rank(2), rank(3)]]);
  expect(t.tournament.status).toBe('completed');
});
