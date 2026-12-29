import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { applyOp } from '@/domain/scoring';
import type { MatchBundle, MatchOp } from '@/domain/types';
import { toAppError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { localDb } from '@/lib/local-db';
import { queryClient } from '@/lib/query';
import { matchApi } from '@/services/api';

export type SyncState = 'synced' | 'syncing' | 'offline' | 'conflict';
type OpInput = MatchOp extends infer O ? (O extends { op_id: string } ? Omit<O, 'op_id'> : never) : never;

interface ScoringState {
  bundle: MatchBundle | null;
  error: string | null;
  sync: SyncState;
  pending: number;
  /** Explains a conflict: what the server refused. */
  conflict: string | null;
  open: (matchId: string) => Promise<void>;
  dispatch: (op: OpInput) => void;
  retry: () => void;
  useServerVersion: () => Promise<void>;
}

/** A server copy, unless this device has unsent scoring for the match. */
export async function loadMatch(matchId: string): Promise<MatchBundle> {
  const local = (await localDb.pendingCount(matchId)) > 0 ? await localDb.loadBundle(matchId) : null;
  if (local) return local;
  try {
    const fresh = await matchApi.get(matchId);
    if (fresh.can_score) await localDb.saveBundle(matchId, fresh);
    return fresh;
  } catch (e) {
    const saved = toAppError(e).kind === 'network' ? await localDb.loadBundle(matchId) : null;
    if (saved) return saved;
    throw e;
  }
}

// Local writes run one after another, in the order the scorer tapped.
let writes: Promise<unknown> = Promise.resolve();

export const useScoring = create<ScoringState>((set, get) => ({
  bundle: null,
  error: null,
  sync: 'synced',
  pending: 0,
  conflict: null,

  async open(matchId) {
    if (get().bundle?.match.id !== matchId) set({ bundle: null, error: null, sync: 'synced', pending: 0, conflict: null });
    try {
      await writes;
      const bundle = await loadMatch(matchId);
      const pending = await localDb.pendingCount(matchId);
      set({ bundle, pending, error: null });
      if (pending) void syncMatch(matchId);
    } catch (e) {
      set({ error: toAppError(e).message });
    }
  },

  dispatch(input) {
    const before = get().bundle;
    if (!before) return;
    const op = { op_id: newId(), ...input } as MatchOp;
    const bundle = applyOp(before, op);
    const id = bundle.match.id;
    set((s) => ({ bundle, pending: s.pending + 1 }));
    queryClient.setQueryData(['match', id], bundle);
    writes = writes.then(() => localDb.commit(id, bundle, op)).then(
      () => void syncMatch(id),
      (e) => {
        set({ error: `This device could not save the last ball: ${toAppError(e).message}` });
      },
    );
  },

  retry() {
    const id = get().bundle?.match.id;
    if (!id) return;
    set({ conflict: null, sync: 'syncing' });
    void syncMatch(id);
  },

  async useServerVersion() {
    const id = get().bundle?.match.id;
    if (!id) return;
    const fresh = await matchApi.get(id); // fetch first: never drop local balls without a replacement
    await localDb.discard(id);
    await localDb.saveBundle(id, fresh);
    queryClient.setQueryData(['match', id], fresh);
    set({ bundle: fresh, pending: 0, conflict: null, sync: 'synced' });
  },
}));

const running = new Map<string, Promise<void>>();
let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Sends queued ops in order. Safe to call at any time; the server ignores ops it has already applied. */
export function syncMatch(matchId: string): Promise<void> {
  const current = running.get(matchId);
  // An op may have been queued just as the current run was finishing, so look again after it.
  if (current) return current.then(() => syncMatch(matchId));
  const job = run(matchId).finally(() => running.delete(matchId));
  running.set(matchId, job);
  return job;
}

async function run(matchId: string) {
  const report = (patch: Partial<ScoringState>) => {
    if (useScoring.getState().bundle?.match.id === matchId) useScoring.setState(patch);
  };
  let sent = false;
  for (;;) {
    const ops = await localDb.pending(matchId);
    if (!ops.length) break;
    if (useScoring.getState().bundle?.match.id === matchId && useScoring.getState().conflict) return;
    report({ sync: 'syncing' });
    try {
      await matchApi.apply(matchId, ops);
    } catch (e) {
      const err = toAppError(e);
      if (err.hint === 'GONE') {
        await localDb.forget(matchId);
        queryClient.removeQueries({ queryKey: ['match', matchId] });
        report({ bundle: null, pending: 0, sync: 'synced', conflict: null, error: err.message });
        return;
      }
      if (err.kind === 'conflict' || err.kind === 'rejected') report({ sync: 'conflict', conflict: err.message });
      else {
        report({ sync: 'offline' });
        retryTimer ??= setTimeout(() => {
          retryTimer = null;
          void syncAll();
        }, 15_000);
      }
      return;
    }
    await localDb.acknowledge(ops);
    sent = true;
    report({ pending: await localDb.pendingCount(matchId) });
  }
  report({ sync: 'synced', pending: 0 });
  if (sent) {
    const status = useScoring.getState().bundle?.match.status;
    void queryClient.invalidateQueries({ queryKey: ['matches'] });
    if (status === 'completed' || status === 'cancelled') {
      // Career, team and tournament numbers all change when a match ends.
      for (const key of ['match', 'player', 'team-stats', 'tournament', 'leaders', 'tournaments']) void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }
}

export async function syncAll() {
  for (const id of await localDb.pendingMatches()) await syncMatch(id);
}

/** Keeps scores moving to the server for as long as the app is running. */
export function startBackgroundSync() {
  void syncAll();
  const net = NetInfo.addEventListener((s) => s.isConnected && void syncAll());
  const app = AppState.addEventListener('change', (s) => s === 'active' && void syncAll());
  return () => {
    net();
    app.remove();
  };
}

