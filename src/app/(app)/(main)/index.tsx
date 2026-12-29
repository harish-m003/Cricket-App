import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { MatchCard } from '@/components/match/match-card';
import { IdChip } from '@/components/player/id-chip';
import { BattingStats, BowlingStats, FieldingStats, FormCharts } from '@/components/player/stats';
import { BellButton } from '@/components/shell/bell';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Section, StatGrid } from '@/components/ui/card';
import { Swords, Trophy, Users } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Empty, QueryView, Skeleton, SkeletonList } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { ROLE_LABEL } from '@/domain/cricket-format';
import type { Role } from '@/domain/types';
import { useMatches, useMyPlayer, useMyTeams } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import type { PlayerStats, Profile } from '@/services/types';
import { useSession } from '@/store/session';

function Hero({ profile }: { profile: Profile }) {
  const { small } = useLayout();
  // Faded backdrop number: smaller when there are more digits, so it stays clear of the name
  const jersey = (small ? 0.8 : 1) * [92, 92, 84, 58][String(profile.jersey_number ?? '').length];
  return (
    <View className="overflow-hidden rounded-3xl bg-field p-5">
      <T
        variant="hero"
        tone="accent"
        maxFontSizeMultiplier={1}
        accessibilityLabel={`Jersey number ${profile.jersey_number}`}
        style={{ position: 'absolute', right: 16, top: 10, fontSize: jersey, lineHeight: jersey * 1.2, opacity: 0.3 }}
      >
        {profile.jersey_number}
      </T>
      <View className="gap-4">
        <View className="flex-row items-center gap-4">
          <View className="rounded-full border-2 border-accent"><Avatar name={profile.full_name} uri={profile.photo_url} size={small ? 60 : 72} /></View>
          <View className="min-w-0 flex-1">
            <T variant="small" tone="creamMuted">Welcome{profile.nickname ? `, ${profile.nickname}` : ''}</T>
            <T variant="title" tone="cream" numberOfLines={2}>{profile.full_name}</T>
            <T variant="label" tone="creamMuted">{ROLE_LABEL[profile.role]}, No. {profile.jersey_number}</T>
          </View>
        </View>
        <IdChip light kind="Player" code={profile.player_code} name={profile.full_name} />
      </View>
    </View>
  );
}

/** What each role sees first. Statistics for the other disciplines stay on the profile page. */
function RoleStats({ role, s }: { role: Role; s: PlayerStats }) {
  return (
    <>
      {role === 'wicketkeeper' ? <Section title="Keeping"><FieldingStats s={s} /></Section> : null}
      {role !== 'bowler' ? <Section title="Batting"><BattingStats s={s} /></Section> : null}
      {role === 'bowler' || role === 'all_rounder' ? <Section title="Bowling"><BowlingStats s={s} /></Section> : null}
      {s.recent.length ? <Section title="Form"><FormCharts recent={s.recent} role={role} /></Section> : null}
    </>
  );
}

export default function DashboardScreen() {
  const profile = useSession((s) => s.profile);
  const player = useMyPlayer();
  const teams = useMyTeams();
  const live = useMatches({ scope: 'mine', status: ['live', 'paused', 'upcoming'] });
  const recent = useMatches({ scope: 'mine', status: ['completed'] });
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const { columns } = useLayout();
  if (!profile) return null;

  const refresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([useSession.getState().reload(), ...['player', 'teams', 'matches', 'unread', 'invitations'].map((k) => client.invalidateQueries({ queryKey: [k] }))]);
    setRefreshing(false);
  };
  const cards = (list: NonNullable<typeof live.data>['pages'][number]) => (
    <View className="flex-row flex-wrap gap-3">
      {list.slice(0, 3).map((m) => <View key={m.id} style={{ flexBasis: columns > 1 ? '46%' : '100%', flexGrow: 1 }}><MatchCard match={m} /></View>)}
    </View>
  );
  const next = live.data?.pages[0] ?? [];
  const past = recent.data?.pages[0] ?? [];
  const owned = teams.data?.filter((t) => t.is_owner).length;

  return (
    <Screen main title="Dashboard" right={<BellButton />} refreshing={refreshing} onRefresh={refresh}>
      <Hero profile={profile} />
      <View className="flex-row flex-wrap gap-2">
        <Button compact icon={Swords} label="New match" onPress={() => router.push('/match/new')} className="min-w-[140px] flex-1" />
        <Button compact kind="outline" icon={Users} label="New team" onPress={() => router.navigate({ pathname: '/teams', params: { create: '1' } })} className="min-w-[140px] flex-1" />
        <Button compact kind="outline" icon={Trophy} label="New tournament" onPress={() => router.push('/tournament/new')} className="min-w-[140px] flex-1" />
      </View>
      {next.length ? (
        <Section title="Live and upcoming" action={{ label: 'All matches', onPress: () => router.navigate('/matches') }}>{cards(next)}</Section>
      ) : null}
      <QueryView query={player} skeleton={<View className="gap-3"><Skeleton height={76} /><Skeleton height={76} /><SkeletonList rows={1} height={180} /></View>}>
        {({ stats: s }) => (s ? (
          <>
            <Section title="Career">
              <StatGrid
                items={[
                  { label: 'Matches', value: s.matches }, { label: 'Won', value: s.won }, { label: 'Lost', value: s.lost },
                  { label: 'Runs', value: s.batting.runs }, { label: 'Wickets', value: s.bowling.wickets }, { label: 'Teams created', value: owned },
                ]}
              />
            </Section>
            <RoleStats role={profile.role} s={s} />
          </>
        ) : null)}
      </QueryView>
      <Section title="Recent matches" action={past.length ? { label: 'Match history', onPress: () => router.navigate('/matches') } : undefined}>
        {recent.isPending ? <SkeletonList rows={2} height={130} /> : past.length ? cards(past) : (
          <Empty icon={Swords} title="No completed matches yet" text="Score a match and the result shows here, with your statistics updated." action={{ label: 'Create a match', onPress: () => router.push('/match/new') }} />
        )}
      </Section>
    </Screen>
  );
}
