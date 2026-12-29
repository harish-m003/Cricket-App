import { router, usePathname } from 'expo-router';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/avatar';
import { Dashboard, type Icon, LifeBuoy, Search, Settings, Swords, Trophy, User, Users } from '@/components/ui/icons';
import { T } from '@/components/ui/text';
import { ROLE_LABEL } from '@/domain/cricket-format';
import { useTheme } from '@/lib/theme';
import { useSession } from '@/store/session';
import { useUi } from '@/store/ui';

const ITEMS: { href: '/' | '/teams' | '/matches' | '/tournaments' | '/search' | '/profile' | '/settings' | '/help'; label: string; icon: Icon }[] = [
  { href: '/', label: 'Dashboard', icon: Dashboard },
  { href: '/teams', label: 'My Teams', icon: Users },
  { href: '/matches', label: 'Matches', icon: Swords },
  { href: '/tournaments', label: 'Tournaments', icon: Trophy },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/profile', label: 'My Profile', icon: User },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/help', label: 'Help & Support', icon: LifeBuoy },
];

export function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const profile = useSession((s) => s.profile);
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const go = (href: (typeof ITEMS)[number]['href']) => {
    onNavigate();
    if (href !== path) router.navigate(href);
  };
  return (
    <View className="flex-1 bg-surface" style={{ paddingLeft: insets.left }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open my profile"
        onPress={() => go('/profile')}
        className="gap-3 bg-field px-5 pb-5 active:opacity-90"
        style={{ paddingTop: insets.top + 20 }}
      >
        <View className="self-start rounded-full border-2 border-accent">
          <Avatar name={profile?.full_name ?? '?'} uri={profile?.photo_url} size={64} />
        </View>
        <View>
          <T variant="heading" tone="cream" numberOfLines={2}>{profile?.full_name}</T>
          <T variant="small" tone="creamMuted">{profile ? `${ROLE_LABEL[profile.role]}, ${profile.player_code}` : ''}</T>
        </View>
      </Pressable>
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 12, gap: 4 }}>
        {ITEMS.map(({ href, label, icon: IconView }) => {
          const active = path === href;
          return (
            <Pressable
              key={href}
              accessibilityRole="menuitem"
              aria-selected={active}
              onPress={() => go(href)}
              className={`min-h-[48px] flex-row items-center gap-4 rounded-xl px-4 ${active ? 'bg-pitch/15' : 'active:bg-raised'}`}
            >
              {active ? <View className="absolute left-0 h-6 w-1 rounded-full bg-accent" /> : null}
              <IconView size={20} color={active ? c.pitch : c.muted} />
              <T variant={active ? 'strong' : 'body'} tone={active ? 'pitch' : 'ink'} className="shrink" numberOfLines={1}>{label}</T>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** The sidebar for people who have asked their device to reduce motion: same content, no slide. */
export function StaticSidebar() {
  const open = useUi((s) => s.staticSidebar);
  const close = () => useUi.setState({ staticSidebar: false });
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <View className="flex-1 flex-row">
        <View className="w-[82%] max-w-[320px]"><Sidebar onNavigate={close} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={close} className="flex-1 bg-black/45" />
      </View>
    </Modal>
  );
}
