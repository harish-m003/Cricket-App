import { useNavigation } from 'expo-router';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { IconButton } from '@/components/ui/button';
import { Menu } from '@/components/ui/icons';
import { useLayout } from '@/hooks/use-layout';
import { useUi } from '@/store/ui';

export function MenuButton() {
  const navigation = useNavigation<{ openDrawer?: () => void }>();
  const reduced = useReducedMotion();
  const { wide } = useLayout();
  if (wide) return <View className="w-4" />; // the sidebar is always visible
  return (
    <IconButton
      icon={Menu}
      label="Open menu"
      // The drawer library always animates, so reduced motion uses a plain panel instead.
      onPress={() => (reduced ? useUi.setState({ staticSidebar: true }) : navigation.openDrawer?.())}
    />
  );
}
