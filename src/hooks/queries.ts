import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { errorText } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { inboxApi, matchApi, type MatchFilter, PAGE, playerApi, searchApi, teamApi, tournamentApi } from '@/services/api';
import type { SearchKind, TournamentStatus } from '@/services/types';
import { loadMatch } from '@/store/scoring';
import { useSession } from '@/store/session';
import { toast } from '@/store/ui';

import { useDebounced } from './use-debounced';

const nextOffset = (last: unknown[], pages: unknown[][]) => (last.length === PAGE ? pages.length * PAGE : undefined);

export const usePlayer = (id: string | null | undefined) =>
  useQuery({ queryKey: ['player', id], queryFn: () => playerApi.get(id!), enabled: !!id });
export const useMyPlayer = () => usePlayer(useSession((s) => s.playerId));

export const useMyTeams = () => useQuery({ queryKey: ['teams'], queryFn: teamApi.mine });
export const useTeam = (id: string) => useQuery({ queryKey: ['team', id], queryFn: () => teamApi.get(id), enabled: !!id });
export const useTeamStats = (id: string) => useQuery({ queryKey: ['team-stats', id], queryFn: () => teamApi.stats(id) });

export const useMatches = (filter: MatchFilter) =>
  useInfiniteQuery({
    queryKey: ['matches', filter],
    queryFn: ({ pageParam }) => matchApi.list(filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
  });

export const useTournaments = (scope: 'mine' | 'all', status: TournamentStatus[] | null, query: string) =>
  useInfiniteQuery({
    queryKey: ['tournaments', scope, status, query],
    queryFn: ({ pageParam }) => tournamentApi.list(scope, status, query, pageParam),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
  });
export const useTournament = (id: string) => useQuery({ queryKey: ['tournament', id], queryFn: () => tournamentApi.get(id), enabled: !!id });
export const useLeaders = (id: string) => useQuery({ queryKey: ['leaders', id], queryFn: () => tournamentApi.leaders(id) });

export const useInbox = () =>
  useInfiniteQuery({ queryKey: ['inbox'], queryFn: ({ pageParam }) => inboxApi.list(pageParam), initialPageParam: 0, getNextPageParam: nextOffset });
export const useUnread = () => useQuery({ queryKey: ['unread'], queryFn: inboxApi.unread, refetchInterval: 120_000 });
export const useInvitations = () => useQuery({ queryKey: ['invitations'], queryFn: inboxApi.invitations });

/** Debounced search. `settling` is true while the user is still typing. */
export function useSearch(text: string, kinds: SearchKind[]) {
  const query = useDebounced(text.trim());
  const enabled = query.length >= 2;
  const result = useInfiniteQuery({
    queryKey: ['search', query.toLowerCase(), kinds],
    queryFn: ({ pageParam }) => searchApi.run(query, kinds, pageParam),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled,
    staleTime: 60_000,
  });
  return { ...result, hits: result.data?.pages.flat() ?? [], enabled, settling: text.trim() !== query || (enabled && result.isPending) };
}

/** A match that updates while it is live: Realtime when connected, polling when not. */
export function useLiveMatch(id: string) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const query = useQuery({
    queryKey: ['match', id],
    queryFn: () => loadMatch(id),
    refetchInterval: (q) => {
      const status = q.state.data?.match.status;
      return !connected && (status === 'live' || status === 'paused') ? 10_000 : false;
    },
  });
  const status = query.data?.match.status;
  const watching = status === 'live' || status === 'paused' || status === 'upcoming';
  useEffect(() => {
    if (!watching) return;
    const channel = supabase
      .channel(`match-${id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${id}` }, () => {
        void client.invalidateQueries({ queryKey: ['match', id] });
      })
      .subscribe((s) => setConnected(s === 'SUBSCRIBED'));
    return () => {
      setConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [id, watching, client]);
  return query;
}

/** A change on the server: shows the outcome and refreshes whatever it affects. */
export function useAction<A = void, R = unknown>(
  run: (args: A) => Promise<R>,
  options: { success?: string; refresh?: string[]; onDone?: (result: R, args: A) => void; quiet?: boolean } = {},
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    // Say so when offline instead of waiting silently for a connection.
    networkMode: 'always',
    onSuccess: async (result, args) => {
      if (options.success) toast(options.success);
      options.onDone?.(result, args);
      await Promise.all((options.refresh ?? []).map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
    onError: (e) => {
      if (!options.quiet) toast(errorText(e), 'error');
    },
  });
}
