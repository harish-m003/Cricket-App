import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TeamPicker } from '@/components/pickers';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Badge, Card, Row } from '@/components/ui/card';
import { Plus, Trash, Users } from '@/components/ui/icons';
import { Sheet } from '@/components/ui/sheet';
import { Empty } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { useAction, useMyTeams } from '@/hooks/queries';
import { useTheme } from '@/lib/theme';
import { inboxApi, tournamentApi } from '@/services/api';
import type { TournamentDetail, TournamentTeam } from '@/services/types';
import { confirm } from '@/store/ui';

const REFRESH = ['tournament', 'tournaments', 'invitations'];

export function TeamsTab({ d }: { d: TournamentDetail }) {
  const { c } = useTheme();
  const t = d.tournament;
  const [picking, setPicking] = useState(false);
  const [joining, setJoining] = useState(false);
  const mine = (useMyTeams().data ?? []).filter((x) => x.can_manage && !d.teams.some((y) => y.team_id === x.id));
  const add = useAction((a: { teamId?: string; name?: string }) => tournamentApi.addTeam(t.id, a), { refresh: REFRESH, success: 'Team added or invited' });
  const remove = useAction((id: string) => tournamentApi.removeTeam(id), { refresh: REFRESH, success: 'Team removed' });
  const respond = useAction((a: { id: string; accept: boolean }) => inboxApi.respond(a.id, a.accept), { refresh: REFRESH });
  const join = useAction((teamId: string) => tournamentApi.requestToJoin(t.id, teamId), { refresh: REFRESH, success: 'Request sent to the organiser', onDone: () => setJoining(false) });
  const accepted = d.teams.filter((x) => x.status === 'accepted').length;
  const draft = t.status === 'draft';
  const askRemove = async (x: TournamentTeam) => {
    if (await confirm({ title: `Remove ${x.name}?`, message: 'They can be added again until fixtures are published.', confirm: 'Remove team', danger: true })) remove.mutate(x.id);
  };
  return (
    <>
      <View className="flex-row flex-wrap items-center justify-between gap-3">
        <T variant="heading">{accepted}/{t.team_count} teams</T>
        {draft && d.is_organizer ? <Button compact icon={Plus} label="Add team" loading={add.isPending} disabled={accepted >= t.team_count} onPress={() => setPicking(true)} /> : null}
        {draft && !d.is_organizer && mine.length ? <Button compact icon={Plus} label="Enter my team" onPress={() => setJoining(true)} /> : null}
      </View>
      {!draft && d.is_organizer ? <T variant="small" tone="muted">Teams are locked now that fixtures are published. Squads can still be changed.</T> : null}
      {d.teams.length ? (
        <Card className="py-1">
          {d.teams.map((x, i) => (
            <View key={x.id} className={i ? 'border-t border-line' : ''}>
              <Row
                first left={<Avatar square name={x.name} uri={x.logo_url} size={42} />} title={x.name}
                subtitle={`${x.team_id ? x.code : 'Unregistered team'}, ${x.players.length} ${x.players.length === 1 ? 'player' : 'players'}`}
                right={x.status !== 'accepted' ? <Badge label={x.status === 'invited' ? 'Invited' : 'Asked to join'} tone="gold" /> : undefined}
                action={draft && x.can_edit ? <IconButton icon={Trash} label={`Remove ${x.name}`} color={c.muted} onPress={() => void askRemove(x)} /> : undefined}
                onPress={() => router.push({ pathname: '/tournament/[id]/squad', params: { id: t.id, team: x.id } })}
              />
              {x.invitation_id ? (
                <View className="flex-row gap-2 pb-3">
                  <Button compact kind="secondary" label="Decline" disabled={respond.isPending} onPress={() => respond.mutate({ id: x.invitation_id!, accept: false })} className="flex-1" />
                  <Button compact label="Accept" loading={respond.isPending} onPress={() => respond.mutate({ id: x.invitation_id!, accept: true })} className="flex-1" />
                </View>
              ) : null}
            </View>
          ))}
        </Card>
      ) : <Empty icon={Users} title="No teams yet" text={d.is_organizer ? `Add teams by name or Team ID, or share the Tournament ID ${t.code} so teams can ask to join.` : 'Teams appear here once they are accepted.'} />}
      <TeamPicker
        open={picking} onClose={() => setPicking(false)} title="Add a team" exclude={d.teams.map((x) => x.team_id)}
        onPick={(h) => { setPicking(false); add.mutate({ teamId: h.id }); }} onManual={(name) => { setPicking(false); add.mutate({ name }); }}
      />
      <Sheet open={joining} onClose={() => setJoining(false)} title="Enter my team">
        <T tone="muted">The organiser reviews every request. Your current squad is copied over when they accept.</T>
        <View>{mine.map((x, i) => <Row key={x.id} first={i === 0} left={<Avatar square name={x.name} uri={x.logo_url} size={40} />} title={x.name} subtitle={x.code} onPress={() => !join.isPending && join.mutate(x.id)} />)}</View>
      </Sheet>
    </>
  );
}
