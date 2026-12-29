import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { toAppError } from '@/lib/errors';
import { localDb } from '@/lib/local-db';
import { disableNotifications } from '@/lib/notifications';
import { clearCache, queryClient } from '@/lib/query';
import { endSession } from '@/lib/supabase';
import { accountApi } from '@/services/api';
import { removeAllImages } from '@/services/media';
import type { Profile } from '@/services/types';

import { usePrefs } from './prefs';

const KEY = 'session:v1';

interface SessionState {
  status: 'loading' | 'new' | 'ready';
  profile: Profile | null;
  playerId: string | null;
  start: () => Promise<void>;
  setProfile: (profile: Profile, playerId?: string) => void;
  reload: () => Promise<void>;
  /** Deletes the account and everything in it, then returns to the welcome screen. */
  deleteAccount: () => Promise<void>;
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'loading',
  profile: null,
  playerId: null,
  /** Opens straight to the dashboard from the saved profile, then refreshes it in the background. */
  async start() {
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    const saved = raw ? (JSON.parse(raw) as Pick<SessionState, 'profile' | 'playerId'>) : null;
    if (saved?.profile) set({ ...saved, status: 'ready' });
    try {
      await get().reload();
    } catch (e) {
      // Offline: keep the saved profile. With none, onboarding will explain the problem.
      if (!saved?.profile) set({ status: 'new' });
      else console.warn('Profile refresh failed:', toAppError(e).message);
    }
  },
  setProfile(profile, playerId) {
    const next = { profile, playerId: playerId ?? get().playerId };
    set({ ...next, status: 'ready' });
    void AsyncStorage.setItem(KEY, JSON.stringify(next));
  },
  async reload() {
    const uid = await accountApi.currentUserId();
    const profile = uid ? await accountApi.myProfile(uid) : null;
    if (profile) return get().setProfile(profile, await accountApi.myPlayerId());
    // Signed out, or the account was moved to another device.
    await AsyncStorage.removeItem(KEY);
    queryClient.clear();
    // The profile stays until it is replaced, because signed-in screens are still unmounting.
    set({ status: 'new', playerId: null });
  },
  async deleteAccount() {
    const uid = await accountApi.currentUserId();
    await removeAllImages(); // first, while this device is still allowed to
    try {
      await accountApi.remove();
    } catch (e) {
      // The reply may have been lost after the server finished. If the profile is gone, it worked.
      const gone = uid && toAppError(e).kind !== 'network' && (await accountApi.myProfile(uid).catch(() => undefined)) === null;
      if (!gone) throw e;
    }
    await disableNotifications().catch(() => undefined);
    await localDb.wipe().catch(() => undefined);
    await endSession();
    await AsyncStorage.removeItem(KEY);
    await clearCache();
    usePrefs.getState().set({ push: null });
    set({ status: 'new', playerId: null });
  },
}));
