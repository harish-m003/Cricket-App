/**
 * The scoring engine. An innings is a list of events; everything shown on screen
 * is recalculated from that list, so undo is simply "drop the last events".
 * supabase/migrations/*_scoring.sql implements the same rules on the server, and
 * tests/scoring-parity.test.ts plays random matches through both.
 */
import type {
  BallEvent, Delivery, EndReason, ExtraKind, Innings, Match, MatchBundle, MatchOp, MatchPlayer, Side, WicketType,
} from './types';

export const other = (side: Side): Side => (side === 'a' ? 'b' : 'a');

const BOWLER_WICKETS: WicketType[] = ['bowled', 'caught', 'lbw', 'stumped', 'hit_wicket'];
export const isBowlerWicket = (w: WicketType | null) => w !== null && BOWLER_WICKETS.includes(w);

export interface BatterLine {
  id: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  /** Last dismissal or retirement, if it still applies. */
  dismissal: { type: WicketType; bowlerId: string | null; fielderId: string | null } | null;
}

export interface BowlerLine {
  id: string;
  balls: number;
  runs: number;
  wickets: number;
  maidens: number;
  wides: number;
  noballs: number;
  dots: number;
}

export interface FielderLine {
  id: string;
  catches: number;
  stumpings: number;
  runOuts: number;
}

export interface Partnership {
  wicket: number;
  batters: [string, string];
  runs: number;
  balls: number;
  unbroken: boolean;
}

export interface FallOfWicket {
  wicket: number;
  runs: number;
  balls: number;
  batterId: string;
}

export interface Over {
  number: number;
  bowlerId: string;
  runs: number;
  wickets: number;
  conceded: number;
  legal: number;
  balls: BallEvent[];
  mixedBowlers: boolean;
}

export interface InningsState {
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: { wides: number; noballs: number; byes: number; legbyes: number; total: number };
  batters: BatterLine[];
  bowlers: BowlerLine[];
  fielders: FielderLine[];
  strikerId: string | null;
  nonStrikerId: string | null;
  bowlerId: string | null;
  lastOverBowlerId: string | null;
  freeHit: boolean;
  overs: Over[];
  partnerships: Partnership[];
  fallOfWickets: FallOfWicket[];
  needsBatter: boolean;
  needsBowler: boolean;
  /** Why the innings is over, or null while it can continue. */
  complete: EndReason | null;
}

/** Runs that count to the team total. */
export const ballRuns = (e: BallEvent) => e.runs_bat + e.runs_extra + (e.delivery === 'legal' ? 0 : 1);
/** Runs charged to the bowler: byes and leg byes are not. */
export const ballConceded = (e: BallEvent) =>
  e.runs_bat + (e.delivery === 'wide' ? 1 + e.runs_extra : e.delivery === 'noball' ? 1 : 0);

export function wicketLimit(innings: Pick<Innings, 'is_super_over'>, playersPerSide: number) {
  return innings.is_super_over ? Math.min(2, playersPerSide - 1) : playersPerSide - 1;
}

