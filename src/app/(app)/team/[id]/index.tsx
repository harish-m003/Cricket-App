import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { MatchList } from '@/components/match/match-list';
import { PlayerPicker } from '@/components/pickers';
import { IdChip } from '@/components/player/id-chip';
import { TeamPlayerSheet } from '@/components/team/player-sheet';
import { TeamFormSheet } from '@/components/team/team-form';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Badge, Card, Row, Section, StatGrid } from '@/components/ui/card';
import { Tabs } from '@/components/ui/fields';
import { More, Pencil, Plus, Swords, Trash, Users } from '@/components/ui/icons';
import { goBack, Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Empty, QueryView } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { ROLE_LABEL } from '@/domain/cricket-format';
import { useAction, useTeam, useTeamStats } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import { errorText } from '@/lib/errors';
import { teamApi } from '@/services/api';
import { removeImage } from '@/services/media';
import type { TeamDetail, TeamPlayer } from '@/services/types';
import { afterSheet, confirm } from '@/store/ui';

type Tab = 'squad' | 'stats' | 'matches';

function PlayerRow({ p, first, onPress }: { p: TeamPlayer; first: boolean; onPress: () => void }) {
  const marks = [p.is_captain && 'Captain', p.is_vice_captain && 'Vice-captain', p.is_keeper && 'Keeper', p.is_manager && 'Manager'].filter((x): x is string => !!x);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={`min-h-[64px] flex-row items-center gap-3 py-2.5 active:opacity-60 ${first ? '' : 'border-t border-line'}`}>
      <Avatar name={p.name} uri={p.photo_url} size={44} />
      <View className="min-w-0 flex-1 gap-0.5">
        <T variant="strong" numberOfLines={1}>{p.name}{p.is_me ? ' (you)' : ''}</T>
        <T variant="small" tone="muted" numberOfLines={2}>{ROLE_LABEL[p.role]}, {p.player_code}</T>
        {marks.length ? <View className="mt-0.5 flex-row flex-wrap gap-1">{marks.map((m) => <Badge key={m} label={m} tone={m === 'Captain' ? 'gold' : 'neutral'} />)}</View> : null}
      </View>
      <T variant="title" tone="muted">{p.jersey_number ?? '–'}</T>
    </Pressable>
  );
}

function Squad({ team }: { team: TeamDetail }) {
  const [adding, setAdding] = useState<{ squad: 'xi' | 'reserve'; replace?: TeamPlayer } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const { tablet } = useLayout();
  const selected = team.players.find((p) => p.id === openId);
  const add = useAction(
    (a: Parameters<typeof teamApi.addPlayer>[1]) => teamApi.addPlayer(team.id, a, adding?.squad ?? 'reserve', adding?.replace?.id),
    { refresh: ['team', 'teams'], success: 'Player added', quiet: true, onDone: () => setAdding((s) => (s?.replace ? null : s)) },
  );
  const list = (squad: 'xi' | 'reserve') => team.players.filter((p) => p.squad === squad);
  const xi = list('xi');
  const group = (title: string, squad: 'xi' | 'reserve', emptyText: string) => {
    const players = list(squad);
    const canAdd = team.can_manage && (squad === 'reserve' || xi.length < 11);
    return (
      <Section title={title} className={tablet ? 'min-w-0 flex-1' : ''} action={canAdd ? { label: 'Add player', onPress: () => { add.reset(); setAdding({ squad }); } } : undefined}>
        <Card className="py-1">
          {players.length ? players.map((p, i) => (
            <PlayerRow key={p.id} p={p} first={i === 0} onPress={() => (team.can_manage ? setOpenId(p.id) : router.push({ pathname: '/player/[id]', params: { id: p.player_id } }))} />
          )) : <T tone="muted" className="py-4">{emptyText}</T>}
        </Card>
      </Section>
    );
  };
  return (
    <>
      <View className={`gap-6 ${tablet ? 'flex-row items-start' : ''}`}>
        {group(`Playing XI (${xi.length}/11)`, 'xi', team.can_manage ? 'Add 11 players to be ready for a standard match.' : 'No players yet.')}
        {group(`Reserves (${list('reserve').length})`, 'reserve', 'No reserves.')}
      </View>
      {selected ? (
        <TeamPlayerSheet team={team} player={selected} onClose={() => setOpenId(null)} onReplace={() => { setOpenId(null); add.reset(); afterSheet(() => setAdding({ squad: selected.squad, replace: selected })); }} />
      ) : null}
      <PlayerPicker
        open={!!adding} onClose={() => setAdding(null)} busy={add.isPending} error={add.isError ? errorText(add.error) : null}
        title={adding?.replace ? `Replace ${adding.replace.name}` : adding?.squad === 'xi' ? `Add to playing XI (${xi.length}/11)` : 'Add a reserve'}
        taken={team.players.map((p) => p.player_id)}
        onPick={(p) => add.mutate('player' in p ? { playerId: p.player.id } : { manual: p.manual })}
      />
    </>
  );
}

