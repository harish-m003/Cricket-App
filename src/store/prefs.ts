import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemeChoice = 'system' | 'light' | 'dark';

interface Prefs {
  theme: ThemeChoice;
  /** Null until the user has answered; the permission prompt only follows an explicit yes. */
  push: boolean | null;
  matchReminders: boolean;
  haptics: boolean;
  hydrated: boolean;
  set: (patch: Partial<Pick<Prefs, 'theme' | 'push' | 'matchReminders' | 'haptics'>>) => void;
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({ theme: 'system', push: null, matchReminders: true, haptics: true, hydrated: false, set: (patch) => set(patch) }),
    {
      name: 'prefs:v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ theme, push, matchReminders, haptics }) => ({ theme, push, matchReminders, haptics }),
      onRehydrateStorage: () => () => usePrefs.setState({ hydrated: true }),
    },
  ),
);
