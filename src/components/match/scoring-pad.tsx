import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Button, tapFeedback } from '@/components/ui/button';
import { Choice } from '@/components/ui/fields';
import { Undo } from '@/components/ui/icons';
import { T } from '@/components/ui/text';
import { nameLookup, WICKET_LABEL } from '@/domain/cricket-format';
import { allowedWickets, type BallInput, type InningsState } from '@/domain/scoring';
import type { Delivery, Innings, MatchBundle, WicketType } from '@/domain/types';
import { useTheme } from '@/lib/theme';

const KEY = {
  run: ['bg-surface border border-line active:bg-raised', 'ink'], boundary: ['bg-pitch active:opacity-80', 'onPitch'],
  extra: ['bg-accent/30 active:opacity-70', 'gold'], wicket: ['bg-wicket active:opacity-80', 'cream'], quiet: ['bg-raised active:opacity-70', 'ink'],
} as const;

function Key({ label, sub, kind, onPress, height, disabled, a11y, icon }: { label: string; sub?: string; kind: keyof typeof KEY; onPress: () => void; height: number; disabled?: boolean; a11y: string; icon?: 'undo' }) {
  const { c } = useTheme();
  const [box, tone] = KEY[kind];
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={a11y} aria-disabled={disabled} disabled={disabled} onPress={onPress}
      className={`min-w-[44px] flex-1 items-center justify-center rounded-xl px-1 ${box} ${disabled ? 'opacity-40' : ''}`} style={{ minHeight: height }}
    >
      {icon ? <Undo size={20} color={c.ink} /> : <T variant={label.length > 2 ? 'label' : 'title'} tone={tone} maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit>{label}</T>}
      {sub ? <T variant="caption" tone={tone} maxFontSizeMultiplier={1.1} numberOfLines={1}>{sub}</T> : null}
    </Pressable>
  );
}

/** Two taps within a quarter of a second are one ball, not two. */
function isRepeatTap(last: { current: number }) {
  const now = Date.now();
  if (now - last.current < 250) return true;
  last.current = now;
  return false;
}

type Mode = 'pad' | 'wide' | 'noball' | 'bye' | 'legbye' | 'wicket';

interface PadProps {
  bundle: MatchBundle; innings: Innings; state: InningsState; keyHeight: number;
  onBall: (b: BallInput) => void; onUndo: () => void; onRetire: (type: 'retired_hurt' | 'retired_out', id: string) => void;
}

export function ScoringPad({ bundle, innings, state, keyHeight, onBall, onUndo, onRetire }: PadProps) {
  const [mode, setMode] = useState<Mode>('pad');
  const [offBat, setOffBat] = useState<'bat' | 'bye' | 'legbye'>('bat');
  const last = useRef(0);
  const send = (b: BallInput) => {
    if (isRepeatTap(last)) return;
    tapFeedback(!!b.wicket);
    setMode('pad');
    setOffBat('bat');
    onBall(b);
  };
  const run = (n: number) => (
    <Key key={n} height={keyHeight} kind={n === 4 || n === 6 ? 'boundary' : 'run'} label={n === 0 ? '0' : String(n)} sub={n === 0 ? 'dot' : n === 4 ? 'four' : n === 6 ? 'six' : undefined} a11y={n === 0 ? 'Dot ball' : `${n} ${n === 1 ? 'run' : 'runs'}`} onPress={() => send({ delivery: 'legal', runsBat: n })} />
  );

  if (mode === 'wicket') {
    return <WicketPanel bundle={bundle} innings={innings} state={state} onCancel={() => setMode('pad')} onConfirm={send} onRetire={(t, id) => { setMode('pad'); onRetire(t, id); }} />;
  }
  if (mode !== 'pad') {
    const options = mode === 'bye' || mode === 'legbye' ? [1, 2, 3, 4, 5] : mode === 'noball' && offBat === 'bat' ? [0, 1, 2, 3, 4, 5, 6] : mode === 'noball' ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4];
    const title = { wide: 'Wide: extra runs taken', noball: 'No ball: runs scored', bye: 'Byes', legbye: 'Leg byes' }[mode];
    const pick = (n: number) => {
      if (mode === 'wide') send({ delivery: 'wide', runsExtra: n });
      else if (mode === 'noball') send(offBat === 'bat' ? { delivery: 'noball', runsBat: n } : { delivery: 'noball', extraKind: offBat, runsExtra: n });
      else send({ delivery: 'legal', extraKind: mode, runsExtra: n });
    };
    return (
      <View className="gap-3">
        <T variant="heading">{title}</T>
        {mode === 'noball' ? <Choice options={[{ value: 'bat', label: 'Off the bat' }, { value: 'bye', label: 'Byes' }, { value: 'legbye', label: 'Leg byes' }]} value={offBat} onChange={setOffBat} /> : null}
        <View className="flex-row flex-wrap gap-2">
          {options.map((n) => <Key key={n} height={keyHeight} kind="extra" label={n === 0 ? '+0' : `+${n}`} a11y={`${title}, ${n}`} onPress={() => pick(n)} />)}
        </View>
        <Button compact kind="secondary" label="Back" onPress={() => setMode('pad')} />
      </View>
    );
  }
  return (
    <View className="gap-2">
      {state.freeHit ? <View className="items-center rounded-lg bg-accent py-1.5"><T variant="label" tone="field">Free hit: only a run out counts</T></View> : null}
      <View className="flex-row gap-2">{[0, 1, 2, 3].map(run)}</View>
      <View className="flex-row gap-2">
        {[4, 5, 6].map(run)}
        <Key height={keyHeight} kind="quiet" label="" sub="Undo" icon="undo" a11y="Undo last ball" disabled={!innings.events.length} onPress={() => { tapFeedback(); onUndo(); }} />
      </View>
      <View className="flex-row gap-2">
        <Key height={Math.max(44, keyHeight - 6)} kind="extra" label="Wide" a11y="Wide" onPress={() => setMode('wide')} />
        <Key height={Math.max(44, keyHeight - 6)} kind="extra" label="No ball" a11y="No ball" onPress={() => setMode('noball')} />
        <Key height={Math.max(44, keyHeight - 6)} kind="extra" label="Bye" a11y="Bye" onPress={() => setMode('bye')} />
        <Key height={Math.max(44, keyHeight - 6)} kind="extra" label="Leg bye" a11y="Leg bye" onPress={() => setMode('legbye')} />
      </View>
      <View className="flex-row"><Key height={Math.max(44, keyHeight - 4)} kind="wicket" label="Wicket" a11y="Wicket" onPress={() => setMode('wicket')} /></View>
    </View>
  );
}

