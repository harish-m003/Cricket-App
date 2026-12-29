import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { toAppError } from './errors';

onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false)));
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
}

const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 7 * DAY,
      // Retry flaky connections, but not answers the server has already given.
      retry: (count, error) => toAppError(error).kind === 'network' && count < 2,
    },
  },
});

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'query-cache', throttleTime: 2000 });

/** Forgets everything loaded so far, in memory and on the device. */
export async function clearCache() {
  queryClient.clear();
  await persister.removeClient();
}

/** Last-seen data is kept on the device, so screens open instantly and work offline. */
export const persistOptions = {
  persister,
  maxAge: 7 * DAY,
  buster: '1',
  dehydrateOptions: {
    shouldDehydrateQuery: (q: { state: { status: string }; queryKey: readonly unknown[] }) =>
      q.state.status === 'success' && !['search', 'match'].includes(String(q.queryKey[0])),
  },
};
