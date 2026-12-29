import { ballRuns, type BatterLine, type InningsState } from './scoring';
import type { BallEvent, Match, MatchFormat, MatchPlayer, MatchType, Role, Side, WicketType } from './types';

export const oversText = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const rate = (runs: number, balls: number) => (balls > 0 ? ((runs * 6) / balls).toFixed(2) : '0.00');
export const strikeRate = (runs: number, balls: number) => (balls > 0 ? ((runs * 100) / balls).toFixed(1) : '-');
export const teamName = (m: Pick<Match, 'team_a_name' | 'team_b_name'>, side: Side) => (side === 'a' ? m.team_a_name : m.team_b_name);

export const ROLE_LABEL: Record<Role, string> = {
  batter: 'Batter', bowler: 'Bowler', all_rounder: 'All-Rounder', wicketkeeper: 'Wicketkeeper',
};
export const FORMAT_LABEL: Record<MatchFormat, string> = { t5: 'T5', t10: 'T10', t20: 'T20', odi: 'ODI', custom: 'Custom' };
export const FORMAT_OVERS: Record<Exclude<MatchFormat, 'custom'>, number> = { t5: 5, t10: 10, t20: 20, odi: 50 };
export const TYPE_LABEL: Record<MatchType, string> = { friendly: 'Friendly', practice: 'Practice', tournament: 'Tournament' };
export const WICKET_LABEL: Record<WicketType, string> = {
  bowled: 'Bowled', caught: 'Caught', lbw: 'LBW', run_out: 'Run out', stumped: 'Stumped', hit_wicket: 'Hit wicket',
  retired_hurt: 'Retired hurt', retired_out: 'Retired out',
};

export const oversLabel = (n: number) => `${n} ${n === 1 ? 'over' : 'overs'}`;
export const formatText = (m: Pick<Match, 'format' | 'overs'>) => (m.format === 'custom' ? oversLabel(m.overs) : FORMAT_LABEL[m.format]);

/** Short label for a ball in the over strip. */
export function ballLabel(e: BallEvent): string {
  const w = e.wicket_type ? 'W' : '';
  const runs = e.runs_bat + e.runs_extra;
  if (e.delivery === 'wide') return `${w}wd${runs || ''}`;
  if (e.delivery === 'noball') return `${w}nb${runs || ''}`;
  if (w) return runs ? `W${runs}` : 'W';
  if (e.extra_kind === 'bye') return `${runs}b`;
  if (e.extra_kind === 'legbye') return `${runs}lb`;
  return runs === 0 ? '•' : String(runs);
}

export function ballSpeech(e: BallEvent): string {
  const parts: string[] = [];
  if (e.wicket_type) parts.push(`wicket, ${WICKET_LABEL[e.wicket_type].toLowerCase()}`);
  if (e.delivery === 'wide') parts.push('wide');
  if (e.delivery === 'noball') parts.push('no ball');
  const total = ballRuns(e);
  parts.push(total === 0 ? 'dot ball' : `${total} run${total === 1 ? '' : 's'}`);
  return parts.join(', ');
}

/** "Manav Reddy" becomes "M. Reddy", for tight spaces. Names like "Blue 7" are left alone. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = words[words.length - 1];
  return words.length > 1 && /^\p{L}{2,}/u.test(last) ? `${words[0][0]}. ${last}` : name;
}

type NameOf = (id: string | null) => string;
export const nameLookup = (players: MatchPlayer[]): NameOf => {
  const map = new Map(players.map((p) => [p.id, p.name]));
  return (id) => (id && map.get(id)) || 'Unknown';
};

export function dismissalText(b: BatterLine, name: NameOf, atCrease: boolean): string {
  const d = b.dismissal;
  if (!d) return atCrease ? 'batting' : 'not out';
  const by = d.bowlerId ? name(d.bowlerId) : '';
  switch (d.type) {
    case 'bowled': return `b ${by}`;
    case 'lbw': return `lbw b ${by}`;
    case 'caught':
      if (!d.fielderId) return `c sub b ${by}`;
      return d.fielderId === d.bowlerId ? `c & b ${by}` : `c ${name(d.fielderId)} b ${by}`;
    case 'stumped': return `st ${d.fielderId ? name(d.fielderId) : 'sub'} b ${by}`;
    case 'hit_wicket': return `hit wicket b ${by}`;
    case 'run_out': return d.fielderId ? `run out (${name(d.fielderId)})` : 'run out';
    case 'retired_hurt': return 'retired hurt';
    case 'retired_out': return 'retired out';
  }
}

export interface CommentaryLine {
  id: string;
  over: string;
  label: string;
  title: string;
  text: string;
  tone: 'wicket' | 'boundary' | 'extra' | 'normal' | 'info';
}

export function commentary(state: InningsState, events: BallEvent[], name: NameOf): CommentaryLine[] {
  let legal = 0;
  const lines: CommentaryLine[] = [];
  for (const e of events) {
    const over = `${Math.floor(legal / 6)}.${(legal % 6) + 1}`;
    if (e.kind === 'batter_in') {
      lines.push({ id: e.id, over: '', label: '', title: `${name(e.new_player_id)} comes to the crease`, text: '', tone: 'info' });
    } else if (e.kind === 'retire') {
      lines.push({ id: e.id, over: '', label: '', title: `${name(e.dismissed_id)} ${WICKET_LABEL[e.wicket_type!].toLowerCase()}`, text: '', tone: 'info' });
    } else if (e.kind === 'ball') {
      const runs = e.runs_bat + e.runs_extra;
      const n = (x: number) => `${x} run${x === 1 ? '' : 's'}`;
      let text = '';
      let tone: CommentaryLine['tone'] = 'normal';
      if (e.delivery === 'wide') { text = runs ? `wide, and ${n(runs)} taken` : 'wide'; tone = 'extra'; }
      else if (e.delivery === 'noball') {
        text = `no ball${runs ? `, ${n(runs)}${e.extra_kind === 'bye' ? ' in byes' : e.extra_kind === 'legbye' ? ' in leg byes' : ' off the bat'}` : ''}. Free hit next`;
        tone = 'extra';
      } else if (e.extra_kind) { text = `${runs} ${e.extra_kind === 'bye' ? 'bye' : 'leg bye'}${runs === 1 ? '' : 's'}`; tone = 'extra'; }
      else if (e.is_boundary && runs === 4) { text = 'FOUR'; tone = 'boundary'; }
      else if (e.is_boundary && runs === 6) { text = 'SIX'; tone = 'boundary'; }
      else text = runs === 0 ? 'no run' : n(runs);
      if (e.wicket_type) {
        const line = state.batters.find((b) => b.id === e.dismissed_id);
        const how = dismissalText({ ...(line as BatterLine), dismissal: { type: e.wicket_type, bowlerId: e.bowler_id, fielderId: e.fielder_id } }, name, false);
        text = `OUT. ${name(e.dismissed_id)} ${how}${runs ? `, ${n(runs)} completed` : ''}`;
        tone = 'wicket';
      }
      lines.push({ id: e.id, over, label: ballLabel(e), title: `${name(e.bowler_id)} to ${name(e.striker_id)}`, text, tone });
      if (e.delivery === 'legal') legal++;
    }
  }
  return lines.reverse();
}
