import type { NewFixture } from '@/domain/fixtures';
import type { Match, MatchBundle, MatchFormat, MatchOp, MatchStatus, MatchType } from '@/domain/types';
import { toAppError } from '@/lib/errors';
import { endSession, supabase } from '@/lib/supabase';

import type {
  AppNotification, Invitation, Leader, ManualPlayer, PlayerDetail, Profile, ProfileInput, SearchHit, SearchKind, SquadPlayer, Team,
  TeamDetail, TeamListItem, TeamPlayer, TeamStats, Tournament, TournamentDetail, TournamentListItem, TournamentStatus,
} from './types';

export const PAGE = 20;

interface Reply<T> { data: T; error: unknown; status: number }
async function unwrap<T>(request: PromiseLike<{ data: unknown; error: unknown; status: number }>): Promise<T> {
  let reply: Reply<unknown>;
  try {
    reply = await request;
  } catch (e) {
    throw toAppError(e);
  }
  if (reply.error) throw toAppError({ ...(reply.error as object), message: (reply.error as Error).message, status: reply.status });
  return reply.data as T;
}
const rpc = <T>(fn: string, args: Record<string, unknown> = {}) => unwrap<T>(supabase.rpc(fn, args));

async function required<T>(value: Promise<T | null>, what: string): Promise<T> {
  const v = await value;
  if (v === null) throw toAppError({ code: 'P0001', message: `This ${what} could not be found. It may have been deleted.` });
  return v;
}

// ---------------------------------------------------------------- account
export const accountApi = {
  /** Returns the signed-in user id, creating an anonymous account the first time. */
  async ensureSession(): Promise<string> {
    const { data } = await supabase.auth.getSession();
    if (data.session) return data.session.user.id;
    const created = await supabase.auth.signInAnonymously();
    if (created.error) throw toAppError(created.error);
    return created.data.user!.id;
  },
  /**
   * For onboarding: like ensureSession, but first checks that the server still knows this session.
   * A phone can hold one for an account that has been deleted, and nothing can be created with it.
   */
  async startSession(): Promise<string> {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      const { error } = await supabase.auth.getUser();
      if (error) {
        if (error.status !== 401 && error.status !== 403 && error.status !== 404) throw toAppError(error);
        await endSession();
      }
    }
    return accountApi.ensureSession();
  },
  async currentUserId() {
    return (await supabase.auth.getSession()).data.session?.user.id ?? null;
  },
  myProfile: (userId: string) => unwrap<Profile | null>(supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle()),
  createProfile: (userId: string, input: ProfileInput) =>
    unwrap<Profile>(supabase.from('profiles').insert({ user_id: userId, ...input }).select().single()),
  updateProfile: (id: string, patch: Partial<Profile>) =>
    unwrap<Profile>(supabase.from('profiles').update(patch).eq('id', id).select().single()),
  myPlayerId: () => rpc<string>('get_my_player_id'),
  createRecoveryCode: () => rpc<string>('create_recovery_code'),
  recover: (code: string) => rpc<string>('recover_account', { p_code: code }),
  registerPushToken: (token: string, platform: string) => rpc<void>('register_push_token', { p_token: token, p_platform: platform }),
  mediaFolders: () => rpc<string[]>('my_media_folders'),
  remove: () => rpc<void>('delete_account'),
  removePushToken: (token: string) => rpc<void>('remove_push_token', { p_token: token }),
};

export const playerApi = {
  get: (id: string) => required(rpc<PlayerDetail | null>('get_player', { p_player_id: id }), 'player'),
};

export const searchApi = {
  run: (query: string, kinds: SearchKind[], offset = 0) =>
    rpc<SearchHit[]>('search_all', { p_query: query, p_kinds: kinds, p_limit: PAGE, p_offset: offset }),
};

// ---------------------------------------------------------------- teams
export type TeamInput = Pick<Team, 'name' | 'logo_url' | 'location'>;
export const teamApi = {
  mine: () => rpc<TeamListItem[]>('my_teams'),
  get: (id: string) => required(rpc<TeamDetail | null>('get_team', { p_team_id: id }), 'team'),
  stats: (id: string) => rpc<TeamStats>('get_team_stats', { p_team_id: id }),
  create: (id: string, ownerId: string, input: TeamInput) =>
    unwrap<Team>(supabase.from('teams').insert({ id, owner_id: ownerId, ...input }).select().single()),
  update: (id: string, input: TeamInput) => unwrap<Team>(supabase.from('teams').update(input).eq('id', id).select().single()),
  remove: (id: string) => unwrap<null>(supabase.from('teams').delete().eq('id', id)),
  leave: (id: string) => rpc<void>('leave_team', { p_team_id: id }),
  addPlayer: (teamId: string, who: { playerId?: string; manual?: ManualPlayer }, squad: 'xi' | 'reserve', replaceId?: string) =>
    rpc<string>('add_team_player', {
      p_team_id: teamId, p_player_id: who.playerId ?? null, p_manual: who.manual ?? null, p_squad: squad, p_replace: replaceId ?? null,
    }),
  updatePlayer: (id: string, patch: Partial<TeamPlayer> & { display_name?: string }, swapWith?: string) =>
    rpc<void>('update_team_player', { p_id: id, p_patch: patch, p_swap_with: swapWith ?? null }),
  removePlayer: (id: string) => unwrap<null>(supabase.from('team_players').delete().eq('id', id)),
};

