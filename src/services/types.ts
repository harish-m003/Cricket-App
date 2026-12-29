import type { TournamentFormat } from '@/domain/fixtures';
import type { Role } from '@/domain/types';

export type NotificationType =
  | 'upcoming_match' | 'team_invitation' | 'tournament_invitation' | 'match_result' | 'fixture_update' | 'announcement';

export interface Profile {
  id: string; user_id: string; player_code: string; full_name: string; nickname: string | null; jersey_number: number | null;
  photo_url: string | null; role: Role; batting_style: 'right' | 'left' | null; bowling_style: string | null;
  is_searchable: boolean; show_stats: boolean; notification_prefs: Partial<Record<NotificationType, boolean>>;
}
export type ProfileInput = Pick<Profile, 'full_name' | 'nickname' | 'jersey_number' | 'photo_url' | 'role'> &
  Partial<Pick<Profile, 'batting_style' | 'bowling_style'>>;

export interface Team {
  id: string; code: string; name: string; logo_url: string | null; location: string | null; owner_id: string | null;
}
export interface TeamListItem extends Team { is_owner: boolean; can_manage: boolean; player_count: number; xi_count: number }
export interface TeamPlayer {
  id: string; player_id: string; player_code: string; registered: boolean; is_me: boolean; name: string; profile_name: string;
  photo_url: string | null; jersey_number: number | null; role: Role; squad: 'xi' | 'reserve';
  is_captain: boolean; is_vice_captain: boolean; is_keeper: boolean; is_manager: boolean;
}
export interface TeamDetail extends Team { can_manage: boolean; is_owner: boolean; owner_name: string | null; players: TeamPlayer[] }
export interface TeamStats {
  matches: number; won: number; lost: number; tied: number; no_result: number;
  players: { player_id: string; name: string; photo_url: string | null; matches: number; runs: number; balls: number; wickets: number; dismissals: number }[];
}

export interface ManualPlayer { name: string; jersey_number: number | null; role: Role }

export interface RecentPerformance {
  match_id: string; completed_at: string; team_a_name: string; team_b_name: string; side: 'a' | 'b'; winner_side: 'a' | 'b' | null;
  result_text: string | null; runs: number | null; balls: number | null; not_out: boolean | null; wickets: number | null;
  conceded: number | null; balls_bowled: number | null; dismissals: number | null;
}
export interface PlayerStats {
  matches: number; won: number; lost: number; tied: number; player_of_match: number;
  batting: {
    innings: number; runs: number; balls: number; outs: number; highest: number; highest_not_out: boolean; fours: number; sixes: number;
    fifties: number; hundreds: number; ducks: number; average: number | null; strike_rate: number | null;
  };
  bowling: {
    innings: number; balls: number; runs: number; wickets: number; maidens: number; five_wickets: number; three_wickets: number;
    economy: number | null; average: number | null; strike_rate: number | null; best: { wickets: number; runs: number } | null;
  };
  fielding: { catches: number; stumpings: number; run_outs: number };
  recent: RecentPerformance[];
}
export interface PlayerDetail {
  player: {
    id: string; player_code: string; full_name: string; nickname: string | null; jersey_number: number | null; photo_url: string | null;
    role: Role; batting_style: 'right' | 'left' | null; bowling_style: string | null; registered: boolean;
  };
  is_me: boolean;
  stats: PlayerStats | null;
  teams: Pick<Team, 'id' | 'code' | 'name' | 'logo_url'>[];
  tournaments: { id: string; code: string; name: string; logo_url: string | null; status: TournamentStatus; start_date: string }[];
}

export type SearchKind = 'player' | 'team' | 'tournament';
export interface SearchHit {
  kind: SearchKind; id: string; code: string; name: string; subtitle: string | null; image_url: string | null;
  role: Role | null; jersey_number: number | null; registered: boolean;
}

export interface SquadPlayer {
  player_id: string | null; name: string; jersey_number: number | null; role: Role; photo_url?: string | null;
  is_captain?: boolean; is_vice_captain?: boolean; is_keeper?: boolean; is_playing?: boolean;
}

export type TournamentStatus = 'draft' | 'live' | 'completed' | 'cancelled';
export interface Tournament {
  id: string; code: string; organizer_id: string | null; name: string; logo_url: string | null; organizer_name: string; venue: string | null;
  start_date: string; end_date: string; team_count: number; overs: number; players_per_side: number; format: TournamentFormat;
  legs: number; qualifiers: number; rules: string | null; status: TournamentStatus; winner_id: string | null; runner_up_id: string | null;
  player_of_tournament: string | null;
}
export interface TournamentListItem extends Tournament { is_organizer: boolean; accepted_teams: number; winner_name: string | null }
export interface TournamentTeam {
  id: string; team_id: string | null; name: string; logo_url: string | null; code: string | null; status: 'invited' | 'requested' | 'accepted';
  can_edit: boolean; invitation_id: string | null; players: SquadPlayer[];
}
export interface Fixture {
  id: string; stage: 'league' | 'knockout'; round: number; label: string; position: number; home_id: string | null; away_id: string | null;
  home_seed: number | null; away_seed: number | null; next_fixture_id: string | null; next_slot: 'home' | 'away' | null;
  scheduled_at: string | null; venue: string | null; match_id: string | null; status: 'upcoming' | 'live' | 'completed';
  winner_id: string | null; is_walkover: boolean;
  match: {
    status: string; result_text: string | null; score_a: number | null; wickets_a: number | null; balls_a: number | null;
    score_b: number | null; wickets_b: number | null; balls_b: number | null;
  } | null;
}
export interface Standing {
  tournament_team_id: string; name: string; logo_url: string | null; played: number; won: number; lost: number; tied: number;
  no_result: number; points: number; nrr: number; rank: number;
}
export interface TournamentDetail {
  tournament: Tournament; is_organizer: boolean; player_of_tournament: { id: string; name: string; photo_url: string | null } | null;
  teams: TournamentTeam[]; fixtures: Fixture[]; standings: Standing[];
}
export interface Leader {
  player_id: string; name: string; photo_url: string | null; team_name: string; matches: number; runs: number; balls: number; outs: number;
  highest: number; fours: number; sixes: number; wickets: number; conceded: number; balls_bowled: number; best_wickets: number;
  best_runs: number; dismissals: number; keeper_dismissals: number; points: number;
}
export interface Invitation {
  id: string; kind: 'tournament_invite' | 'tournament_request'; tournament_id: string; tournament_name: string; team_name: string; created_at: string;
}
export interface AppNotification {
  id: string; type: NotificationType; title: string; body: string; read_at: string | null; created_at: string;
  data: { match_id?: string; team_id?: string; tournament_id?: string };
}
