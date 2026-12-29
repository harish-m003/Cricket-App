import { expect, test } from 'vitest';

import { generateFixtures, knockout, roundRobin, schedule, seedOrder } from '@/domain/fixtures';

let c = 0;
const id = () => `f${c++}`;
const teams = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);

test.each([2, 3, 4, 5, 6, 7, 8, 11, 16])('round robin with %i teams', (n) => {
  for (const legs of [1, 2]) {
    const fx = roundRobin(teams(n), legs, id);
    expect(fx).toHaveLength((n * (n - 1) * legs) / 2);
    const pairs = fx.map((f) => [f.home_id, f.away_id].sort().join('-'));
    expect(new Set(pairs).size).toBe((n * (n - 1)) / 2);
    if (legs === 2) expect(new Set(fx.map((f) => `${f.home_id}-${f.away_id}`)).size).toBe(fx.length);
    for (const r of new Set(fx.map((f) => f.round))) {
      const inRound = fx.filter((f) => f.round === r).flatMap((f) => [f.home_id, f.away_id]);
      expect(new Set(inRound).size).toBe(inRound.length);
    }
  }
});

test.each([2, 3, 4, 5, 6, 7, 8, 9, 13, 16, 31, 32])('knockout with %i teams needs n-1 matches and one final', (n) => {
  const fx = knockout(teams(n).map((team) => ({ team })), id);
  expect(fx).toHaveLength(n - 1);
  expect(fx.filter((f) => !f.next_fixture_id).map((f) => f.label)).toEqual(['Final']);
  // Every slot is filled exactly once: by a team or by a feeding match.
  for (const f of fx) for (const slot of ['home', 'away'] as const) {
    const feeders = fx.filter((x) => x.next_fixture_id === f.id && x.next_slot === slot).length;
    expect(feeders + (f[`${slot}_id`] ? 1 : 0)).toBe(1);
  }
});

test('rounds shortened by byes are numbered by the matches actually played', () => {
  const labels = (n: number) => knockout(teams(n).map((team) => ({ team })), id).map((f) => f.label);
  expect(labels(3)).toEqual(['Semi-final', 'Final']);
  expect(labels(6)).toEqual(['Quarter-final 1', 'Quarter-final 2', 'Semi-final 1', 'Semi-final 2', 'Final']);
  expect(labels(9)[0]).toBe('Round of 16');
});

test('seeding keeps the top two apart', () => {
  expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
});

test('league + knockout seeds the bracket from the table', () => {
  const fx = generateFixtures('league_knockout', teams(6), { legs: 1, qualifiers: 4 }, id);
  expect(fx.filter((f) => f.stage === 'league')).toHaveLength(15);
  const ko = fx.filter((f) => f.stage === 'knockout');
  expect(ko.map((f) => [f.label, f.home_seed, f.away_seed])).toEqual([['Semi-final 1', 1, 4], ['Semi-final 2', 2, 3], ['Final', null, null]]);
  expect(generateFixtures('league_knockout', teams(3), { legs: 1, qualifiers: 4 }, id).filter((f) => f.stage === 'knockout')).toHaveLength(1);
});

test('schedule stays inside the dates and in order', () => {
  const fx = schedule(generateFixtures('league', teams(5), { legs: 2, qualifiers: 4 }, id), { startDate: '2027-02-26', endDate: '2027-03-03', firstMatch: '09:30', overs: 20 });
  const times = fx.map((f) => +new Date(f.scheduled_at!));
  expect(times).toEqual([...times].sort((a, b) => a - b));
  expect(new Date(times[0]).getHours()).toBe(9);
  expect(new Date(times.at(-1)!).getDate()).toBe(3);
});