export function reduceInnings(innings: Innings, players: MatchPlayer[], playersPerSide: number): InningsState {
  const batters = new Map<string, BatterLine>();
  const bowlers = new Map<string, BowlerLine>();
  const fielders = new Map<string, FielderLine>();
  const overs: Over[] = [];
  const partnerships: Partnership[] = [];
  const fallOfWickets: FallOfWicket[] = [];
  const extras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 };

  const batter = (id: string) => {
    let b = batters.get(id);
    if (!b) batters.set(id, (b = { id, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: null }));
    return b;
  };
  const bowlerLine = (id: string) => {
    let b = bowlers.get(id);
    if (!b) bowlers.set(id, (b = { id, balls: 0, runs: 0, wickets: 0, maidens: 0, wides: 0, noballs: 0, dots: 0 }));
    return b;
  };

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let freeHit = false;
  let striker: string | null = innings.opening_striker;
  let nonStriker: string | null = innings.opening_non_striker;
  let bowler: string | null = innings.opening_bowler;
  let lastOverBowler: string | null = null;
  let stand: Partnership | null = null;
  batter(striker);
  batter(nonStriker);

  const swap = () => ([striker, nonStriker] = [nonStriker, striker]);
  const openStand = () => {
    if (striker && nonStriker && !stand) {
      stand = { wicket: wickets + 1, batters: [striker, nonStriker], runs: 0, balls: 0, unbroken: true };
      partnerships.push(stand);
    }
  };
  const dismiss = (e: BallEvent) => {
    const line = batter(e.dismissed_id!);
    const hurt = e.wicket_type === 'retired_hurt';
    line.out = !hurt;
    line.dismissal = {
      type: e.wicket_type!,
      bowlerId: isBowlerWicket(e.wicket_type) ? e.bowler_id : null,
      fielderId: e.fielder_id,
    };
    if (!hurt) {
      wickets++;
      fallOfWickets.push({ wicket: wickets, runs, balls: legalBalls, batterId: line.id });
    }
    if (stand) stand.unbroken = hurt;
    stand = null;
    if (striker === e.dismissed_id) striker = null;
    else if (nonStriker === e.dismissed_id) nonStriker = null;
  };
  openStand();

  for (const e of innings.events) {
    if (e.kind === 'swap') {
      swap();
    } else if (e.kind === 'bowler') {
      bowler = e.new_player_id;
    } else if (e.kind === 'batter_in') {
      const line = batter(e.new_player_id!);
      line.dismissal = null;
      if (striker === null) striker = line.id;
      else nonStriker = line.id;
      if (e.on_strike !== null && (striker === line.id) !== e.on_strike) swap();
      openStand();
    } else if (e.kind === 'retire') {
      dismiss(e);
    } else {
      const legal = e.delivery === 'legal';
      const total = ballRuns(e);
      const conceded = ballConceded(e);
      const overNo = Math.floor(legalBalls / 6);
      let over: Over | undefined = overs[overs.length - 1];
      if (!over || over.number !== overNo) {
        over = { number: overNo, bowlerId: e.bowler_id!, runs: 0, wickets: 0, conceded: 0, legal: 0, balls: [], mixedBowlers: false };
        overs.push(over);
      }

      runs += total;
      if (legal) legalBalls++;
      if (e.delivery === 'wide') extras.wides += 1 + e.runs_extra;
      if (e.delivery === 'noball') extras.noballs += 1;
      if (e.extra_kind === 'bye') extras.byes += e.runs_extra;
      if (e.extra_kind === 'legbye') extras.legbyes += e.runs_extra;

      const bat = batter(e.striker_id!);
      bat.runs += e.runs_bat;
      if (e.delivery !== 'wide') bat.balls++;
      if (e.is_boundary && e.runs_bat === 4) bat.fours++;
      if (e.is_boundary && e.runs_bat === 6) bat.sixes++;

      const bowl = bowlerLine(e.bowler_id!);
      bowl.runs += conceded;
      if (legal) bowl.balls++;
      if (legal && conceded === 0) bowl.dots++;
      if (e.delivery === 'wide') bowl.wides += 1 + e.runs_extra;
      if (e.delivery === 'noball') bowl.noballs++;
      if (isBowlerWicket(e.wicket_type)) bowl.wickets++;

      if (e.fielder_id && e.wicket_type) {
        const f = fielders.get(e.fielder_id) ?? { id: e.fielder_id, catches: 0, stumpings: 0, runOuts: 0 };
        if (e.wicket_type === 'caught') f.catches++;
        if (e.wicket_type === 'stumped') f.stumpings++;
        if (e.wicket_type === 'run_out') f.runOuts++;
        if (f.catches + f.stumpings + f.runOuts > 0) fielders.set(f.id, f);
      }

      over.balls.push(e);
      over.runs += total;
      over.conceded += conceded;
      if (legal) over.legal++;
      if (e.bowler_id !== over.bowlerId) over.mixedBowlers = true;
      if (e.wicket_type) over.wickets++;

      if (stand) {
        (stand as Partnership).runs += total;
        if (legal) (stand as Partnership).balls++;
      }

      // The event records who was actually on strike, so replays never depend on guesswork.
      striker = e.striker_id;
      nonStriker = e.non_striker_id;
      bowler = e.bowler_id;
      if ((e.runs_bat + e.runs_extra) % 2 === 1) swap();
      if (e.dismissed_id) dismiss(e);

      // A free hit carries over a wide or another no-ball.
      if (e.delivery === 'noball') freeHit = true;
      else if (legal) freeHit = false;

      if (legal && legalBalls % 6 === 0) {
        if (!over.mixedBowlers && over.conceded === 0) bowl.maidens++;
        swap();
        lastOverBowler = e.bowler_id;
        bowler = null;
      }
    }
  }

  extras.total = extras.wides + extras.noballs + extras.byes + extras.legbyes;
  const available = players.some(
    (p) => p.side === innings.batting_side && p.is_playing && p.id !== striker && p.id !== nonStriker && !batters.get(p.id)?.out,
  );
  const missing = striker === null || nonStriker === null;
  let complete: EndReason | null = innings.status === 'completed' ? innings.end_reason : null;
  if (!complete) {
    if (innings.target !== null && runs >= innings.target) complete = 'target';
    else if (wickets >= wicketLimit(innings, playersPerSide) || (missing && !available)) complete = 'all_out';
    else if (legalBalls >= innings.max_overs * 6) complete = 'overs';
  }

  return {
    runs, wickets, legalBalls, extras,
    batters: [...batters.values()], bowlers: [...bowlers.values()], fielders: [...fielders.values()],
    strikerId: striker, nonStrikerId: nonStriker, bowlerId: bowler, lastOverBowlerId: lastOverBowler,
    freeHit, overs, partnerships, fallOfWickets,
    needsBatter: !complete && missing,
    needsBowler: !complete && bowler === null,
    complete,
  };
}

