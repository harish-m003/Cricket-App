import { useState } from 'react';
import { type LayoutChangeEvent, Pressable, View } from 'react-native';

import { T } from '@/components/ui/text';
import { useTheme } from '@/lib/theme';

export interface Bar { key: string; label: string; value: number; detail: string; marker?: number }

const niceMax = (n: number, whole = 4) => {
  if (n <= whole) return whole;
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => s * 4 >= n) ?? Math.ceil(n / 400) * 100;
  return step * 4;
};

/** Single-series columns. Tap a column to read its exact value and context. */
export function BarChart({ title, bars, color, height = 150, summary }: { title: string; bars: Bar[]; color?: string; height?: number; summary?: string }) {
  const { c } = useTheme();
  const [selected, setSelected] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const max = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const active = bars.find((b) => b.key === selected);
  const slot = bars.length ? (width - 34) / bars.length : 0;
  // Thin out axis labels when there is no room for all of them.
  const every = slot > 0 ? Math.max(1, Math.ceil(30 / slot)) : 1;
  return (
    <View className="gap-3">
      <View>
        <T variant="strong">{title}</T>
        <T variant="small" tone="muted" accessibilityLiveRegion="polite">{active?.detail ?? summary ?? 'Tap a bar for details'}</T>
      </View>
      <View className="flex-row" onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <View className="w-[34px] justify-between" style={{ height, marginVertical: -8 }}>
          {[max, max / 2, 0].map((t) => (
            <T key={t} variant="caption" tone="muted" maxFontSizeMultiplier={1.2} style={{ fontVariant: ['tabular-nums'] }}>{t}</T>
          ))}
        </View>
        <View className="flex-1">
          <View style={{ height }}>
            {[0, 0.5, 1].map((p) => (
              <View key={p} style={{ position: 'absolute', left: 0, right: 0, top: p * (height - 1), height: 1, backgroundColor: c.line }} />
            ))}
            <View className="absolute inset-0 flex-row">
              {bars.map((b) => (
                <Pressable
                  key={b.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${b.label}: ${b.detail}`}
                  onPress={() => setSelected(selected === b.key ? null : b.key)}
                  onHoverIn={() => setSelected(b.key)}
                  className="flex-1 items-center justify-end px-px"
                >
                  {b.marker ? (
                    <View className="mb-0.5 gap-0.5">
                      {Array.from({ length: Math.min(b.marker, 4) }, (_, i) => (
                        <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.ball }} />
                      ))}
                    </View>
                  ) : null}
                  <View
                    style={{
                      width: '78%', maxWidth: 24, height: Math.max((b.value / max) * height, b.value > 0 ? 3 : 1),
                      borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: b.value > 0 ? (color ?? c.seriesA) : c.line,
                      opacity: active && active.key !== b.key ? 0.45 : 1,
                    }}
                  />
                </Pressable>
              ))}
            </View>
          </View>
          <View className="mt-1 flex-row">
            {bars.map((b, i) => (
              <View key={b.key} className="flex-1 items-center" style={{ overflow: 'visible' }}>
                {i % every === 0 ? (
                  <T variant="caption" tone="muted" numberOfLines={1} maxFontSizeMultiplier={1} style={{ width: slot * every || undefined, textAlign: 'center' }}>{b.label}</T>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}
