import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { secureStorage } from './secure-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(url && key);

export const supabase = createClient(url || 'https://not-configured.invalid', key || 'not-configured', {
  auth: { storage: secureStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

/** Ends the session on this device only, even if the account behind it no longer exists. */
export async function endSession() {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error && url) await secureStorage.removeItem(`sb-${new URL(url).hostname.split('.')[0]}-auth-token`);
}

AppState.addEventListener('change', (state) => {
  if (state === 'active') void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});
