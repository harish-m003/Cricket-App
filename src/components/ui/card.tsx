import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { ChevronRight, type Icon } from './icons';
import { T, type TextTone } from './text';

const shadow = { boxShadow: '0 1px 3px rgba(9, 51, 36, 0.08)' };

export function Card({ children, onPress, className = '', label }: { children: ReactNode; onPress?: () => void; className?: string; label?: string }) {
  const box = `rounded-2xl border border-line bg-surface p-4 ${className}`;
  if (!onPress) return <View className={box} style={shadow}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className={`${box} active:bg-raised`} style={shadow}>
      {children}
    </Pressable>
  );
}

export function Section({ title, action, children, className = '' }: { title: string; action?: { label: string; onPress: () => void }; children: ReactNode; className?: string }) {
  return (
    <View className={`gap-3 ${className}`}>
      <View className="min-h-[32px] flex-row items-center justify-between gap-3">
        <T variant="heading" className="shrink">{title}</T>
        {action ? (
          <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={8} className="-my-1.5 min-h-[44px] min-w-[44px] items-end justify-center active:opacity-60">
            <T variant="label" tone="pitch">{action.label}</T>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** Number tiles that reflow to fit: two across on small phones, more on wide screens. */
export function StatGrid({ items }: { items: { label: string; value: string | number | null | undefined; hint?: string }[] }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {items.map((s) => (
        <View
          key={s.label}
          accessible
          accessibilityLabel={`${s.label}: ${s.value ?? 'none yet'}${s.hint ? `, ${s.hint}` : ''}`}
          className="min-w-[96px] flex-1 basis-[28%] rounded-xl border border-line bg-surface px-3 py-3"
        >
          <T variant="title" numberOfLines={1} adjustsFontSizeToFit>{s.value ?? '–'}</T>
          <T variant="caption" tone="muted">{s.label}</T>
          {s.hint ? <T variant="caption" tone="muted">{s.hint}</T> : null}
        </View>
      ))}
    </View>
  );
}

const BADGE = {
  neutral: ['bg-raised', 'muted'], live: ['bg-ball/15', 'ball'], good: ['bg-pitch/15', 'pitch'], gold: ['bg-accent/30', 'gold'], info: ['bg-sky/15', 'sky'],
} as const satisfies Record<string, readonly [string, TextTone]>;
export type BadgeTone = keyof typeof BADGE;

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const [bg, text] = BADGE[tone];
  return (
    <View className={`self-start rounded-md px-2 py-0.5 ${bg}`}>
      <T variant="caption" tone={text} numberOfLines={1}>{label}</T>
    </View>
  );
}

export function Row({ title, subtitle, left, right, action, icon: IconView, onPress, danger, first }: {
  title: string; subtitle?: string | null; left?: ReactNode; right?: ReactNode;
  /** A separate button at the end of the row. Kept outside the row's own press area. */
  action?: ReactNode; icon?: Icon; onPress?: () => void; danger?: boolean; first?: boolean;
}) {
  const { c } = useTheme();
  const body = (
    <>
      {left ?? (IconView ? <IconView size={20} color={danger ? c.ball : c.muted} /> : null)}
      <View className="min-w-0 flex-1">
        <T variant="strong" tone={danger ? 'ball' : 'ink'} numberOfLines={2}>{title}</T>
        {subtitle ? <T variant="small" tone="muted" numberOfLines={3}>{subtitle}</T> : null}
      </View>
      {right ?? (onPress && !danger && !action ? <ChevronRight size={18} color={c.muted} /> : null)}
    </>
  );
  const edge = first ? '' : 'border-t border-line';
  if (action) {
    return (
      <View className={`flex-row items-center ${edge}`}>
        {onPress ? (
          <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[56px] min-w-0 flex-1 flex-row items-center gap-3 py-2.5 active:opacity-60">{body}</Pressable>
        ) : <View className="min-h-[56px] min-w-0 flex-1 flex-row items-center gap-3 py-2.5">{body}</View>}
        {action}
      </View>
    );
  }
  const box = `min-h-[56px] flex-row items-center gap-3 py-2.5 ${edge}`;
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} className={`${box} active:opacity-60`}>{body}</Pressable>
  ) : (
    <View className={box}>{body}</View>
  );
}