function Stats({ id }: { id: string }) {
  const q = useTeamStats(id);
  return (
    <QueryView query={q}>
      {(s) => {
        const decided = s.won + s.lost + s.tied;
        return (
          <>
            <StatGrid items={[
              { label: 'Matches', value: s.matches }, { label: 'Won', value: s.won }, { label: 'Lost', value: s.lost }, { label: 'Tied', value: s.tied },
              { label: 'No result', value: s.no_result }, { label: 'Win rate', value: decided ? `${Math.round((s.won / decided) * 100)}%` : null },
            ]} />
            <Section title="Player performance">
              {s.players.length ? (
                <Card className="py-1">
                  {s.players.map((p, i) => (
                    <Row
                      key={p.player_id} first={i === 0} left={<Avatar name={p.name} uri={p.photo_url} size={40} />} title={p.name}
                      subtitle={`${p.matches} ${p.matches === 1 ? 'match' : 'matches'}, ${p.dismissals} in the field`}
                      right={<View className="items-end"><T variant="strong">{p.runs} runs</T><T variant="small" tone="muted">{p.wickets} wkts</T></View>}
                      onPress={() => router.push({ pathname: '/player/[id]', params: { id: p.player_id } })}
                    />
                  ))}
                </Card>
              ) : <T tone="muted">Player numbers appear once this team completes a match.</T>}
            </Section>
          </>
        );
      }}
    </QueryView>
  );
}

export default function TeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useTeam(id);
  const [tab, setTab] = useState<Tab>('squad');
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const remove = useAction(async () => { const logo = query.data?.logo_url; await teamApi.remove(id); await removeImage(logo); }, { refresh: ['teams', 'player'], success: 'Team deleted', onDone: goBack });
  const leave = useAction(() => teamApi.leave(id), { refresh: ['teams', 'team', 'player'], success: 'You left the team', onDone: goBack });
  const team = query.data;
  const askDelete = async () => {
    setMenu(false);
    if (!team) return;
    if (await confirm({ title: `Delete ${team.name}?`, message: 'The team, its squad and logo are deleted for good, and one of your three team places opens up. Matches it has already played stay in the match history.', confirm: 'Delete team', danger: true })) remove.mutate();
  };
  const askLeave = async () => {
    if (!team) return;
    if (await confirm({ title: `Leave ${team.name}?`, message: 'Your past matches with this team stay on your record.', confirm: 'Leave team', danger: true })) leave.mutate();
  };
  const tabs = <Tabs options={[{ value: 'squad', label: 'Squad' }, { value: 'stats', label: 'Statistics' }, { value: 'matches', label: 'Matches' }]} value={tab} onChange={setTab} />;
  const right = team?.can_manage ? <IconButton icon={More} label="Team options" onPress={() => setMenu(true)} /> : undefined;
  if (tab === 'matches') {
    return (
      <Screen title={team?.name ?? 'Team'} right={right} scroll={false} top={tabs}>
        <MatchList filter={{ scope: 'all', teamId: id }} empty={{ title: 'No matches yet', text: 'Matches this team plays are listed here.' }} />
      </Screen>
    );
  }
  return (
    <Screen title={team?.name ?? 'Team'} right={right} top={tabs} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(t) => tab === 'stats' ? <Stats id={id} /> : (
          <>
            <View className="flex-row flex-wrap items-center gap-4">
              <Avatar square name={t.name} uri={t.logo_url} size={72} />
              <View className="min-w-[180px] flex-1">
                <T variant="title" numberOfLines={3}>{t.name}</T>
                <T variant="small" tone="muted">{[t.location, t.owner_name ? `Run by ${t.owner_name}` : null].filter(Boolean).join('. ') || 'No location set'}</T>
              </View>
            </View>
            <View className="flex-row flex-wrap items-center gap-3">
              <IdChip kind="Team" code={t.code} name={t.name} />
              {t.can_manage ? <Button compact icon={Swords} label="New match" onPress={() => router.push({ pathname: '/match/new', params: { team: t.id } })} /> : null}
            </View>
            {t.players.length === 0 && !t.can_manage ? <Empty icon={Users} title="No players yet" /> : <Squad team={t} />}
            {!t.is_owner && t.players.some((p) => p.is_me) ? <Button kind="danger" compact label="Leave team" onPress={askLeave} loading={leave.isPending} /> : null}
          </>
        )}
      </QueryView>
      {team ? (
        <Sheet open={menu} onClose={() => setMenu(false)} title="Team options">
          <View>
            <Row first icon={Pencil} title="Edit name, logo and location" onPress={() => { setMenu(false); afterSheet(() => setEditing(true)); }} />
            <Row icon={Plus} title="Create a match" onPress={() => { setMenu(false); router.push({ pathname: '/match/new', params: { team: id } }); }} />
            {team.is_owner ? <Row icon={Trash} title="Delete team" danger onPress={askDelete} /> : null}
          </View>
        </Sheet>
      ) : null}
      {editing && team ? <TeamFormSheet team={team} onClose={() => setEditing(false)} /> : null}
    </Screen>
  );
}
