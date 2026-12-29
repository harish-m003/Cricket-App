import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AtTheCrease, BallStrip, Scoreboard } from '@/components/match/scoreboard';
import { ScoringPad } from '@/components/match/scoring-pad';
import { NewBatterPanel, NewBowlerPanel, OpenersPanel, TossPanel } from '@/components/match/select-panels';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Card, Row } from '@/components/ui/card';
import { ArrowLeftRight, CircleAlert, CircleCheck, CloudOff, CloudUpload, Flag, More, Pause, Repeat, X } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Empty, ErrorState, SkeletonList } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { nameLookup, oversText, teamName } from '@/domain/cricket-format';
import { type BallInput, ballFields, computeResult, makeEvent, nextStep, other, rankPerformers, reduceInnings, undoIds } from '@/domain/scoring';
import type { BallEvent, EndReason, MatchBundle, Side } from '@/domain/types';
import { useLayout } from '@/hooks/use-layout';
import { errorText } from '@/lib/errors';
import { newId } from '@/lib/id';
import { useTheme } from '@/lib/theme';
import { useScoring } from '@/store/scoring';
import { confirm, toast } from '@/store/ui';

const END_TEXT: Record<EndReason, string> = {
  all_out: 'All out', overs: 'Overs completed', target: 'Target reached', declared: 'Innings closed early', abandoned: 'Abandoned',
};

function SyncStatus() {
  const sync = useScoring((s) => s.sync);
  const pending = useScoring((s) => s.pending);
  const { c } = useTheme();
  const { width } = useLayout();
  const view = {
    synced: [CircleCheck, c.pitch, 'Saved'], syncing: [CloudUpload, c.muted, 'Saving'],
    offline: [CloudOff, c.gold, `Offline, ${pending} to send`], conflict: [CircleAlert, c.ball, 'Not saved'],
  } as const;
  const [IconView, color, label] = view[sync];
  return (
    <View accessible accessibilityLabel={`${label}. Scores are kept on this device.`} accessibilityLiveRegion="polite" className="flex-row items-center gap-1.5 px-1">
      <IconView size={16} color={color} />
      {sync === 'synced' && width < 400 ? null : <T variant="caption" tone="muted">{label}</T>}
    </View>
  );
}

