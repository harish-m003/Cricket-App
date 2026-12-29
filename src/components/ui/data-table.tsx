import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { T } from './text';

export interface Column<R> { key: string; title: string; width: number; value: (row: R) => string | number; strong?: boolean }

/** First column stretches; the numbers keep their width and scroll sideways if the screen is too narrow. */
export function DataTable<R>({ rows, head, first, columns, rowKey, minFirst = 130, onRow }: {
  rows: R[]; head: string; first: (row: R) => ReactNode; columns: Column<R>[]; rowKey: (row: R) => string; minFirst?: number; onRow?: (row: R) => void;
}) {
  const [width, setWidth] = useState(0);
  const numbers = columns.reduce((n, c) => n + c.width, 0);
  const total = Math.max(width, minFirst + numbers);
  const cell = { fontVariant: ['tabular-nums' as const] };
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <ScrollView horizontal scrollEnabled={total > width} showsHorizontalScrollIndicator={total > width}>
          <View style={{ width: total }}>
            <View className="flex-row items-center border-b border-line py-2">
              <T variant="caption" tone="muted" className="flex-1">{head}</T>
              {columns.map((c) => <T key={c.key} variant="caption" tone="muted" maxFontSizeMultiplier={1.3} style={{ width: c.width, textAlign: 'right' }}>{c.title}</T>)}
            </View>
            {rows.map((r) => {
              const body = (
                <>
                  <View className="min-w-0 flex-1 pr-2">{first(r)}</View>
                  {columns.map((c) => (
                    <T key={c.key} variant={c.strong ? 'strong' : 'small'} maxFontSizeMultiplier={1.3} numberOfLines={1} style={[cell, { width: c.width, textAlign: 'right' }]} accessibilityLabel={`${c.title} ${c.value(r)}`}>{c.value(r)}</T>
                  ))}
                </>
              );
              const box = 'min-h-[44px] flex-row items-center border-b border-line/60 py-2';
              return onRow ? <Pressable key={rowKey(r)} accessibilityRole="button" onPress={() => onRow(r)} className={`${box} active:opacity-60`}>{body}</Pressable> : <View key={rowKey(r)} className={box}>{body}</View>;
            })}
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}