// ---------------------------------------------------------------- building events
export interface BallInput {
  delivery: Delivery;
  runsBat?: number;
  runsExtra?: number;
  extraKind?: ExtraKind | null;
  boundary?: boolean;
  wicket?: { type: WicketType; dismissedId: string; fielderId?: string | null } | null;
}

type EventFields = Partial<BallEvent> & Pick<BallEvent, 'kind'>;

export function makeEvent(innings: Innings, id: string, fields: EventFields, at = new Date().toISOString()): BallEvent {
  return {
    striker_id: null, non_striker_id: null, bowler_id: null, delivery: null, runs_bat: 0, runs_extra: 0, extra_kind: null,
    is_boundary: false, wicket_type: null, dismissed_id: null, fielder_id: null, new_player_id: null, on_strike: null,
    ...fields,
    id, innings_id: innings.id, seq: (innings.events.at(-1)?.seq ?? 0) + 1, created_at: at,
  };
}

export function ballFields(state: InningsState, input: BallInput): EventFields {
  const runsBat = input.runsBat ?? 0;
  return {
    kind: 'ball',
    striker_id: state.strikerId, non_striker_id: state.nonStrikerId, bowler_id: state.bowlerId,
    delivery: input.delivery, runs_bat: runsBat, runs_extra: input.runsExtra ?? 0, extra_kind: input.extraKind ?? null,
    is_boundary: input.boundary ?? (runsBat === 4 || runsBat === 6),
    wicket_type: input.wicket?.type ?? null, dismissed_id: input.wicket?.dismissedId ?? null, fielder_id: input.wicket?.fielderId ?? null,
  };
}

/** The last ball (or retirement) plus any new batter or bowler chosen after it. */
export function undoIds(events: BallEvent[]): string[] {
  let i = events.length - 1;
  while (i > 0 && events[i].kind !== 'ball' && events[i].kind !== 'retire') i--;
  return events.slice(Math.max(i, 0)).map((e) => e.id);
}

export function allowedWickets(delivery: Delivery, freeHit: boolean): WicketType[] {
  if (delivery === 'noball' || (freeHit && delivery === 'legal')) return ['run_out'];
  if (delivery === 'wide') return freeHit ? ['run_out'] : ['stumped', 'run_out', 'hit_wicket'];
  return ['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket'];
}

