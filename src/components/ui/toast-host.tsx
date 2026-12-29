import { Pressable } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/lib/theme';
import { useUi } from '@/store/ui';

import { CircleAlert, CircleCheck, Info } from './icons';
import { T } from './text';

export function ToastHost() {
  const item = useUi((s) => s.toast);
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  if (!item) return null;
  const IconView = { success: CircleCheck, error: CircleAlert, info: Info }[item.tone];
  return (
    <Animated.View
      key={item.id}
      entering={FadeInUp.duration(200)}
      exiting={FadeOutUp.duration(150)}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, alignItems: 'center', pointerEvents: 'box-none' }}
    >
      <Pressable
        onPress={() => useUi.setState({ toast: null })}
        className="max-w-[520px] flex-row items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3"
        style={{ boxShadow: '0 6px 20px rgba(0, 0, 0, 0.18)' }}
      >
        <IconView size={20} color={{ success: c.pitch, error: c.ball, info: c.sky }[item.tone]} />
        <T variant="label" className="shrink">{item.text}</T>
      </Pressable>
    </Animated.View>
  );
}
