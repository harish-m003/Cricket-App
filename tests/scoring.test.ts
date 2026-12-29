import { describe, expect, test } from 'vitest';

import { allowedWickets, applyOp, ballFields, computeResult, makeEvent, maxBallsPerBowler, nextStep, reduceInnings, undoIds, type BallInput } from '@/domain/scoring';
import { ballLabel, commentary, dismissalText, nameLookup, oversText, rate, shortName } from '@/domain/cricket-format';
import type { BallEvent, Innings, MatchBundle, MatchPlayer } from '@/domain/types';

const players: MatchPlayer[] = (['a', 'b'] as const).flatMap((side) =>
  Array.from({ length: 11 }, (_, i) => ({
    id: `${side}${i + 1}`, match_id: 'm', side, player_id: null, name: `${side.toUpperCase()}${i + 1}`, jersey_number: i, role: 'batter' as const,
    photo_url: null, is_captain: false, is_vice_captain: false, is_keeper: false, is_playing: true, position: i,
  })));

let n = 0;
class Inn {
  i: Innings;
  constructor(overs = 5, target: number | null = null, side: 'a' | 'b' = 'a') {
    const o = side === 'a' ? 'b' : 'a';
    this.i = { id: 'i', match_id: 'm', number: target ? 2 : 1, batting_side: side, is_super_over: false, max_overs: overs, target, opening_striker: `${side}1`, opening_non_striker: `${side}2`, opening_bowler: `${o}1`, status: 'live', end_reason: null, events: [] };
  }
  get s() { return reduceInnings(this.i, players, 11); }
  add(f: Partial<BallEvent> & Pick<BallEvent, 'kind'>) { this.i = { ...this.i, events: [...this.i.events, makeEvent(this.i, `e${n++}`, f)] }; return this; }
  ball(input: BallInput) { return this.add(ballFields(this.s, input)); }
  runs(...r: number[]) { r.forEach((x) => this.ball({ delivery: 'legal', runsBat: x })); return this; }
  bowler(id: string) { return this.add({ kind: 'bowler', new_player_id: id }); }
  bat(id: string, on_strike: boolean | null = null) { return this.add({ kind: 'batter_in', new_player_id: id, on_strike }); }
  undo() { const ids = undoIds(this.i.events); this.i = { ...this.i, events: this.i.events.filter((e) => !ids.includes(e.id)) }; return this; }
}

describe('strike rotation', () => {
  test('odd runs change strike, even runs do not', () => {
    expect(new Inn().runs(1).s.strikerId).toBe('a2');
    expect(new Inn().runs(2).s.strikerId).toBe('a1');
    expect(new Inn().runs(3, 1).s.strikerId).toBe('a1');
    expect(new Inn().runs(5).s.strikerId).toBe('a2');
  });
  test('ends change after an over, and a new bowler is needed', () => {
    const s = new Inn().runs(0, 0, 0, 0, 0, 0).s;
    expect(s.strikerId).toBe('a2');
    expect(s.needsBowler).toBe(true);
    expect(s.lastOverBowlerId).toBe('b1');
    expect(new Inn().runs(0, 0, 0, 0, 0, 1).s.strikerId).toBe('a1');
  });
  test('byes and runs on a wide also change strike', () => {
    expect(new Inn().ball({ delivery: 'legal', extraKind: 'bye', runsExtra: 1 }).s.strikerId).toBe('a2');
    expect(new Inn().ball({ delivery: 'wide' }).s.strikerId).toBe('a1');
    expect(new Inn().ball({ delivery: 'wide', runsExtra: 1 }).s.strikerId).toBe('a2');
    expect(new Inn().ball({ delivery: 'noball', runsBat: 1 }).s.strikerId).toBe('a2');
  });
});