function ConflictCard({ why }: { why: string }) {
  const pending = useScoring((s) => s.pending);
  const [busy, setBusy] = useState(false);
  const useServer = async () => {
    if (!(await confirm({ title: 'Use the server version?', message: `${pending} unsent ${pending === 1 ? 'action' : 'actions'} on this device will be discarded. This cannot be undone.`, confirm: 'Use server version', danger: true }))) return;
    setBusy(true);
    try {
      await useScoring.getState().useServerVersion();
      toast('Loaded the latest score');
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="gap-3 border-ball">
      <T variant="heading">This score has not been accepted</T>
      <T tone="muted">{why}. Your scoring is still on this device. If someone else is scoring this match, load their version and carry on from there.</T>
      <View className="flex-row flex-wrap gap-2">
        <Button compact kind="secondary" label="Try again" onPress={() => useScoring.getState().retry()} className="min-w-[120px] flex-1" />
        <Button compact kind="danger" label="Use server version" loading={busy} onPress={useServer} className="min-w-[120px] flex-1" />
      </View>
    </Card>
  );
}

function ResultPanel({ bundle }: { bundle: MatchBundle }) {
  const ranked = rankPerformers(bundle);
  const [pom, setPom] = useState(ranked[0]?.player.id ?? null);
  const result = computeResult(bundle)!;
  return (
    <Card className="gap-4">
      <T variant="title">{result.text}</T>
      <View>
        <T variant="strong">Player of the Match</T>
        <T variant="small" tone="muted">The best all-round contribution is picked for you. Tap to change it.</T>
        {ranked.slice(0, 6).map(({ player }, i) => (
          <Row key={player.id} first={i === 0} left={<Avatar name={player.name} uri={player.photo_url} size={38} />} title={player.name} subtitle={teamName(bundle.match, player.side)} right={player.id === pom ? <T variant="label" tone="pitch">Selected</T> : <View />} onPress={() => setPom(player.id)} />
        ))}
      </View>
      <Button label="Confirm result" onPress={() => useScoring.getState().dispatch({ type: 'complete', data: { player_of_match: pom } })} />
      <T variant="small" tone="muted">Career, team and tournament statistics update once this is confirmed. Scoring cannot be changed after that.</T>
    </Card>
  );
}

export default function ScoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { bundle, error, conflict, open, dispatch } = useScoring();
  const [toss, setToss] = useState<{ winner: Side; decision: 'bat' | 'bowl' } | null>(null);
  const [menu, setMenu] = useState(false);
  const [changingBowler, setChangingBowler] = useState(false);
  const [superOver, setSuperOver] = useState(false);
  const layout = useLayout();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    void open(id);
  }, [id, open]);
  const loaded = bundle?.match.id === id ? bundle : null;
  const finished = loaded?.match.status === 'completed' || loaded?.match.status === 'cancelled';
  useEffect(() => {
    if (finished) router.dismissTo({ pathname: '/match/[id]', params: { id } });
  }, [finished, id]);

  if (!loaded) return <Screen title="Scoring">{error ? <ErrorState error={new Error(error)} onRetry={() => void open(id)} /> : <SkeletonList />}</Screen>;
  if (finished) return <Screen title="Scoring"><SkeletonList rows={2} /></Screen>;
  const { match } = loaded;
  const title = `${match.team_a_name} v ${match.team_b_name}`;
  if (!loaded.can_score) return <Screen title={title}><Empty icon={CircleAlert} title="View only" text="Only the match creator and the scorers they choose can score this match." /></Screen>;

  const innings = loaded.innings.at(-1);
  const state = innings ? reduceInnings(innings, loaded.players, match.players_per_side) : null;
  const step = nextStep(loaded);
  const name = nameLookup(loaded.players);
  const event = (fields: Partial<BallEvent> & Pick<BallEvent, 'kind'>) => innings && dispatch({ type: 'event', data: makeEvent(innings, newId(), fields) });
  const ball = (input: BallInput) => state && event(ballFields(state, input));
  const undo = () => innings?.events.length && dispatch({ type: 'undo', data: { innings_id: innings.id, event_ids: undoIds(innings.events) } });
  const startInnings = (side: Side, striker: string, nonStriker: string, bowler: string) =>
    dispatch({ type: 'start_innings', data: { id: newId(), number: loaded.innings.length + 1, batting_side: side, opening_striker: striker, opening_non_striker: nonStriker, opening_bowler: bowler } });

  const askEndInnings = async () => {
    setMenu(false);
    if (!innings || !state) return;
    if (await confirm({ title: 'End this innings now?', message: 'Use this if the batting side declares, or has no fit batters left.', confirm: 'End innings', danger: true })) {
      dispatch({ type: 'end_innings', data: { innings_id: innings.id, reason: state.needsBatter ? 'all_out' : 'declared' } });
    }
  };
  const askAbandon = async () => {
    setMenu(false);
    if (await confirm({ title: 'Abandon this match?', message: 'It is recorded as no result. Runs and wickets so far still count for each player.', confirm: 'Abandon match', cancel: 'Keep playing', danger: true })) {
      dispatch({ type: 'complete', data: { player_of_match: null, abandoned: true } });
    }
  };
  const askCancel = async () => {
    setMenu(false);
    if (await confirm({ title: 'Cancel this match?', message: 'Nothing from this match will count towards statistics.', confirm: 'Cancel match', cancel: 'Keep playing', danger: true })) dispatch({ type: 'cancel', data: {} });
  };

  const short = (['a', 'b'] as const).find((s) => loaded.players.filter((p) => p.side === s && p.is_playing).length !== match.players_per_side);
  const padInline = layout.landscapePhone || layout.tablet;
  const keyHeight = layout.landscapePhone ? 46 : layout.height < 600 ? 44 : layout.height < 680 ? 50 : layout.tablet ? 72 : 58;

  let main: ReactNode = null;
  let pad: ReactNode = null;
  if (match.status === 'paused') {
    main = (
      <Card className="gap-3">
        <T variant="title">Match paused</T>
        <T tone="muted">The score is saved. Resume when play restarts, on this device or any other scorer{"'"}s.</T>
        <Button label="Resume match" onPress={() => dispatch({ type: 'resume', data: {} })} />
      </Card>
    );
  } else if (step.kind === 'toss') {
    if (short) {
      const n = loaded.players.filter((p) => p.side === short && p.is_playing).length;
      main = <Empty icon={CircleAlert} title={`${teamName(match, short)} has ${n} of ${match.players_per_side} players`} text={`Both sides need exactly ${match.players_per_side} playing before the match can start.`} action={{ label: 'Edit sides', onPress: () => router.dismissTo({ pathname: '/match/[id]', params: { id } }) }} />;
    } else if (!toss) main = <TossPanel bundle={loaded} onDone={(winner, decision) => setToss({ winner, decision })} />;
    else {
      const side = toss.decision === 'bat' ? toss.winner : other(toss.winner);
      main = (
        <>
          <OpenersPanel
            bundle={loaded} battingSide={side} isSuper={false} target={null} startLabel="Start Match"
            onStart={(s, n, b) => { dispatch({ type: 'start', data: { toss_winner: toss.winner, toss_decision: toss.decision } }); startInnings(side, s, n, b); }}
          />
          <Button kind="secondary" compact label="Change the toss" onPress={() => setToss(null)} />
        </>
      );
    }
  } else if (step.kind === 'innings' || (step.kind === 'tie' && superOver)) {
    const side = step.kind === 'innings' ? step.battingSide : innings!.batting_side;
    const number = loaded.innings.length + 1;
    main = (
      <OpenersPanel
        key={number} bundle={loaded} battingSide={side} isSuper={number > 2} target={number % 2 === 0 && state ? state.runs + 1 : null}
        startLabel={number > 2 ? 'Start Super Over' : number === 1 ? 'Start innings' : 'Start second innings'}
        onStart={(s, n, b) => { setSuperOver(false); startInnings(side, s, n, b); }}
      />
    );
  } else if (step.kind === 'tie') {
    main = (
      <Card className="gap-3">
        <T variant="title">Scores are level</T>
        <T tone="muted">{loaded.is_knockout ? 'This is a knockout match, so it needs a winner.' : 'Play a Super Over to decide it, or leave it as a tie.'} The side that batted second bats first.</T>
        <Button label="Play a Super Over" onPress={() => setSuperOver(true)} />
        {loaded.is_knockout ? null : <Button kind="secondary" label="Finish as a tie" onPress={() => dispatch({ type: 'complete', data: { player_of_match: rankPerformers(loaded)[0]?.player.id ?? null } })} />}
      </Card>
    );
  } else if (step.kind === 'result') {
    main = <ResultPanel bundle={loaded} />;
  } else if (innings && state) {
    main = (
      <>
        <Scoreboard match={match} innings={innings} state={state} compact={!layout.tablet} />
        <Card className="gap-2 px-3 py-3">
          <AtTheCrease state={state} name={name} />
          <BallStrip state={state} />
        </Card>
      </>
    );
    if (step.kind === 'innings_done') {
      pad = (
        <Card className="gap-3">
          <T variant="title">{END_TEXT[step.reason]}: {state.runs}/{state.wickets} in {oversText(state.legalBalls)}</T>
          <T tone="muted">Check the score before you close the innings. It cannot be changed afterwards.</T>
          <View className="flex-row flex-wrap gap-2">
            <Button compact kind="secondary" label="Undo last ball" onPress={undo} className="min-w-[120px] flex-1" />
            <Button compact label="Close innings" onPress={() => dispatch({ type: 'end_innings', data: { innings_id: innings.id, reason: step.reason } })} className="min-w-[120px] flex-1" />
          </View>
        </Card>
      );
    } else if (state.needsBatter) {
      pad = <NewBatterPanel key={innings.events.length} bundle={loaded} innings={innings} state={state} onPick={(p, on) => event({ kind: 'batter_in', new_player_id: p, on_strike: on })} />;
    } else if (state.needsBowler || changingBowler) {
      pad = <NewBowlerPanel bundle={loaded} innings={innings} state={state} midOver={!state.needsBowler} onCancel={state.needsBowler ? undefined : () => setChangingBowler(false)} onPick={(p) => { setChangingBowler(false); event({ kind: 'bowler', new_player_id: p }); }} />;
    } else {
      pad = <ScoringPad bundle={loaded} innings={innings} state={state} keyHeight={keyHeight} onBall={ball} onUndo={undo} onRetire={(type, who) => event({ kind: 'retire', wicket_type: type, dismissed_id: who })} />;
    }
  }

  const choosing = state && step.kind === 'play' && (state.needsBatter || state.needsBowler || changingBowler);
  const right = (
    <>
      <SyncStatus />
      {match.status === 'live' && step.kind === 'play' ? <IconButton icon={Pause} label="Pause match" onPress={() => dispatch({ type: 'pause', data: {} })} /> : null}
      {match.status !== 'upcoming' ? <IconButton icon={More} label="Scoring options" onPress={() => setMenu(true)} /> : null}
    </>
  );
  const notices = (
    <>
      {conflict ? <ConflictCard why={conflict} /> : null}
      {error ? <Card className="border-ball"><T tone="ball">{error}</T></Card> : null}
    </>
  );
  const options = (
    <Sheet open={menu} onClose={() => setMenu(false)} title="Scoring options">
      <View>
        {step.kind === 'play' && !choosing ? (
          <>
            <Row first icon={ArrowLeftRight} title="Swap strike" subtitle="If the wrong batter is shown as facing" onPress={() => { setMenu(false); event({ kind: 'swap' }); }} />
            <Row icon={Repeat} title="Change bowler" subtitle="Injury, or the wrong bowler was picked" onPress={() => { setMenu(false); setChangingBowler(true); }} />
          </>
        ) : null}
        {step.kind === 'play' ? <Row icon={Flag} title="End innings early" onPress={askEndInnings} /> : null}
        {loaded.is_knockout ? null : <Row icon={Flag} title="Abandon match (no result)" onPress={askAbandon} />}
        <Row icon={X} title="Cancel match" danger onPress={askCancel} />
      </View>
    </Sheet>
  );

  // One structure for every shape of screen, so turning or unfolding the phone never resets a
  // half-entered wicket. Wide: score on the left, buttons on the right. Phone: buttons pinned below.
  if (pad && (padInline || !choosing)) {
    const bottom = insets.bottom + 12;
    return (
      <Screen title={title} right={right} scroll={false}>
        <View className={`flex-1 ${padInline ? 'flex-row gap-4' : ''}`} style={padInline ? { paddingHorizontal: layout.gutter, paddingBottom: bottom } : undefined}>
          <ScrollView className="flex-1" contentContainerStyle={{ gap: 12, paddingTop: 4, paddingBottom: 16, paddingHorizontal: padInline ? 0 : layout.gutter }}>
            {notices}
            {main}
          </ScrollView>
          <View
            className={padInline ? 'flex-1 justify-center' : 'border-t border-line pt-3'}
            style={padInline ? undefined : { maxHeight: layout.height * 0.62, paddingHorizontal: layout.gutter, paddingBottom: bottom }}
          >
            {choosing || step.kind === 'innings_done' ? <ScrollView className={padInline ? undefined : 'grow-0'} contentContainerClassName="pb-1">{pad}</ScrollView> : pad}
          </View>
        </View>
        {options}
      </Screen>
    );
  }
  // Everything else is a normal scrolling page: toss, openers, results, and long player lists on phones.
  return (
    <Screen title={title} right={right}>
      <View className="gap-3">
        {notices}
        {main}
        {choosing ? <>{pad}<Button compact kind="secondary" label="Undo last ball" disabled={!innings?.events.length} onPress={undo} /></> : null}
      </View>
      {options}
    </Screen>
  );
}