function WicketPanel({ bundle, innings, state, onCancel, onConfirm, onRetire }: {
  bundle: MatchBundle; innings: Innings; state: InningsState; onCancel: () => void; onConfirm: (b: BallInput) => void; onRetire: PadProps['onRetire'];
}) {
  const name = nameLookup(bundle.players);
  const [type, setType] = useState<WicketType | null>(null);
  const [delivery, setDelivery] = useState<Delivery>('legal');
  const [who, setWho] = useState<string>(state.strikerId!);
  const [runs, setRuns] = useState(0);
  const fielders = bundle.players.filter((p) => p.side !== innings.batting_side);
  const keeper = fielders.find((p) => p.is_keeper && p.is_playing);
  const [fielder, setFielder] = useState<string | null>(null);

  const retiring = type === 'retired_hurt' || type === 'retired_out';
  const allowed = allowedWickets(delivery, state.freeHit);
  const types: WicketType[] = ['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket', 'retired_hurt', 'retired_out'];
  const needsFielder = type === 'caught' || type === 'run_out' || type === 'stumped';
  const eitherBatter = type === 'run_out' || retiring;
  const choose = (t: WicketType) => {
    setType(t);
    setFielder(t === 'stumped' ? (keeper?.id ?? null) : null);
    if (t !== 'run_out') setRuns(0);
    if (t !== 'run_out' && t !== 'retired_hurt' && t !== 'retired_out') setWho(state.strikerId!);
  };
  const changeDelivery = (d: Delivery) => {
    setDelivery(d);
    if (type && !retiring && !allowedWickets(d, state.freeHit).includes(type)) setType(null);
  };
  const ready = type !== null && (type !== 'caught' || fielder !== null);
  const confirm = () => {
    if (!type) return;
    if (type === 'retired_hurt' || type === 'retired_out') return onRetire(type, who);
    onConfirm({
      delivery, runsBat: delivery === 'wide' ? 0 : runs, runsExtra: delivery === 'wide' ? runs : 0, boundary: false,
      wicket: { type, dismissedId: who, fielderId: needsFielder ? fielder : null },
    });
  };
  return (
    <View className="shrink gap-3">
      <ScrollView className="shrink" contentContainerClassName="gap-4 pb-2" keyboardShouldPersistTaps="handled">
        <Choice label="How were they out?" options={types.map((value) => ({ value, label: WICKET_LABEL[value], disabled: !value.startsWith('retired') && !allowed.includes(value) }))} value={type} onChange={choose} hint={state.freeHit ? 'On a free hit a batter can only be run out.' : undefined} />
        {type && !retiring ? <Choice label="Delivery" options={[{ value: 'legal', label: 'Fair ball' }, { value: 'wide', label: 'Wide' }, { value: 'noball', label: 'No ball' }]} value={delivery} onChange={changeDelivery} /> : <Choice label="Delivery" options={[{ value: 'legal', label: 'Fair ball' }, { value: 'wide', label: 'Wide' }, { value: 'noball', label: 'No ball' }]} value={retiring ? null : delivery} onChange={(d) => { if (retiring) setType(null); changeDelivery(d); }} />}
        {eitherBatter ? <Choice label={retiring ? 'Who is leaving?' : 'Who is out?'} options={[state.strikerId!, state.nonStrikerId!].map((id) => ({ value: id, label: name(id) }))} value={who} onChange={setWho} /> : null}
        {type === 'run_out' ? <Choice label="Runs completed before the wicket" options={[0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }))} value={runs} onChange={setRuns} /> : null}
        {needsFielder ? (
          <Choice
            label={type === 'caught' ? 'Caught by' : type === 'stumped' ? 'Stumped by' : 'Run out by (optional)'}
            options={fielders.map((p) => ({ value: p.id, label: p.is_playing ? p.name : `${p.name} (sub)` }))} value={fielder} onChange={(id) => setFielder(id === fielder && type === 'run_out' ? null : id)}
          />
        ) : null}
      </ScrollView>
      <View className="flex-row gap-2">
        <Button compact kind="secondary" label="Back" onPress={onCancel} className="flex-1" />
        <Button compact kind="danger" label={retiring ? 'Record retirement' : 'Record wicket'} disabled={!ready} onPress={confirm} className="flex-[2]" />
      </View>
    </View>
  );
}