describe('extras', () => {
  test('a wide adds a run, is not a legal ball and is not faced', () => {
    const s = new Inn().ball({ delivery: 'wide' }).s;
    expect([s.runs, s.legalBalls, s.batters[0].balls, s.bowlers[0].runs]).toEqual([1, 0, 0, 1]);
  });
  test('wide for four is five wides, all charged to the bowler', () => {
    const s = new Inn().ball({ delivery: 'wide', runsExtra: 4 }).s;
    expect([s.runs, s.extras.wides, s.bowlers[0].runs]).toEqual([5, 5, 5]);
  });
  test('no-ball hit for six: 7 to the team, 6 to the batter, 7 to the bowler, ball faced', () => {
    const s = new Inn().ball({ delivery: 'noball', runsBat: 6 }).s;
    expect([s.runs, s.batters[0].runs, s.batters[0].sixes, s.batters[0].balls, s.bowlers[0].runs, s.legalBalls]).toEqual([7, 6, 1, 1, 7, 0]);
    expect(s.freeHit).toBe(true);
  });
  test('byes and leg byes are not charged to the bowler', () => {
    const s = new Inn().ball({ delivery: 'legal', extraKind: 'bye', runsExtra: 4 }).ball({ delivery: 'legal', extraKind: 'legbye', runsExtra: 2 }).s;
    expect([s.runs, s.bowlers[0].runs, s.batters[0].runs, s.batters[0].balls, s.extras.byes, s.extras.legbyes]).toEqual([6, 0, 0, 2, 4, 2]);
  });
  test('free hit survives a wide and ends on a legal ball', () => {
    const i = new Inn().ball({ delivery: 'noball' }).ball({ delivery: 'wide' });
    expect(i.s.freeHit).toBe(true);
    expect(i.runs(0).s.freeHit).toBe(false);
    expect(allowedWickets('legal', true)).toEqual(['run_out']);
    expect(allowedWickets('wide', false)).not.toContain('bowled');
  });
});

describe('bowling', () => {
  test('six dot balls are a maiden; a leg bye keeps it, a wide spoils it', () => {
    expect(new Inn().runs(0, 0, 0, 0, 0, 0).s.bowlers[0].maidens).toBe(1);
    expect(new Inn().runs(0, 0, 0, 0, 0).ball({ delivery: 'legal', extraKind: 'legbye', runsExtra: 1 }).s.bowlers[0].maidens).toBe(1);
    expect(new Inn().ball({ delivery: 'wide' }).runs(0, 0, 0, 0, 0, 0).s.bowlers[0].maidens).toBe(0);
  });
  test('run outs are not credited to the bowler', () => {
    const s = new Inn().ball({ delivery: 'legal', wicket: { type: 'run_out', dismissedId: 'a2', fielderId: 'b5' } }).s;
    expect([s.wickets, s.bowlers[0].wickets, s.fielders[0].runOuts]).toEqual([1, 0, 1]);
  });
  test('quota is a fifth of the innings', () => {
    expect(maxBallsPerBowler(new Inn(20).i)).toBe(24);
    expect(maxBallsPerBowler(new Inn(5).i)).toBe(6);
  });
});

describe('wickets', () => {
  test('new batter takes the empty end; ends still change at the end of an over', () => {
    const i = new Inn().runs(1).ball({ delivery: 'legal', wicket: { type: 'caught', dismissedId: 'a2', fielderId: 'b3' } });
    expect(i.s.needsBatter).toBe(true);
    expect(i.bat('a3').s.strikerId).toBe('a3');
    expect(dismissalText(i.s.batters[1], nameLookup(players), false)).toBe('c B3 b B1');
    const last = new Inn().runs(0, 0, 0, 0, 0).ball({ delivery: 'legal', wicket: { type: 'bowled', dismissedId: 'a1' } }).bat('a3');
    expect(last.s.strikerId).toBe('a2');
    expect(last.s.nonStrikerId).toBe('a3');
  });
  test('scorer can choose who faces after a run out', () => {
    const i = new Inn().ball({ delivery: 'legal', runsBat: 1, wicket: { type: 'run_out', dismissedId: 'a1' } });
    expect(i.s.runs).toBe(1);
    expect(i.bat('a3', true).s.strikerId).toBe('a3');
  });
  test('retired hurt is not a wicket and the batter may return', () => {
    const i = new Inn().runs(4).add({ kind: 'retire', wicket_type: 'retired_hurt', dismissed_id: 'a1' }).bat('a3');
    expect(i.s.wickets).toBe(0);
    i.ball({ delivery: 'legal', wicket: { type: 'bowled', dismissedId: 'a3' } }).bat('a1').runs(2);
    expect(i.s.batters.find((b) => b.id === 'a1')).toMatchObject({ runs: 6, out: false, dismissal: null });
  });
  test('partnerships and fall of wickets', () => {
    const i = new Inn().runs(4, 1).ball({ delivery: 'legal', wicket: { type: 'bowled', dismissedId: 'a2' } }).bat('a3').runs(6);
    expect(i.s.partnerships.map((p) => [p.runs, p.balls, p.unbroken])).toEqual([[5, 3, false], [6, 1, true]]);
    expect(i.s.fallOfWickets).toEqual([{ wicket: 1, runs: 5, balls: 3, batterId: 'a2' }]);
  });
});

