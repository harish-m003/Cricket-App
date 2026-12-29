import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BellButton } from '@/components/shell/bell';
import { TeamFormSheet } from '@/components/team/team-form';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge, Card, Section } from '@/components/ui/card';
import { ChevronRight, Plus, Users } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Empty, QueryView, SkeletonList } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { useMyTeams } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/lib/theme';
import type { TeamListItem } from '@/services/types';

export const MAX_TEAMS = 3;

function TeamCard({ team }: { team: TeamListItem }) {
  const { c } = useTheme();
  return (
    <Card onPress={() => router.push({ pathname: '/team/[id]', params: { id: team.id } })} label={team.name} className="flex-row items-center gap-3">
      <Avatar square name={team.name} uri={team.logo_url} size={56} />
      <View className="min-w-0 flex-1">
        <T variant="heading" numberOfLines={2}>{team.name}</T>
        <T variant="small" tone="muted" numberOfLines={1}>{[team.code, team.location].filter(Boolean).join(', ')}</T>
        <T variant="small" tone={team.xi_count === 11 ? 'pitch' : 'muted'}>{team.xi_count}/11 in the XI, {team.player_count} players</T>
      </View>
      <ChevronRight size={18} color={c.muted} />
    </Card>
  );
}

export default function TeamsScreen() {
  const query = useMyTeams();
  const { create } = useLocalSearchParams<{ create?: string }>();
  const [creating, setCreating] = useState(false);
  const { columns } = useLayout();
  const owned = query.data?.filter((t) => t.is_owner) ?? [];
  const playing = query.data?.filter((t) => !t.is_owner) ?? [];
  const full = owned.length >= MAX_TEAMS;
  // "New team" on the dashboard opens the form here.
  const open = creating || (create === '1' && !!query.data && !full);
  const close = () => { setCreating(false); router.setParams({ create: undefined }); };
  const grid = (list: TeamListItem[]) => (
    <View className="flex-row flex-wrap gap-3">
      {list.map((t) => <View key={t.id} style={{ flexBasis: columns > 1 ? '46%' : '100%', flexGrow: 1 }}><TeamCard team={t} /></View>)}
    </View>
  );
  return (
    <Screen main title="My Teams" right={<BellButton />} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query} skeleton={<SkeletonList rows={3} />}>
        {() => (
          <>
            <Card className="gap-3">
              <View className="flex-row items-center justify-between gap-3">
                <T variant="heading">{owned.length}/{MAX_TEAMS} Teams Created</T>
                <View className="flex-row gap-1.5" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {Array.from({ length: MAX_TEAMS }, (_, i) => <View key={i} className={`h-2 w-8 rounded-full ${i < owned.length ? 'bg-pitch' : 'bg-line'}`} />)}
                </View>
              </View>
              <Button icon={Plus} label="Create Team" disabled={full} onPress={() => setCreating(true)} />
              {full ? <T variant="small" tone="muted">You can create a maximum of 3 teams. Delete one to free up a place.</T> : null}
            </Card>
            {owned.length ? grid(owned) : <Empty icon={Users} title="No teams yet" text="Create a team, add your playing XI, then set up a match." />}
            {playing.length ? (
              <Section title="Teams you play for">
                <Badge label="These do not count towards your three" />
                {grid(playing)}
              </Section>
            ) : null}
          </>
        )}
      </QueryView>
      {open ? <TeamFormSheet onClose={close} onSaved={(id) => router.push({ pathname: '/team/[id]', params: { id } })} /> : null}
    </Screen>
  );
}