// ---------------------------------------------------------------- matches
export interface NewMatch {
  id: string; type: MatchType; format: MatchFormat; overs: number; players_per_side: number; venue: string; scheduled_at: string;
  fixture_id?: string;
  side_a: { team_id: string | null; name: string; players: SquadPlayer[] };
  side_b: { team_id: string | null; name: string; players: SquadPlayer[] };
}
export interface MatchFilter {
  scope: 'mine' | 'all'; status?: MatchStatus[]; type?: MatchType; query?: string; teamId?: string; tournamentId?: string;
}
export const matchApi = {
  list: (f: MatchFilter, offset = 0) =>
    rpc<Match[]>('list_matches', {
      p_scope: f.scope, p_status: f.status ?? null, p_type: f.type ?? null, p_query: f.query || null, p_team: f.teamId ?? null,
      p_tournament: f.tournamentId ?? null, p_limit: PAGE, p_offset: offset,
    }),
  get: (id: string) => required(rpc<MatchBundle | null>('get_match', { p_match_id: id }), 'match'),
  create: (p: NewMatch) => rpc<string>('create_match', { p }),
  update: (id: string, p: { venue?: string; scheduled_at?: string; side_a?: SquadPlayer[]; side_b?: SquadPlayer[] }) =>
    rpc<void>('update_match', { p_match_id: id, p }),
  setScorer: (id: string, playerId: string, allowed: boolean) =>
    rpc<void>('set_match_scorer', { p_match_id: id, p_player_id: playerId, p_allowed: allowed }),
  remove: (id: string) => rpc<void>('delete_match', { p_match_id: id }),
  apply: (id: string, ops: MatchOp[]) => rpc<number>('apply_match_ops', { p_match_id: id, p_ops: ops }),
};

// ---------------------------------------------------------------- tournaments
export type TournamentInput = Omit<Tournament, 'id' | 'code' | 'organizer_id' | 'status' | 'winner_id' | 'runner_up_id' | 'player_of_tournament'>;
export type TournamentPatch = Partial<
  Pick<Tournament, 'name' | 'logo_url' | 'organizer_name' | 'venue' | 'start_date' | 'end_date' | 'rules' | 'player_of_tournament'>>;
export const tournamentApi = {
  list: (scope: 'mine' | 'all', status: TournamentStatus[] | null, query: string, offset = 0) =>
    rpc<TournamentListItem[]>('list_tournaments', { p_scope: scope, p_status: status, p_query: query || null, p_limit: PAGE, p_offset: offset }),
  get: (id: string) => required(rpc<TournamentDetail | null>('get_tournament', { p_id: id }), 'tournament'),
  leaders: (id: string) => rpc<Leader[]>('get_tournament_leaders', { p_id: id }),
  create: (id: string, organizerId: string, input: TournamentInput) =>
    unwrap<Tournament>(supabase.from('tournaments').insert({ id, organizer_id: organizerId, ...input }).select().single()),
  update: (id: string, patch: TournamentPatch) => unwrap<Tournament>(supabase.from('tournaments').update(patch).eq('id', id).select().single()),
  remove: (id: string, withMatches: boolean) => rpc<void>('delete_tournament', { p_id: id, p_delete_matches: withMatches }),
  addTeam: (id: string, team: { teamId?: string; name?: string }) =>
    rpc<string>('add_tournament_team', { p_tournament_id: id, p_team_id: team.teamId ?? null, p_name: team.name ?? null }),
  removeTeam: (id: string) => rpc<void>('remove_tournament_team', { p_id: id }),
  requestToJoin: (id: string, teamId: string) => rpc<string>('request_to_join', { p_tournament_id: id, p_team_id: teamId }),
  setPlayers: (ttId: string, players: SquadPlayer[]) => rpc<void>('set_tournament_players', { p_tt_id: ttId, p_players: players }),
  saveFixtures: (id: string, fixtures: NewFixture[]) => rpc<void>('save_fixtures', { p_tournament_id: id, p_fixtures: fixtures }),
  reopen: (id: string) => rpc<void>('reopen_tournament', { p_tournament_id: id }),
  upsertFixture: (id: string, p: { id: string; home_id?: string; away_id?: string; scheduled_at?: string | null; venue?: string }) =>
    rpc<string>('upsert_fixture', { p_tournament_id: id, p }),
  deleteFixture: (id: string) => rpc<void>('delete_fixture', { p_id: id }),
  award: (id: string, winnerId: string) => rpc<void>('award_fixture', { p_id: id, p_winner_id: winnerId }),
  announce: (id: string, message: string) => rpc<void>('announce', { p_tournament_id: id, p_message: message }),
};

// ---------------------------------------------------------------- inbox
export const inboxApi = {
  list: (offset = 0) =>
    unwrap<AppNotification[]>(supabase.from('notifications').select('*').order('created_at', { ascending: false }).range(offset, offset + PAGE - 1)),
  unread: async () => (await unwrap<{ id: string }[]>(supabase.from('notifications').select('id').is('read_at', null).limit(100))).length,
  markAllRead: () => unwrap<null>(supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)),
  remove: (id: string) => unwrap<null>(supabase.from('notifications').delete().eq('id', id)),
  clear: (profileId: string) => unwrap<null>(supabase.from('notifications').delete().eq('profile_id', profileId)),
  invitations: () => rpc<Invitation[]>('my_invitations'),
  respond: (id: string, accept: boolean) => rpc<void>('respond_invitation', { p_id: id, p_accept: accept }),
};