describe('innings end', () => {
  test('overs, target and all out', () => {
    expect(new Inn(1).runs(1, 1, 1, 1, 1, 1).s.complete).toBe('overs');
    expect(new Inn(5, 5).runs(4).s.complete).toBe(null);
    expect(new Inn(5, 5).runs(4, 1).s.complete).toBe('target');
    const i = new Inn(50);
    for (let w = 1; w <= 10; w++) {
      if (i.s.needsBowler) i.bowler(i.s.lastOverBowlerId === 'b1' ? 'b2' : 'b1');
      i.ball({ delivery: 'legal', wicket: { type: 'bowled', dismissedId: i.s.strikerId! } });
      if (w < 10) i.bat(`a${w + 2}`);
    }
    expect([i.s.complete, i.s.wickets, i.s.needsBatter]).toEqual(['all_out', 10, false]);
  });
});

test('undo restores the exact previous state, including the new batter or bowler choice', () => {
  const i = new Inn().runs(1, 4, 0, 0, 0);
  const before = i.s;
  i.ball({ delivery: 'legal', wicket: { type: 'bowled', dismissedId: 'a2' } }).bat('a3').bowler('b2');
  i.undo();
  expect(i.s).toEqual(before);
});

test('short names keep the surname and leave numbered names alone', () => {
  expect(['Manav Reddy', 'Mahendra Singh Dhoni', 'Blue 7', 'Sachin', 'José Núñez'].map(shortName)).toEqual(['M. Reddy', 'M. Dhoni', 'Blue 7', 'Sachin', 'J. Núñez']);
});

test('labels, rates and commentary', () => {
  const i = new Inn().ball({ delivery: 'wide', runsExtra: 1 }).ball({ delivery: 'noball', runsBat: 4 }).runs(0, 6).ball({ delivery: 'legal', extraKind: 'legbye', runsExtra: 1 });
  expect(i.i.events.map(ballLabel)).toEqual(['wd1', 'nb4', '•', '6', '1lb']);
  expect([oversText(17), rate(50, 30)]).toEqual(['2.5', '10.00']);
  const lines = commentary(i.s, i.i.events, nameLookup(players));
  expect(lines[1]).toMatchObject({ over: '0.2', title: 'B1 to A2', text: 'SIX' });
});

test('results: runs, wickets, tie then Super Over', () => {
  const match = { id: 'm', team_a_name: 'Reds', team_b_name: 'Blues', players_per_side: 11, overs: 5, status: 'live', toss_winner: 'a', toss_decision: 'bat' } as MatchBundle['match'];
  const done = (i: Inn): Innings => ({ ...i.i, status: 'completed', end_reason: 'overs' });
  const bundle = (...innings: Innings[]) => ({ match, players, innings }) as unknown as MatchBundle;
  expect(computeResult(bundle(done(new Inn().runs(4)), done(new Inn(5, 5, 'b').runs(3))))!.text).toBe('Reds won by 1 run');
  expect(computeResult(bundle(done(new Inn().runs(4)), done(new Inn(5, 5, 'b').runs(6))))!.text).toBe('Blues won by 10 wickets (29 balls left)');
  const tied = bundle(done(new Inn().runs(4)), done(new Inn(5, 5, 'b').runs(4)));
  expect(nextStep(tied)).toEqual({ kind: 'tie' });
  const so = applyOp(tied, { op_id: 'x', type: 'start_innings', data: { id: 's1', number: 3, batting_side: 'b', opening_striker: 'b1', opening_non_striker: 'b2', opening_bowler: 'a1' } });
  expect(so.innings[2]).toMatchObject({ is_super_over: true, max_overs: 1, target: null });
  expect(nextStep(so)).toEqual({ kind: 'play' });
  const s3 = { ...done(new Inn(1, null, 'b').runs(6)), number: 3, is_super_over: true };
  const s4 = { ...done(new Inn(1, 7, 'a').runs(1)), number: 4, is_super_over: true };
  expect(computeResult(bundle(...tied.innings, s3, s4))!.text).toBe('Match tied, Blues won the Super Over');
});
