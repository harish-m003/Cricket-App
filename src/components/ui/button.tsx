import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Platform, Pressable, type PressableProps, View } from 'react-native';

import { CREAM, useTheme } from '@/lib/theme';
import { usePrefs } from '@/store/prefs';

import type { Icon } from './icons';
import { T, type TextTone } from './text';

export function tapFeedback(strong = false) {
  if (Platform.OS === 'web' || !usePrefs.getState().haptics) return;
  void Haptics.impactAsync(strong ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
}

const KIND = {
  primary: { box: 'bg-pitch active:opacity-85', tone: 'onPitch' },
  secondary: { box: 'bg-raised active:opacity-75', tone: 'ink' },
  outline: { box: 'border border-line bg-surface active:bg-raised', tone: 'ink' },
  danger: { box: 'border border-ball/40 bg-ball/10 active:bg-ball/20', tone: 'ball' },
  /** For dark green panels, in either theme. */
  gold: { box: 'bg-accent active:opacity-85', tone: 'field' },
  light: { box: 'bg-cream/15 active:bg-cream/25', tone: 'cream' },
} as const satisfies Record<string, { box: string; tone: TextTone }>;

interface ButtonProps extends Omit<PressableProps, 'children'> {
  label: string;
  kind?: keyof typeof KIND;
  icon?: Icon;
  loading?: boolean;
  compact?: boolean;
  className?: string;
}

export function Button({ label, kind = 'primary', icon: IconView, loading, compact, disabled, className = '', ...props }: ButtonProps) {
  const { c } = useTheme();
  const k = KIND[kind];
  const color = { onPitch: c.onPitch, ink: c.ink, ball: c.ball, cream: CREAM, field: '#093324' }[k.tone];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={!!off} aria-busy={!!loading}
      disabled={off}
      {...props}
      className={`flex-row items-center justify-center gap-2 rounded-xl ${compact ? 'min-h-[44px] px-4 py-2' : 'min-h-[52px] px-5 py-3'} ${k.box} ${off ? 'opacity-50' : ''} ${className}`}
    >
      {loading ? <ActivityIndicator size="small" color={color} /> : IconView ? <IconView size={compact ? 18 : 20} color={color} /> : null}
      <T variant={compact ? 'label' : 'strong'} tone={k.tone} className="shrink text-center" numberOfLines={2}>
        {label}
      </T>
    </Pressable>
  );
}

interface IconButtonProps extends Omit<PressableProps, 'children'> {
  icon: Icon;
  /** Read out by screen readers. */
  label: string;
  color?: string;
  badge?: number;
  className?: string;
}

export function IconButton({ icon: IconView, label, color, badge, disabled, className = '', ...props }: IconButtonProps) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      aria-disabled={!!disabled}
      disabled={disabled}
      {...props}
      className={`h-12 w-12 items-center justify-center rounded-full active:bg-raised ${disabled ? 'opacity-40' : ''} ${className}`}
    >
      <IconView size={22} color={color ?? c.ink} />
      {badge ? (
        <View className="absolute right-1.5 top-1.5 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-wicket px-1">
          <T variant="caption" tone="cream" maxFontSizeMultiplier={1} style={{ fontSize: 10, lineHeight: 14 }}>
            {badge > 99 ? '99+' : badge}
          </T>
        </View>
      ) : null}
    </Pressable>
  );
}
