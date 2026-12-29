import { type ComponentRef, useRef } from 'react';
import { ScrollView, View } from 'react-native';

import { T } from '@/components/ui/text';
import { ballLabel, ballSpeech, oversText, rate, shortName, strikeRate, teamName } from '@/domain/cricket-format';
import { ballRuns, type InningsState } from '@/domain/scoring';
import type { BallEvent, Innings, Match } from '@/domain/types';
import { useLayout } from '@/hooks/use-layout';

export function BallChip({ e, size = 34 }: { e: BallEvent; size?: number }) {
  const total = ballRuns(e);
  const box = e.wicket_type ? 'bg-wicket' : e.is_boundary ? 'bg-pitch' : e.delivery !== 'legal' ? 'bg-accent/30' : 'bg-raised';
  const label = ballLabel(e);
  return (
    <View accessible accessibilityLabel={ballSpeech(e)} className={`items-center justify-center rounded-full px-1.5 ${box}`} style={{ minWidth: size, height: size }}>
      <T variant="label" tone={e.wicket_type ? 'cream' : e.is_boundary ? 'onPitch' : e.delivery !== 'legal' ? 'gold' : total ? 'ink' : 'muted'} maxFontSizeMultiplier={1.1}>
        {label}
      </T>
    </View>
  );
}

/** Previous balls, grouped by over, scrolled to the latest. */
export function BallStrip({ state }: { state: InningsState }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const overs = state.overs.slice(-4);
  const toEnd = () => ref.current?.scrollToEnd({ animated: false });
  if (!overs.length) return <T variant="small" tone="muted">The balls show here as they are bowled.</T>;
  return (
    <ScrollView
      ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="items-center gap-1.5"
      // Both are needed: the content can be measured before the strip itself has a width.
      onLayout={toEnd} onContentSizeChange={toEnd}
    >
      {overs.map((o, i) => (
        <View key={o.number} className="flex-row items-center gap-1.5">
          {i > 0 ? <View className="mx-1 h-6 w-px bg-line" /> : null}
          {o.balls.map((b) => <BallChip key={b.id} e={b} />)}
          {o.legal === 6 ? <T variant="small" tone="muted">= {o.runs}</T> : null}
        </View>
      ))}
    </ScrollView>
  );
}

/** The figures a chasing side needs. Null in the first innings or once the chase is over. */
export function chase(innings: Innings, s: InningsState) {
  if (innings.target === null || s.complete) return null;
  const balls = innings.max_overs * 6 - s.legalBalls;
  const runs = innings.target - s.runs;
  return { runs, balls, rrr: rate(runs, balls) };
}

export function Scoreboard({ match, innings, state, compact }: { match: Match; innings: Innings; state: InningsState; compact?: boolean }) {
  const need = chase(innings, state);
  const facts: [string, string][] = [['Run rate', rate(state.runs, state.legalBalls)]];
  if (innings.target !== null) facts.push(['Target', String(innings.target)]);
  if (need) facts.push(['Req. rate', need.rrr]);
  facts.push(['Balls left', String(innings.max_overs * 6 - state.legalBalls)]);
  return (
    <View className={`rounded-2xl bg-field ${compact ? 'gap-1.5 px-4 py-3' : 'gap-3 p-5'}`}>
      <T variant="label" tone="creamMuted" numberOfLines={1}>
        {teamName(match, innings.batting_side)}{innings.is_super_over ? ', Super Over' : ''}
      </T>
      <View className="flex-row flex-wrap items-end justify-between gap-x-4">
        <View className="flex-row items-baseline gap-2" accessible accessibilityLiveRegion="polite" accessibilityLabel={`${state.runs} for ${state.wickets} after ${oversText(state.legalBalls)} overs`}>
          <T variant={compact ? 'display' : 'hero'} tone="cream">{state.runs}/{state.wickets}</T>
          <T variant="heading" tone="creamMuted">{oversText(state.legalBalls)}/{innings.max_overs} ov</T>
        </View>
        <View className="flex-row flex-wrap gap-x-4">
          {facts.map(([label, value]) => (
            <View key={label}>
              <T variant="caption" tone="creamMuted">{label}</T>
              <T variant="strong" tone="cream">{value}</T>
            </View>
          ))}
        </View>
      </View>
      {need ? <T variant="strong" tone="accent">Need {need.runs} from {need.balls} {need.balls === 1 ? 'ball' : 'balls'}</T> : null}
    </View>
  );
}

function Figures({ name, mark, main, sub }: { name: string; mark?: string; main: string; sub: string }) {
  const narrow = useLayout().width < 400;
  return (
    <View className="min-h-[30px] flex-row items-center gap-2">
      <View className={`h-2 w-2 rounded-full ${mark ? 'bg-pitch' : 'bg-transparent'}`} />
      <T variant={mark ? 'strong' : 'body'} className="min-w-0 flex-1" numberOfLines={1} accessibilityLabel={mark ? `${name}, ${mark}` : name}>{narrow ? shortName(name) : name}</T>
      <T variant={narrow ? 'strong' : 'heading'}>{main}</T>
      <T variant="small" tone="muted" className="min-w-[78px] text-right">{sub}</T>
    </View>
  );
}

/** Who is batting, who is bowling, and the current stand. */
export function AtTheCrease({ state, name }: { state: InningsState; name: (id: string | null) => string }) {
  const line = (id: string | null) => state.batters.find((b) => b.id === id);
  const s = line(state.strikerId), n = line(state.nonStrikerId);
  const b = state.bowlers.find((x) => x.id === state.bowlerId);
  const stand = state.partnerships.at(-1);
  return (
    <View>
      {s ? <Figures name={name(s.id)} mark="on strike" main={`${s.runs} (${s.balls})`} sub={`SR ${strikeRate(s.runs, s.balls)}`} /> : null}
      {n ? <Figures name={name(n.id)} main={`${n.runs} (${n.balls})`} sub={`SR ${strikeRate(n.runs, n.balls)}`} /> : null}
      {state.bowlerId ? (
        <View className="mt-1 border-t border-line pt-1">
          <Figures name={name(state.bowlerId)} main={b ? `${b.wickets}/${b.runs} (${oversText(b.balls)})` : '0/0'} sub={`Econ ${b ? rate(b.runs, b.balls) : '-'}`} />
        </View>
      ) : null}
      {stand?.unbroken && !state.needsBatter ? <T variant="small" tone="muted" className="mt-1">Partnership: {stand.runs} runs from {stand.balls} balls</T> : null}
    </View>
  );
}
