import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { toAppError } from '@/lib/errors';
import { useTheme } from '@/lib/theme';

import { Button } from './button';
import { CircleAlert, CloudOff, type Icon } from './icons';
import { T } from './text';

export function Skeleton({ height = 20, className = '' }: { height?: number; className?: string }) {
  const { c } = useTheme();
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.set(withRepeat(withTiming(0.45, { duration: 800 }), -1, true));
  }, [pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return <Animated.View className={`rounded-xl ${className}`} style={[{ height, backgroundColor: c.raised }, style]} />;
}

export function SkeletonList({ rows = 4, height = 88 }: { rows?: number; height?: number }) {
  return (
    <View className="gap-3" accessibilityLabel="Loading" accessible>
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} height={height} />)}
    </View>
  );
}

export function Empty({ icon: IconView, title, text, action }: {
  icon?: Icon; title: string; text?: string; action?: { label: string; onPress: () => void };
}) {
  const { c } = useTheme();
  return (
    <View className="items-center gap-2 px-6 py-10">
      {IconView ? <IconView size={32} color={c.muted} /> : null}
      <T variant="heading" className="text-center">{title}</T>
      {text ? <T variant="small" tone="muted" className="max-w-[340px] text-center">{text}</T> : null}
      {action ? <Button compact label={action.label} onPress={action.onPress} className="mt-2" /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = toAppError(error);
  return (
    <Empty
      icon={e.kind === 'network' ? CloudOff : CircleAlert}
      title={e.kind === 'network' ? 'No connection' : 'This could not be loaded'}
      text={e.message}
      action={onRetry ? { label: 'Try again', onPress: onRetry } : undefined}
    />
  );
}

/** Loading, error and data states for a single query. Cached data keeps showing if a refresh fails. */
export function QueryView<D>({ query, skeleton, children }: { query: UseQueryResult<D>; skeleton?: ReactNode; children: (data: D) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.fetchStatus === 'paused') return <ErrorState error={new Error('network')} onRetry={() => void query.refetch()} />;
  return <>{skeleton ?? <SkeletonList />}</>;
}
