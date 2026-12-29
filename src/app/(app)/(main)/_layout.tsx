import { Drawer } from 'expo-router/drawer';
import { useReducedMotion } from 'react-native-reanimated';

import { Sidebar } from '@/components/shell/sidebar';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/lib/theme';

export default function MainLayout() {
  const { wide, width } = useLayout();
  const { c } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Drawer
      backBehavior="initialRoute"
      drawerContent={({ navigation }) => <Sidebar onNavigate={() => !wide && navigation.closeDrawer()} />}
      screenOptions={{
        headerShown: false,
        drawerType: wide ? 'permanent' : 'front',
        drawerStyle: { width: wide ? 280 : Math.min(width * 0.82, 320), backgroundColor: c.surface, borderRightColor: c.line, borderRightWidth: wide ? 1 : 0 },
        overlayColor: 'rgba(0, 0, 0, 0.45)',
        overlayAccessibilityLabel: 'Close menu',
        // Only a swipe that starts at the very edge opens the menu, so sideways
        // scrolling in tables, tabs and charts is left alone.
        swipeEnabled: !reduced,
        swipeEdgeWidth: 28,
        sceneStyle: { backgroundColor: c.bg },
        lazy: true,
      }}
    >
      {/* Drawers only show screens that are declared here. */}
      <Drawer.Screen name="index" options={{ title: 'Dashboard' }} />
      <Drawer.Screen name="teams" options={{ title: 'My Teams' }} />
      <Drawer.Screen name="matches" options={{ title: 'Matches' }} />
      <Drawer.Screen name="tournaments" options={{ title: 'Tournaments' }} />
      <Drawer.Screen name="search" options={{ title: 'Search' }} />
      <Drawer.Screen name="profile" options={{ title: 'My Profile' }} />
      <Drawer.Screen name="settings" options={{ title: 'Settings' }} />
      <Drawer.Screen name="help" options={{ title: 'Help & Support' }} />
    </Drawer>
  );
}
