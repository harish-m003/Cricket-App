import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { T } from '@/components/ui/text';
import type { InningsState } from '@/domain/scoring';
import { useTheme } from '@/lib/theme';

interface Series { name: string; color: string; points: { over: number; runs: number; wicket: boolean }[] }

const HEIGHT = 190;
const PAD = { left: 34, right: 12, top: 10, bottom: 22 };

/** Cumulative runs after each over ("worm"), with a dot where wickets fell. */
export function WormChart({ innings, maxOvers }: { innings: { name: string; state: InningsState }[]; maxOvers: number }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState<number | null>(null);
  const series: Series[] = innings.map(({ name, state }, i) => {
    let total = 0;
    const points = [{ over: 0, runs: 0, wicket: false }];
    // An unfinished over is plotted where it stopped, not at the end of the over.
    for (const o of state.overs) points.push({ over: o.number + o.legal / 6, runs: (total += o.runs), wicket: o.wickets > 0 });
    return { name, color: i === 0 ? c.seriesA : c.seriesB, points };
  });
  const top = Math.max(10, ...series.map((s) => s.points[s.points.length - 1].runs));
  const step = [5, 10, 20, 25, 50, 100, 150, 200].find((s) => s * 3 >= top) ?? 200;
  const max = step * 3;
  const plotW = Math.max(width - PAD.left - PAD.right, 1);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (o: number) => PAD.left + (o / maxOvers) * plotW;
  const y = (r: number) => PAD.top + plotH - (r / max) * plotH;
  const pick = (px: number) => setOver(Math.max(0, Math.min(maxOvers, Math.round(((px - PAD.left) / plotW) * maxOvers))));
  const xTicks = [0, Math.round(maxOvers / 2), maxOvers].filter((v, i, a) => a.indexOf(v) === i);
  const read = (s: Series) => (over !== null && s.points[over] ? s.points[over].runs : null);
  return (
    <View className="gap-3">
      <View>
        <T variant="strong">Runs by over</T>
        <T variant="small" tone="muted">{over === null ? 'Touch the chart to compare an over' : `After ${over} ${over === 1 ? 'over' : 'overs'}`}</T>
      </View>
      <View className="flex-row flex-wrap gap-x-5 gap-y-1">
        {series.map((s) => (
          <View key={s.name} className="max-w-full flex-row items-center gap-2">
            <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: s.color }} />
            <T variant="small" className="shrink" numberOfLines={1}>{s.name}{over !== null ? `: ${read(s) ?? 'not reached'}` : ''}</T>
          </View>
        ))}
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={series.map((s) => `${s.name}: ${s.points[s.points.length - 1].runs} runs`).join('. ')}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: HEIGHT }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      >
        {width > 0 ? (
          <>
            <Svg width={width} height={HEIGHT} style={{ pointerEvents: 'none' }}>
              {[0, 1, 2, 3].map((i) => <Line key={i} x1={PAD.left} x2={width - PAD.right} y1={y(i * step)} y2={y(i * step)} stroke={c.line} strokeWidth={1} />)}
              {over !== null ? <Line x1={x(over)} x2={x(over)} y1={PAD.top} y2={PAD.top + plotH} stroke={c.muted} strokeWidth={1} /> : null}
              {series.map((s) => (
                <Path key={s.name} d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.over)},${y(p.runs)}`).join(' ')} stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
              ))}
              {series.flatMap((s) => s.points.map((p, i) => (p.wicket || i === over ? (
                <Circle key={`${s.name}${i}`} cx={x(p.over)} cy={y(p.runs)} r={i === over ? 6 : 4} fill={s.color} stroke={c.surface} strokeWidth={2} />
              ) : null)))}
            </Svg>
            {[0, 1, 2, 3].map((i) => (
              <T key={i} variant="caption" tone="muted" maxFontSizeMultiplier={1.1} style={{ position: 'absolute', left: 0, top: y(i * step) - 8, pointerEvents: 'none' }}>{i * step}</T>
            ))}
            {xTicks.map((t) => (
              <T key={t} variant="caption" tone="muted" maxFontSizeMultiplier={1.1} style={{ position: 'absolute', top: HEIGHT - 18, width: 40, left: Math.min(x(t) - 20, width - 40), textAlign: 'center', pointerEvents: 'none' }}>{t}</T>
            ))}
          </>
        ) : null}
      </View>
      <T variant="caption" tone="muted">Dots mark overs in which a wicket fell.</T>
    </View>
  );
}
