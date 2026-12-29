// Plays random matches through the scoring engine, producing the same ops the app sends.
import { randomUUID } from 'node:crypto';

import {
  allowedWickets, applyOp, availableBatters, availableBowlers, ballFields, makeEvent, nextStep, rankPerformers, reduceInnings, undoIds,
  type BallInput,
} from '@/domain/scoring';
import type { MatchBundle, MatchOp } from '@/domain/types';

export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function playMatch(start: MatchBundle, rand: () => number, opts: { forceTie?: boolean } = {}) {
  let bundle = start;
  const ops: MatchOp[] = [];
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const push = (op: any) => {
    const full = { op_id: randomUUID(), ...op } as MatchOp;
    ops.push(full);
    bundle = applyOp(bundle, full);
  };
  push({ type: 'start', data: { toss_winner: pick(['a', 'b']), toss_decision: pick(['bat', 'bowl']) } });

  for (let guard = 0; guard < 5000; guard++) {
    const step = nextStep(bundle);
    if (step.kind === 'finished') return { bundle, ops };
    const n = bundle.match.players_per_side;
    if (step.kind === 'innings' || step.kind === 'tie') {
      if (step.kind === 'tie' && bundle.innings.length >= 6) {
        push({ type: 'complete', data: { player_of_match: null } });
        continue;
      }
      const number = bundle.innings.length + 1;
      const side = step.kind === 'innings' ? step.battingSide : bundle.innings.at(-1)!.batting_side;
      const bat = bundle.players.filter((p) => p.side === side && p.is_playing);
      const bowl = bundle.players.filter((p) => p.side !== side && p.is_playing);
      const first = Math.floor(rand() * bat.length);
      push({
        type: 'start_innings',
        data: { id: randomUUID(), number, batting_side: side, opening_striker: bat[first].id, opening_non_striker: bat[(first + 1) % bat.length].id, opening_bowler: pick(bowl).id },
      });
      continue;
    }
    if (step.kind === 'result') {
      push({ type: 'complete', data: { player_of_match: rankPerformers(bundle)[0].player.id } });
      continue;
    }
    const inn = bundle.innings.at(-1)!;
    if (step.kind === 'innings_done') {
      push({ type: 'end_innings', data: { innings_id: inn.id, reason: step.reason } });
      continue;
    }
    const s = reduceInnings(inn, bundle.players, n);
    const event = (fields: any) => push({ type: 'event', data: makeEvent(inn, randomUUID(), fields) });
    if (inn.events.length && rand() < 0.04) {
      push({ type: 'undo', data: { innings_id: inn.id, event_ids: undoIds(inn.events) } });
      continue;
    }
    if (s.needsBatter) {
      event({ kind: 'batter_in', new_player_id: pick(availableBatters(inn, s, bundle.players)).id, on_strike: pick([true, false, null]) });
      continue;
    }
    if (s.needsBowler) {
      event({ kind: 'bowler', new_player_id: pick(availableBowlers(inn, s, bundle.players).filter((b) => !b.bowledLast)).player.id });
      continue;
    }
    if (rand() < 0.01) {
      event({ kind: 'retire', wicket_type: pick(['retired_hurt', 'retired_out']), dismissed_id: pick([s.strikerId, s.nonStrikerId]) });
      continue;
    }
    if (rand() < 0.01) { event({ kind: 'swap' }); continue; }

    const delivery = rand() < 0.08 ? 'wide' : rand() < 0.05 ? 'noball' : 'legal';
    const input: BallInput = { delivery };
    const r = pick([0, 0, 0, 1, 1, 1, 2, 3, 4, 4, 5, 6]);
    if (opts.forceTie) {
      if (inn.number <= 2) { event(ballFields(s, { delivery: 'legal', runsBat: 1 })); if (inn.number === 2 && s.runs + 1 >= inn.target! - 1) { const i2 = bundle.innings.at(-1)!; push({ type: 'end_innings', data: { innings_id: i2.id, reason: 'declared' } }); } continue; }
    }
    if (delivery === 'wide') input.runsExtra = rand() < 0.3 ? pick([1, 2, 4]) : 0;
    else if (rand() < 0.07) { input.extraKind = pick(['bye', 'legbye']); input.runsExtra = pick([1, 2, 4]); }
    else input.runsBat = r;
    if (rand() < 0.07) {
      const type = pick(allowedWickets(delivery, s.freeHit));
      const fielder = pick(bundle.players.filter((p) => p.side !== inn.batting_side)).id;
      if (type !== 'run_out') { input.runsBat = 0; input.runsExtra = 0; input.extraKind = null; }
      input.wicket = {
        type, dismissedId: type === 'run_out' ? pick([s.strikerId!, s.nonStrikerId!]) : s.strikerId!,
        fielderId: ['caught', 'stumped', 'run_out'].includes(type) ? fielder : null,
      };
    }
    event(ballFields(s, input));
  }
  throw new Error('match never finished');
}
