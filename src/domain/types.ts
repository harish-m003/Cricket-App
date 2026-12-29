export type Role = 'batter' | 'bowler' | 'all_rounder' | 'wicketkeeper';
export type Side = 'a' | 'b';
export type MatchStatus = 'upcoming' | 'live' | 'paused' | 'completed' | 'cancelled';
export type MatchType = 'friendly' | 'practice' | 'tournament';
export type MatchFormat = 't5' | 't10' | 't20' | 'odi' | 'custom';
export type Delivery = 'legal' | 'wide' | 'noball';
export type ExtraKind = 'bye' | 'legbye';
export type WicketType =
  | 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | 'hit_wicket' | 'retired_hurt' | 'retired_out';
export type EndReason = 'all_out' | 'overs' | 'target' | 'declared' | 'abandoned';
export type EventKind = 'ball' | 'retire' | 'batter_in' | 'bowler' | 'swap';

export interface Match {
  id: string;
  code: string;
  created_by: string | null;
  type: MatchType;
  format: MatchFormat;
  overs: number;
  players_per_side: number;
  venue: string | null;
  scheduled_at: string;
  status: MatchStatus;
  team_a_id: string | null;
  team_b_id: string | null;
  team_a_name: string;
  team_b_name: string;
  team_a_logo: string | null;
  team_b_logo: string | null;
  tournament_id: string | null;
  toss_winner: Side | null;
  toss_decision: 'bat' | 'bowl' | null;
  score_a: number | null;
  wickets_a: number | null;
  balls_a: number | null;
  score_b: number | null;
  wickets_b: number | null;
  balls_b: number | null;
  result_type: 'runs' | 'wickets' | 'super_over' | 'tie' | 'no_result' | 'awarded' | null;
  winner_side: Side | null;
  result_text: string | null;
  player_of_match: string | null;
  revision: number;
  completed_at: string | null;
}

export interface MatchPlayer {
  id: string;
  match_id: string;
  side: Side;
  player_id: string | null;
  name: string;
  jersey_number: number | null;
  role: Role;
  photo_url: string | null;
  is_captain: boolean;
  is_vice_captain: boolean;
  is_keeper: boolean;
  is_playing: boolean;
  position: number;
  registered?: boolean;
}

export interface BallEvent {
  id: string;
  innings_id: string;
  seq: number;
  kind: EventKind;
  striker_id: string | null;
  non_striker_id: string | null;
  bowler_id: string | null;
  delivery: Delivery | null;
  runs_bat: number;
  runs_extra: number;
  extra_kind: ExtraKind | null;
  is_boundary: boolean;
  wicket_type: WicketType | null;
  dismissed_id: string | null;
  fielder_id: string | null;
  new_player_id: string | null;
  on_strike: boolean | null;
  created_at: string;
}

export interface Innings {
  id: string;
  match_id: string;
  number: number;
  batting_side: Side;
  is_super_over: boolean;
  max_overs: number;
  target: number | null;
  opening_striker: string;
  opening_non_striker: string;
  opening_bowler: string;
  status: 'live' | 'completed';
  end_reason: EndReason | null;
  events: BallEvent[];
}

export interface MatchBundle {
  match: Match;
  can_score: boolean;
  is_creator: boolean;
  is_knockout: boolean;
  tournament_name: string | null;
  scorers: string[];
  players: MatchPlayer[];
  innings: Innings[];
}

/** One scoring action. Ops are queued offline and replayed on the server in order. */
export type MatchOp = { op_id: string } & (
  | { type: 'start'; data: { toss_winner: Side; toss_decision: 'bat' | 'bowl' } }
  | {
      type: 'start_innings';
      data: {
        id: string;
        number: number;
        batting_side: Side;
        opening_striker: string;
        opening_non_striker: string;
        opening_bowler: string;
      };
    }
  | { type: 'event'; data: BallEvent }
  | { type: 'undo'; data: { innings_id: string; event_ids: string[] } }
  | { type: 'end_innings'; data: { innings_id: string; reason: EndReason } }
  | { type: 'pause' | 'resume' | 'cancel'; data: Record<string, never> }
  | { type: 'complete'; data: { player_of_match: string | null; abandoned?: boolean } }
);
