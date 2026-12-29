import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { IdChip } from '@/components/player/id-chip';
import { FixturesTab } from '@/components/tournament/fixtures-tab';
import { Leaderboard, PointsTable, Results, resultsText } from '@/components/tournament/results';
import { TeamsTab } from '@/components/tournament/teams-tab';
import { T_STATUS } from '@/components/tournament/tournament-card';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Badge, Card, Row, Section } from '@/components/ui/card';
import { Field, Tabs, Toggle } from '@/components/ui/fields';
import { Megaphone, More, Pencil, Share, Trash, Undo } from '@/components/ui/icons';
import { goBack, Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { QueryView, Skeleton, SkeletonList } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { oversLabel } from '@/domain/cricket-format';
import { TOURNAMENT_FORMAT } from '@/domain/tournament-format';
import { useAction, useTournament } from '@/hooks/queries';
import { formatDate } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { shareText } from '@/lib/share';
import { tournamentApi } from '@/services/api';
import { removeImage } from '@/services/media';
import type { TournamentDetail } from '@/services/types';
import { afterSheet, confirm } from '@/store/ui';

type Tab = 'overview' | 'teams' | 'fixtures' | 'table' | 'leaders';

function Overview({ d }: { d: TournamentDetail }) {
  const t = d.tournament;
  const facts: [string, string][] = [
    ['Format', `${TOURNAMENT_FORMAT[t.format].label}${t.legs === 2 && t.format !== 'knockout' ? ', played twice' : ''}`],
    ['Matches', `${oversLabel(t.overs)}, ${t.players_per_side} a side`], ['Dates', `${formatDate(t.start_date)} to ${formatDate(t.end_date)}`],
    ['Venue', t.venue ?? 'Not set'], ['Organiser', t.organizer_name],
  ];
  return (
    <>
      <View className="flex-row flex-wrap items-center gap-4">
        <Avatar square name={t.name} uri={t.logo_url} size={76} />
        <View className="min-w-[180px] flex-1 gap-1"><T variant="title" numberOfLines={3}>{t.name}</T><Badge label={T_STATUS[t.status].label} tone={T_STATUS[t.status].tone} /></View>
      </View>
      <IdChip kind="Tournament" code={t.code} name={t.name} />
      <Results d={d} />
      <Card className="py-1">{facts.map(([k, v], i) => <Row key={k} first={i === 0} title={k} right={<T tone="muted" className="max-w-[62%] text-right">{v}</T>} />)}</Card>
      {t.rules ? <Section title="Rules"><Card><T>{t.rules}</T></Card></Section> : null}
    </>
  );
}

function AnnounceSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [text, setText] = useState('');
  const send = useAction(() => tournamentApi.announce(id, text), { success: 'Announcement sent', quiet: true, onDone: onClose });
  return (
    <Sheet open onClose={onClose} title="Send an announcement" footer={<>{send.isError ? <T variant="small" tone="ball">{errorText(send.error)}</T> : null}<Button label="Send to all teams" loading={send.isPending} disabled={text.trim().length < 3} onPress={() => send.mutate()} /></>}>
      <T tone="muted">Goes to the owner of every registered team in the tournament.</T>
      <Field label="Message" value={text} onChangeText={setText} maxLength={300} multiline />
    </Sheet>
  );
}

function DeleteSheet({ d, onClose }: { d: TournamentDetail; onClose: () => void }) {
  const [withMatches, setWithMatches] = useState(false);
  const t = d.tournament;
  const played = d.fixtures.filter((f) => f.match?.status === 'completed').length;
  const remove = useAction(
    async () => {
      await tournamentApi.remove(t.id, withMatches);
      await removeImage(t.logo_url);
    },
    { refresh: ['tournaments', 'matches', 'player', 'team-stats', 'inbox', 'unread', 'invitations'], success: 'Tournament deleted', quiet: true, onDone: () => { onClose(); goBack(); } },
  );
  return (
    <Sheet
      open onClose={onClose} title={`Delete ${t.name}?`}
      footer={
        <>
          {remove.isError ? <T variant="small" tone="ball">{errorText(remove.error)}</T> : null}
          <Button kind="danger" label={withMatches ? 'Delete tournament and matches' : 'Delete tournament'} loading={remove.isPending} onPress={() => remove.mutate()} />
        </>
      }
    >
      <T tone="muted">Its teams, squads, fixtures, points table and logo are deleted for everyone. This cannot be undone.</T>
      {played ? (
        <Toggle
          first label={`Also delete ${played === 1 ? 'the finished match' : `all ${played} finished matches`}`} value={withMatches} onChange={setWithMatches}
          hint={withMatches ? 'Their runs and wickets come off every player’s career record.' : 'Off: scorecards stay in the match history and on players’ records.'}
        />
      ) : null}
    </Sheet>
  );
}

export default function TournamentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useTournament(id);
  const [tab, setTab] = useState<Tab>('overview');
  const [menu, setMenu] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const reopen = useAction(() => tournamentApi.reopen(id), { refresh: ['tournament', 'tournaments'], success: 'Registration is open again' });
  const d = q.data;
  const started = d?.fixtures.some((f) => f.match_id || f.status !== 'upcoming');
  const askReopen = async () => {
    setMenu(false);
    if (await confirm({ title: 'Reopen registration?', message: 'The published fixtures are deleted so teams can be added or removed.', confirm: 'Reopen', danger: true })) reopen.mutate();
  };
  return (
    <Screen
      title={d?.tournament.name ?? 'Tournament'} maxWidth={1100} refreshing={q.isRefetching} onRefresh={() => void q.refetch()}
      right={d ? <IconButton icon={More} label="Tournament options" onPress={() => setMenu(true)} /> : undefined}
      top={<Tabs value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview' }, { value: 'teams', label: 'Teams' }, { value: 'fixtures', label: 'Fixtures' }, { value: 'table', label: 'Points table' }, { value: 'leaders', label: 'Leaders' }]} />}
    >
      <QueryView query={q} skeleton={<View className="gap-3"><Skeleton height={90} /><SkeletonList rows={3} height={64} /></View>}>
        {(x) => tab === 'overview' ? <Overview d={x} /> : tab === 'teams' ? <TeamsTab d={x} /> : tab === 'fixtures' ? <FixturesTab d={x} /> : tab === 'table' ? <PointsTable d={x} /> : <Leaderboard id={id} />}
      </QueryView>
      {d ? (
        <Sheet open={menu} onClose={() => setMenu(false)} title="Tournament options">
          <View>
            <Row first icon={Share} title="Share results and table" onPress={() => { setMenu(false); void shareText(resultsText(d), d.tournament.name); }} />
            {d.is_organizer ? (
              <>
                <Row icon={Pencil} title="Edit details" onPress={() => { setMenu(false); router.push({ pathname: '/tournament/new', params: { edit: id } }); }} />
                <Row icon={Megaphone} title="Send an announcement" onPress={() => { setMenu(false); afterSheet(() => setAnnouncing(true)); }} />
                {d.tournament.status === 'live' && !started ? <Row icon={Undo} title="Reopen registration" onPress={askReopen} /> : null}
                <Row icon={Trash} danger title="Delete tournament" onPress={() => { setMenu(false); afterSheet(() => setDeleting(true)); }} />
              </>
            ) : null}
          </View>
        </Sheet>
      ) : null}
      {announcing ? <AnnounceSheet id={id} onClose={() => setAnnouncing(false)} /> : null}
      {deleting && d ? <DeleteSheet d={d} onClose={() => setDeleting(false)} /> : null}
    </Screen>
  );
}