export function availableBatters(innings: Innings, state: InningsState, players: MatchPlayer[]) {
  const out = new Set(state.batters.filter((b) => b.out).map((b) => b.id));
  return players.filter(
    (p) => p.side === innings.batting_side && p.is_playing && p.id !== state.strikerId && p.id !== state.nonStrikerId && !out.has(p.id),
  );
}

export const maxBallsPerBowler = (innings: Innings) => (innings.is_super_over ? 6 : Math.ceil(innings.max_overs / 5) * 6);

export function availableBowlers(innings: Innings, state: InningsState, players: MatchPlayer[]) {
  const cap = maxBallsPerBowler(innings);
  return players
    .filter((p) => p.side !== innings.batting_side && p.is_playing)
    .map((player) => {
      const line = state.bowlers.find((b) => b.id === player.id) ?? null;
      const bowledLast = player.id === state.lastOverBowlerId;
      return { player, line, bowledLast, quotaDone: (line?.balls ?? 0) >= cap };
    });
}

// ---------------------------------------------------------------- match flow
export type NextStep =
  | { kind: 'toss' } | { kind: 'innings'; number: number; battingSide: Side } | { kind: 'play' }
  | { kind: 'innings_done'; reason: EndReason } | { kind: 'tie' } | { kind: 'result' } | { kind: 'finished' };

export function nextInningsSide(match: Match, innings: Innings[]): Side {
  const prev = innings.at(-1);
  if (!prev) return match.toss_decision === 'bat' ? match.toss_winner! : other(match.toss_winner!);
  // The side that batted last bats first in a Super Over.
  return (innings.length + 1) % 2 === 0 ? other(prev.batting_side) : prev.batting_side;
}

export function nextStep(bundle: MatchBundle): NextStep {
  const { match, innings, players } = bundle;
  if (match.status === 'completed' || match.status === 'cancelled') return { kind: 'finished' };
  if (match.status === 'upcoming') return { kind: 'toss' };
  const last = innings.at(-1);
  if (last?.status === 'live') {
    const s = reduceInnings(last, players, match.players_per_side);
    return s.complete ? { kind: 'innings_done', reason: s.complete } : { kind: 'play' };
  }
  if (innings.length < 2 || innings.length % 2 === 1) {
    return { kind: 'innings', number: innings.length + 1, battingSide: nextInningsSide(match, innings) };
  }
  return computeResult(bundle)?.type === 'tie' ? { kind: 'tie' } : { kind: 'result' };
}

