import type { Side } from './types';

export type TournamentFormat = 'league' | 'knockout' | 'league_knockout' | 'round_robin';

export interface NewFixture {
  id: string;
  stage: 'league' | 'knockout';
  round: number;
  label: string;
  position: number;
  home_id: string | null;
  away_id: string | null;
  home_seed: number | null;
  away_seed: number | null;
  next_fixture_id: string | null;
  next_slot: 'home' | 'away' | null;
  scheduled_at: string | null;
}

type NewId = () => string;

/** Circle method: every team meets every other once per leg and plays at most once per round. */
export function roundRobin(teams: string[], legs: number, newId: NewId): NewFixture[] {
  const slots: (string | null)[] = teams.length % 2 ? [...teams, null] : [...teams];
  const n = slots.length;
  const out: NewFixture[] = [];
  for (let leg = 0; leg < legs; leg++) {
    let ring = [...slots];
    for (let r = 0; r < n - 1; r++) {
      const round = leg * (n - 1) + r + 1;
      for (let i = 0; i < n / 2; i++) {
        let [home, away] = [ring[i], ring[n - 1 - i]];
        if (!home || !away) continue;
        // Alternate the fixed team, then mirror everything in the second leg.
        if ((i === 0 && r % 2 === 1) !== (leg % 2 === 1)) [home, away] = [away, home];
        out.push(blank(newId(), 'league', round, `Match ${out.length + 1}`, out.length, home, away));
      }
      ring = [ring[0], ring[n - 1], ...ring.slice(1, n - 1)];
    }
  }
  return out;
}

const blank = (id: string, stage: NewFixture['stage'], round: number, label: string, position: number, home: string | null, away: string | null): NewFixture => ({
  id, stage, round, label, position, home_id: home, away_id: away, home_seed: null, away_seed: null,
  next_fixture_id: null, next_slot: null, scheduled_at: null,
});

/** Standard seeding order, so seeds 1 and 2 can only meet in the final. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap((s) => [s, sum - s]);
  }
  return order;
}

/** `matches` is how many are really played in the round; byes leave gaps that should not be numbered. */
export function knockoutLabel(teamsLeft: number, index: number, matches: number): string {
  if (teamsLeft === 2) return 'Final';
  const name = teamsLeft === 4 ? 'Semi-final' : teamsLeft === 8 ? 'Quarter-final' : `Round of ${teamsLeft}, match`;
  return matches === 1 ? name.replace(', match', '') : `${name} ${index + 1}`;
}

type Entrant = { team: string } | { seed: number };

/** Single elimination. When the field is not a power of two the top seeds get a bye. */
export function knockout(entrants: Entrant[], newId: NewId): NewFixture[] {
  let size = 2;
  while (size < entrants.length) size *= 2;
  type Slot = { entrant: Entrant } | { from: NewFixture } | null;
  let slots: Slot[] = seedOrder(size).map((s) => (entrants[s - 1] ? { entrant: entrants[s - 1] } : null));
  const out: NewFixture[] = [];
  for (let left = size, round = 1; left > 1; left /= 2, round++) {
    const next: Slot[] = [];
    const inRound: NewFixture[] = [];
    for (let i = 0; i < left / 2; i++) {
      const pair = [slots[i * 2], slots[i * 2 + 1]];
      if (!pair[0] || !pair[1]) {
        next.push(pair[0] ?? pair[1]);
        continue;
      }
      const f = blank(newId(), 'knockout', round, '', i, null, null);
      pair.forEach((slot, k) => {
        const where = k === 0 ? 'home' : 'away';
        if ('from' in slot!) {
          slot.from.next_fixture_id = f.id;
          slot.from.next_slot = where;
        } else if ('team' in slot!.entrant) f[`${where}_id`] = slot!.entrant.team;
        else f[`${where}_seed`] = slot!.entrant.seed;
      });
      inRound.push(f);
      next.push({ from: f });
    }
    inRound.forEach((f, i) => (f.label = knockoutLabel(left, i, inRound.length)));
    out.push(...inRound);
    slots = next;
  }
  return out;
}

export interface ScheduleOptions {
  startDate: string; // yyyy-mm-dd
  endDate: string;
  firstMatch: string; // HH:mm
  overs: number;
}

/** Spreads fixtures evenly over the tournament dates, keeping round order. */
export function schedule(fixtures: NewFixture[], o: ScheduleOptions): NewFixture[] {
  const [y, m, d] = o.startDate.split('-').map(Number);
  const [ey, em, ed] = o.endDate.split('-').map(Number);
  const [hh, mm] = o.firstMatch.split(':').map(Number);
  const days = Math.max(1, Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(y, m - 1, d)) / 86400000) + 1);
  const gap = o.overs <= 5 ? 1 : o.overs <= 10 ? 2 : o.overs <= 20 ? 4 : 8;
  const slotsPerDay = Math.max(1, Math.floor((21 - hh) / gap) + 1);
  const usedToday = new Map<number, number>();
  return fixtures.map((f, i) => {
    const day = Math.floor((i * days) / fixtures.length);
    const slot = usedToday.get(day) ?? 0;
    usedToday.set(day, slot + 1);
    // Beyond one ground's capacity, matches share the last slot on another ground.
    const at = new Date(y, m - 1, d + day, hh + Math.min(slot, slotsPerDay - 1) * gap, mm);
    return { ...f, scheduled_at: at.toISOString() };
  });
}

export function generateFixtures(
  format: TournamentFormat, teams: string[], opts: { legs: number; qualifiers: number }, newId: NewId,
): NewFixture[] {
  if (format === 'knockout') return knockout(teams.map((team) => ({ team })), newId);
  const league = roundRobin(teams, format === 'round_robin' ? 1 : opts.legs, newId);
  if (format !== 'league_knockout') return league;
  let q = opts.qualifiers;
  while (q > teams.length) q /= 2;
  return [...league, ...knockout(Array.from({ length: q }, (_, i) => ({ seed: i + 1 })), newId)];
}

export const sideOf = (slot: 'home' | 'away'): Side => (slot === 'home' ? 'a' : 'b');
