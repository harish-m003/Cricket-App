import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { PlayerPicker } from '@/components/pickers';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Card, Row } from '@/components/ui/card';
import { UserPlus, X } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { QueryView } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { ROLE_LABEL } from '@/domain/cricket-format';
import { useAction, useTournament } from '@/hooks/queries';
import { useTheme } from '@/lib/theme';
import { tournamentApi } from '@/services/api';
import type { SquadPlayer } from '@/services/types';

/** The players one team has entered in a tournament. */
export default function TournamentSquad() {
  const { id, team: teamId } = useLocalSearchParams<{ id: string; team: string }>();
  const q = useTournament(id);
  const { c } = useTheme();
  const [adding, setAdding] = useState(false);
  const team = q.data?.teams.find((t) => t.id === teamId);
  const save = useAction((players: SquadPlayer[]) => tournamentApi.setPlayers(teamId, players), { refresh: ['tournament'] });
  const editable = !!team?.can_edit && team.status === 'accepted';
  return (
    <Screen
      title={team?.name ?? 'Squad'} maxWidth={720} refreshing={q.isRefetching} onRefresh={() => void q.refetch()}
      footer={editable ? <Button icon={UserPlus} label="Add player" loading={save.isPending} onPress={() => setAdding(true)} /> : undefined}
    >
      <QueryView query={q}>
        {(d) => team ? (
          <>
            <T tone="muted">{team.players.length} registered. Each match needs {d.tournament.players_per_side}.{editable ? ' Changes here do not affect the team’s own squad.' : ''}</T>
            {team.players.length ? (
              <Card className="py-1">
                {team.players.map((p, i) => (
                  <Row
                    key={p.player_id} first={i === 0} left={<Avatar name={p.name} uri={p.photo_url} size={40} />} title={p.name}
                    subtitle={[ROLE_LABEL[p.role], p.jersey_number !== null ? `No. ${p.jersey_number}` : null, p.is_captain ? 'Captain' : null].filter(Boolean).join(', ')}
                    action={editable ? <IconButton icon={X} label={`Remove ${p.name}`} color={c.muted} disabled={save.isPending} onPress={() => save.mutate(team.players.filter((x) => x.player_id !== p.player_id))} /> : undefined}
                    onPress={() => p.player_id && router.push({ pathname: '/player/[id]', params: { id: p.player_id } })}
                  />
                ))}
              </Card>
            ) : <T tone="muted">No players entered yet.</T>}
            <PlayerPicker
              open={adding} onClose={() => setAdding(false)} title={`Add to ${team.name}`} busy={save.isPending} taken={team.players.map((p) => p.player_id)}
              onPick={(p) => save.mutate([...team.players, 'player' in p ? { player_id: p.player.id, name: p.player.name, jersey_number: p.player.jersey_number, role: p.player.role ?? 'batter' } : { player_id: null, ...p.manual }])}
            />
          </>
        ) : <T tone="muted">This team is no longer in the tournament.</T>}
      </QueryView>
    </Screen>
  );
}