export interface Result {
  type: 'runs' | 'wickets' | 'super_over' | 'tie';
  winner: Side | null;
  text: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function computeResult({ match, innings, players }: Pick<MatchBundle, 'match' | 'innings' | 'players'>): Result | null {
  if (innings.length < 2 || innings.length % 2 === 1) return null;
  const s = innings.map((i) => reduceInnings(i, players, match.players_per_side));
  const name = (side: Side) => (side === 'a' ? match.team_a_name : match.team_b_name);
  const [i1, i2] = innings;
  if (s[0].runs > s[1].runs) {
    return { type: 'runs', winner: i1.batting_side, text: `${name(i1.batting_side)} won by ${plural(s[0].runs - s[1].runs, 'run')}` };
  }
  if (s[1].runs > s[0].runs) {
    const left = i2.max_overs * 6 - s[1].legalBalls;
    const text = `${name(i2.batting_side)} won by ${plural(match.players_per_side - 1 - s[1].wickets, 'wicket')}`;
    return { type: 'wickets', winner: i2.batting_side, text: left > 0 ? `${text} (${plural(left, 'ball')} left)` : text };
  }
  const n = innings.length;
  if (n > 2 && s[n - 2].runs !== s[n - 1].runs) {
    const winner = innings[s[n - 2].runs > s[n - 1].runs ? n - 2 : n - 1].batting_side;
    return { type: 'super_over', winner, text: `Match tied, ${name(winner)} won the Super Over` };
  }
  return { type: 'tie', winner: null, text: 'Match tied' };
}

/** Applies one op to the local copy of a match. Mirrors apply_match_ops on the server. */
export function applyOp(bundle: MatchBundle, op: MatchOp): MatchBundle {
  const { match, innings } = bundle;
  const withMatch = (patch: Partial<Match>): MatchBundle => ({ ...bundle, match: { ...match, ...patch } });
  const editInnings = (id: string, edit: (i: Innings) => Innings) =>
    withScores({ ...bundle, innings: innings.map((i) => (i.id === id ? edit(i) : i)) });

  switch (op.type) {
    case 'start':
      return withMatch({ status: 'live', toss_winner: op.data.toss_winner, toss_decision: op.data.toss_decision });
    case 'start_innings': {
      const isSuper = op.data.number > 2;
      const prev = innings.at(-1);
      const target = op.data.number % 2 === 0 && prev ? reduceInnings(prev, bundle.players, match.players_per_side).runs + 1 : null;
      return withScores({
        ...bundle,
        innings: [...innings, {
          ...op.data, match_id: match.id, is_super_over: isSuper, max_overs: isSuper ? 1 : match.overs, target,
          status: 'live', end_reason: null, events: [],
        }],
      });
    }
    case 'event':
      return editInnings(op.data.innings_id, (i) => ({ ...i, events: [...i.events, op.data] }));
    case 'undo':
      return editInnings(op.data.innings_id, (i) => ({ ...i, events: i.events.filter((e) => !op.data.event_ids.includes(e.id)) }));
    case 'end_innings':
      return editInnings(op.data.innings_id, (i) => ({ ...i, status: 'completed', end_reason: op.data.reason }));
    case 'pause':
      return withMatch({ status: 'paused' });
    case 'resume':
      return withMatch({ status: 'live' });
    case 'cancel':
      return withMatch({ status: 'cancelled' });
    case 'complete': {
      const at = new Date().toISOString();
      if (op.data.abandoned) return withMatch({ status: 'completed', completed_at: at, result_type: 'no_result', result_text: 'No result' });
      const r = computeResult(bundle);
      return withMatch({
        status: 'completed', completed_at: at, result_type: r?.type ?? null, winner_side: r?.winner ?? null,
        result_text: r?.text ?? null, player_of_match: op.data.player_of_match,
      });
    }
  }
}

function withScores(bundle: MatchBundle): MatchBundle {
  const patch: Partial<Match> = {};
  for (const i of bundle.innings) {
    if (i.is_super_over) continue;
    const s = reduceInnings(i, bundle.players, bundle.match.players_per_side);
    if (i.batting_side === 'a') Object.assign(patch, { score_a: s.runs, wickets_a: s.wickets, balls_a: s.legalBalls });
    else Object.assign(patch, { score_b: s.runs, wickets_b: s.wickets, balls_b: s.legalBalls });
  }
  return { ...bundle, match: { ...bundle.match, ...patch } };
}

/** Suggests a Player of the Match; the scorer makes the final choice. */
export function rankPerformers(bundle: MatchBundle): { player: MatchPlayer; points: number }[] {
  const points = new Map<string, number>();
  const add = (id: string, n: number) => points.set(id, (points.get(id) ?? 0) + n);
  for (const i of bundle.innings) {
    if (i.is_super_over) continue;
    const s = reduceInnings(i, bundle.players, bundle.match.players_per_side);
    s.batters.forEach((b) => add(b.id, b.runs + b.fours + 2 * b.sixes));
    s.bowlers.forEach((b) => add(b.id, 25 * b.wickets + 10 * b.maidens));
    s.fielders.forEach((f) => add(f.id, 10 * (f.catches + f.stumpings + f.runOuts)));
  }
  const winner = computeResult(bundle)?.winner;
  return bundle.players
    .filter((p) => p.is_playing)
    .map((player) => ({ player, points: (points.get(player.id) ?? 0) + (player.side === winner ? 10 : 0) }))
    .sort((a, b) => b.points - a.points);
}
