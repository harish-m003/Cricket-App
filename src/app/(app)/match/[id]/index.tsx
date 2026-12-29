import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { STATUS } from '@/components/match/match-card';
import { Commentary, MatchCharts, Scorecard } from '@/components/match/scorecard';
import { AtTheCrease, BallStrip, chase } from '@/components/match/scoreboard';
import { SquadEditor } from '@/components/match/squad-editor';
import { IdChip } from '@/components/player/id-chip';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Badge, Card, Row, Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { Field, Tabs, Toggle } from '@/components/ui/fields';
import { Award, Calendar, FileText, More, Play, Share, Trash, Users, X } from '@/components/ui/icons';
import { goBack, Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { QueryView, Skeleton, SkeletonList } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { formatText, nameLookup, oversText, ROLE_LABEL, teamName, TYPE_LABEL } from '@/domain/cricket-format';
import { reduceInnings } from '@/domain/scoring';
import type { MatchBundle, Side } from '@/domain/types';
import { useAction, useLiveMatch } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import { formatWhen } from '@/lib/dates';
import { newId } from '@/lib/id';
import { localDb } from '@/lib/local-db';
import { exportScorecard, scoreText } from '@/lib/scorecard-export';
import { shareText } from '@/lib/share';
import { ACCENT } from '@/lib/theme';
import { matchApi } from '@/services/api';
import type { SquadPlayer } from '@/services/types';
import { afterSheet, confirm } from '@/store/ui';

type Tab = 'summary' | 'scorecard' | 'commentary' | 'charts' | 'squads';

function Header({ b }: { b: MatchBundle }) {
  const m = b.match;
  const last = b.innings.at(-1);
  const state = last ? reduceInnings(last, b.players, m.players_per_side) : null;
  const need = last && state && m.status !== 'completed' ? chase(last, state) : null;
  const status = m.result_text ?? (need ? `${teamName(m, last!.batting_side)} need ${need.runs} from ${need.balls} balls` : m.status === 'upcoming' ? `${formatWhen(m.scheduled_at)}${m.venue ? `, ${m.venue}` : ''}` : m.status === 'cancelled' ? 'This match was cancelled' : last ? 'First innings in progress' : 'Toss done, about to start');
  const line = (side: Side) => {
    const runs = side === 'a' ? m.score_a : m.score_b, w = side === 'a' ? m.wickets_a : m.wickets_b, balls = side === 'a' ? m.balls_a : m.balls_b;
    return (
      <View className="flex-row items-center gap-3">
        <Avatar square size={36} name={teamName(m, side)} uri={side === 'a' ? m.team_a_logo : m.team_b_logo} />
        <T variant="heading" tone={m.winner_side && m.winner_side !== side ? 'creamMuted' : 'cream'} className="min-w-0 flex-1" numberOfLines={2}>{teamName(m, side)}</T>
        {runs !== null ? (
          <View className="flex-row items-baseline gap-2">
            <T variant="title" tone="cream">{runs}/{w}</T>
            <T variant="small" tone="creamMuted">({oversText(balls ?? 0)})</T>
          </View>
        ) : null}
      </View>
    );
  };
  return (
    <View className="gap-3 rounded-2xl bg-field p-5">
      <View className="flex-row items-center justify-between gap-2">
        <T variant="small" tone="creamMuted" className="shrink" numberOfLines={2}>{b.tournament_name ?? TYPE_LABEL[m.type]}, {formatText(m)}</T>
        <View className="rounded-md bg-cream/15 px-2 py-0.5"><T variant="caption" tone="cream">{STATUS[m.status].label}</T></View>
      </View>
      {line('a')}
      {line('b')}
      <T variant="label" tone={need || m.winner_side ? 'accent' : 'cream'} accessibilityLiveRegion="polite">{status}</T>
    </View>
  );
}

function Summary({ b }: { b: MatchBundle }) {
  const m = b.match;
  const name = nameLookup(b.players);
  const last = b.innings.at(-1);
  const live = last && last.status === 'live' && (m.status === 'live' || m.status === 'paused') ? reduceInnings(last, b.players, m.players_per_side) : null;
  const pom = b.players.find((p) => p.id === m.player_of_match);
  const facts: [string, string][] = [
    ['Format', `${formatText(m)}, ${m.players_per_side} a side`], ['Venue', m.venue ?? 'Not set'], ['Starts', formatWhen(m.scheduled_at)],
    ...(m.toss_winner ? [['Toss', `${teamName(m, m.toss_winner)} chose to ${m.toss_decision}`] as [string, string]] : []),
  ];
  return (
    <>
      {live ? (
        <Card className="gap-3">
          <AtTheCrease state={live} name={name} />
          <BallStrip state={live} />
        </Card>
      ) : null}
      {pom ? (
        <Card onPress={pom.player_id ? () => router.push({ pathname: '/player/[id]', params: { id: pom.player_id! } }) : undefined} className="flex-row items-center gap-4">
          <Avatar name={pom.name} uri={pom.photo_url} size={52} />
          <View className="min-w-0 flex-1"><T variant="small" tone="muted">Player of the Match</T><T variant="heading" numberOfLines={1}>{pom.name}</T></View>
          <Award size={24} color={ACCENT} />
        </Card>
      ) : null}
      <Card className="py-1">
        {facts.map(([k, v], i) => <Row key={k} first={i === 0} title={k} right={<T tone="muted" className="max-w-[62%] text-right">{v}</T>} />)}
      </Card>
      <IdChip kind="Match" code={m.code} name={`${m.team_a_name} v ${m.team_b_name}`} />
    </>
  );
}

function Squads({ b, onEdit }: { b: MatchBundle; onEdit?: (side: Side) => void }) {
  return (
    <View className="flex-row flex-wrap gap-6">
      {(['a', 'b'] as const).map((side) => (
        <Section key={side} title={teamName(b.match, side)} className="min-w-[270px] flex-1" action={onEdit ? { label: 'Edit side', onPress: () => onEdit(side) } : undefined}>
          <Card className="py-1">
            {b.players.filter((p) => p.side === side).map((p, i) => (
              <Row
                key={p.id} first={i === 0} left={<Avatar name={p.name} uri={p.photo_url} size={36} />} title={p.name}
                subtitle={[ROLE_LABEL[p.role], p.is_captain ? 'Captain' : null, p.is_keeper ? 'Keeper' : null].filter(Boolean).join(', ')}
                right={p.is_playing ? <T variant="heading" tone="muted">{p.jersey_number ?? ''}</T> : <Badge label="Reserve" />}
                onPress={p.player_id ? () => router.push({ pathname: '/player/[id]', params: { id: p.player_id! } }) : undefined}
              />
            ))}
            {b.players.some((p) => p.side === side) ? null : <T tone="muted" className="py-4">No players picked yet.</T>}
          </Card>
        </Section>
      ))}
    </View>
  );
}

function SquadSheet({ b, side, onClose }: { b: MatchBundle; side: Side; onClose: () => void }) {
  const from = (s: Side): SquadPlayer[] => b.players.filter((p) => p.side === s);
  const [players, setPlayers] = useState(() => from(side));
  const save = useAction(() => matchApi.update(b.match.id, side === 'a' ? { side_a: players } : { side_b: players }), { refresh: ['match', 'matches'], success: 'Side saved', onDone: onClose });
  return (
    <Screen title="Edit side" maxWidth={720} footer={<View className="flex-row gap-2"><Button kind="secondary" label="Cancel" onPress={onClose} className="flex-1" /><Button label="Save side" loading={save.isPending} onPress={() => save.mutate()} className="flex-1" /></View>}>
      <SquadEditor team={teamName(b.match, side)} players={players} onChange={setPlayers} size={b.match.players_per_side} taken={from(side === 'a' ? 'b' : 'a').map((p) => p.player_id)} />
    </Screen>
  );
}

function ScheduleSheet({ b, onClose }: { b: MatchBundle; onClose: () => void }) {
  const [venue, setVenue] = useState(b.match.venue ?? '');
  const [at, setAt] = useState(() => new Date(b.match.scheduled_at));
  const save = useAction(() => matchApi.update(b.match.id, { venue, scheduled_at: at.toISOString() }), { refresh: ['match', 'matches', 'tournament'], success: 'Schedule saved', onDone: onClose });
  return (
    <Sheet open onClose={onClose} title="Venue and time" footer={<Button label="Save" loading={save.isPending} onPress={() => save.mutate()} />}>
      <Field label="Venue" value={venue} onChangeText={setVenue} maxLength={100} />
      <DateField label="Date" mode="date" value={at} onChange={setAt} />
      <DateField label="Start time" mode="time" value={at} onChange={setAt} />
    </Sheet>
  );
}

function ScorersSheet({ b, onClose }: { b: MatchBundle; onClose: () => void }) {
  const set = useAction((a: { id: string; on: boolean }) => matchApi.setScorer(b.match.id, a.id, a.on), { refresh: ['match'] });
  const people = b.players.filter((p) => p.registered && p.player_id);
  return (
    <Sheet open onClose={onClose} title="Who can score">
      <T tone="muted">You can always score this match. Registered players in either side can be allowed to score it too. Only one person should score at a time.</T>
      <View>
        {people.map((p, i) => <Toggle key={p.id} first={i === 0} label={p.name} hint={teamName(b.match, p.side)} value={b.scorers.includes(p.player_id!)} disabled={set.isPending} onChange={(on) => set.mutate({ id: p.player_id!, on })} />)}
        {people.length ? null : <T tone="muted">There are no registered players in this match.</T>}
      </View>
    </Sheet>
  );
}

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useLiveMatch(id);
  const [tab, setTab] = useState<Tab>('summary');
  const [panel, setPanel] = useState<'menu' | 'schedule' | 'scorers' | null>(null);
  const [editSide, setEditSide] = useState<Side | null>(null);
  const { gutter, tablet } = useLayout();
  const client = useQueryClient();
  const cancel = useAction(() => matchApi.apply(id, [{ op_id: newId(), type: 'cancel', data: {} }]), { refresh: ['match', 'matches', 'tournament'], success: 'Match cancelled' });
  const remove = useAction(
    async () => {
      await matchApi.remove(id);
      await localDb.forget(id);
    },
    {
      success: 'Match deleted', refresh: ['matches', 'player', 'team-stats', 'tournament', 'inbox', 'unread'],
      onDone: () => { goBack(); client.removeQueries({ queryKey: ['match', id] }); },
    },
  );
  const b = q.data;
  if (!b) {
    return <Screen title="Match"><QueryView query={q} skeleton={<View className="gap-3"><Skeleton height={190} /><SkeletonList rows={3} height={56} /></View>}>{() => null}</QueryView></Screen>;
  }
  if (editSide) return <SquadSheet b={b} side={editSide} onClose={() => setEditSide(null)} />;

  const m = b.match;
  const upcoming = m.status === 'upcoming';
  const canPlay = b.can_score && ['upcoming', 'live', 'paused'].includes(m.status);
  const askCancel = async () => {
    setPanel(null);
    if (await confirm({ title: 'Cancel this match?', message: 'It moves to the cancelled list and cannot be scored.', confirm: 'Cancel match', cancel: 'Keep it', danger: true })) cancel.mutate();
  };
  // A result that a tournament table depends on can only go with the tournament.
  const counted = !!m.tournament_id && ['live', 'paused', 'completed'].includes(m.status);
  const askDelete = async () => {
    setPanel(null);
    const message = m.status === 'completed'
      ? 'The scorecard is deleted for everyone, and its runs and wickets come off every player’s career record. This cannot be undone.'
      : 'It is deleted for everyone, including anything scored so far. This cannot be undone.';
    if (await confirm({ title: 'Delete this match?', message, confirm: 'Delete match', cancel: 'Keep it', danger: true })) remove.mutate();
  };
  const tabs = (
    <Tabs
      value={tab} onChange={setTab}
      options={[{ value: 'summary', label: 'Summary' }, { value: 'scorecard', label: 'Scorecard' }, { value: 'commentary', label: 'Commentary' }, { value: 'charts', label: 'Charts' }, { value: 'squads', label: 'Squads' }]}
    />
  );
  const footer = canPlay ? (
    <Button icon={Play} label={upcoming ? 'Go to toss' : m.status === 'paused' ? 'Resume scoring' : 'Continue scoring'} onPress={() => router.push({ pathname: '/match/[id]/score', params: { id } })} />
  ) : undefined;
  const right = (
    <>
      <IconButton icon={Share} label="Share score" onPress={() => void shareText(scoreText(b), 'Scorecard')} />
      <IconButton icon={More} label="Match options" onPress={() => setPanel('menu')} />
    </>
  );
  const sheets = (
    <>
      <Sheet open={panel === 'menu'} onClose={() => setPanel(null)} title="Match options">
        <View>
          <Row first icon={Share} title="Share score as text" onPress={() => { setPanel(null); void shareText(scoreText(b), 'Scorecard'); }} />
          <Row icon={FileText} title="Export scorecard as PDF" onPress={() => { setPanel(null); void exportScorecard(b); }} />
          {b.is_creator && !['completed', 'cancelled'].includes(m.status) ? <Row icon={Users} title="Choose who can score" onPress={() => { setPanel(null); afterSheet(() => setPanel('scorers')); }} /> : null}
          {b.can_score && upcoming ? <Row icon={Calendar} title="Change venue or time" onPress={() => { setPanel(null); afterSheet(() => setPanel('schedule')); }} /> : null}
          {b.can_score && upcoming ? <Row icon={X} title="Cancel match" danger onPress={askCancel} /> : null}
          {b.is_creator && !counted ? <Row icon={Trash} title="Delete match" danger onPress={askDelete} /> : null}
        </View>
      </Sheet>
      {panel === 'schedule' ? <ScheduleSheet b={b} onClose={() => setPanel(null)} /> : null}
      {panel === 'scorers' ? <ScorersSheet b={b} onClose={() => setPanel(null)} /> : null}
    </>
  );
  const title = `${m.team_a_name} v ${m.team_b_name}`;
  if (tab === 'commentary') {
    return <Screen title={title} right={right} top={tabs} scroll={false} footer={footer}><Commentary bundle={b} gutter={gutter} />{sheets}</Screen>;
  }
  return (
    <Screen title={title} right={right} top={tabs} footer={footer} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} maxWidth={tablet ? 1100 : undefined}>
      {tab !== 'squads' ? <Header b={b} /> : null}
      {tab === 'summary' ? <Summary b={b} /> : tab === 'scorecard' ? <Scorecard bundle={b} /> : tab === 'charts' ? <MatchCharts bundle={b} /> : <Squads b={b} onEdit={upcoming && b.can_score ? setEditSide : undefined} />}
      {sheets}
    </Screen>
  );
}
