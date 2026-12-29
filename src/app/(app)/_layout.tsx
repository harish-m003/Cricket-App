import { Stack } from 'expo-router';

import { AppServices } from '@/components/shell/app-services';
import { useTheme } from '@/lib/theme';

/** Everything in this group needs a player profile; the root layout guards the whole group. */
export default function AppLayout() {
  const { c } = useTheme();
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(main)" />
        {/* No swipe-back here: it is too easy to trigger while scoring. */}
        <Stack.Screen name="match/[id]/score" options={{ gestureEnabled: false }} />
      </Stack>
      <AppServices />
    </>
  );
}
