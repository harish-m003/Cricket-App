import '../global.css';

import { Poppins_400Regular } from '@expo-google-fonts/poppins/400Regular';
import { Poppins_500Medium } from '@expo-google-fonts/poppins/500Medium';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { StaticSidebar } from '@/components/shell/sidebar';
import { ConfirmHost } from '@/components/ui/sheet';
import { ToastHost } from '@/components/ui/toast-host';
import { persistOptions, queryClient } from '@/lib/query';
import { applyTheme, useTheme } from '@/lib/theme';
import { usePrefs } from '@/store/prefs';
import { useSession } from '@/store/session';

export { ErrorBoundary } from '@/components/shell/error-boundary';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold });
  const status = useSession((s) => s.status);
  const themeChoice = usePrefs((s) => s.theme);
  const hydrated = usePrefs((s) => s.hydrated);
  const { dark, c } = useTheme();

  useEffect(() => {
    void useSession.getState().start();
  }, []);
  useEffect(() => {
    if (hydrated) return applyTheme(themeChoice);
  }, [themeChoice, hydrated]);

  const ready = (fontsLoaded || !!fontError) && hydrated && status !== 'loading';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={persistOptions}
          // Saved data is shown at once but may be out of date, so always refresh it on launch.
          onSuccess={() => void queryClient.invalidateQueries()}
        >
          <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: c.pitch, background: c.bg, card: c.surface, text: c.ink, border: c.line } }}>
            <StatusBar style={dark ? 'light' : 'dark'} />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
              <Stack.Protected guard={status === 'ready'}>
                <Stack.Screen name="(app)" options={{ animation: 'fade' }} />
              </Stack.Protected>
              <Stack.Protected guard={status === 'new'}>
                <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
              </Stack.Protected>
            </Stack>
            <StaticSidebar />
            <ConfirmHost />
            <ToastHost />
          </ThemeProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
