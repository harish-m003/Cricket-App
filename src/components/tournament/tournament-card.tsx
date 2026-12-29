import { router } from 'expo-router';
import { View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Badge, type BadgeTone, Card } from '@/components/ui/card';
import { T } from '@/components/ui/text';
import { oversLabel } from '@/domain/cricket-format';
import { TOURNAMENT_FORMAT } from '@/domain/tournament-format';
import { formatDate } from '@/lib/dates';
import type { TournamentListItem, TournamentStatus } from '@/services/types';

export const T_STATUS: Record<TournamentStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Registration', tone: 'info' }, live: { label: 'In progress', tone: 'live' }, completed: { label: 'Completed', tone: 'neutral' }, cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export function TournamentCard({ t }: { t: TournamentListItem }) {
  return (
    <Card onPress={() => router.push({ pathname: '/tournament/[id]', params: { id: t.id } })} label={`${t.name}, ${T_STATUS[t.status].label}`} className="gap-3">
      <View className="flex-row items-center gap-3">
        <Avatar square name={t.name} uri={t.logo_url} size={52} />
        <View className="min-w-0 flex-1">
          <T variant="heading" numberOfLines={2}>{t.name}</T>
          <T variant="small" tone="muted" numberOfLines={3}>{TOURNAMENT_FORMAT[t.format].label}, {oversLabel(t.overs)}</T>
        </View>
        <Badge label={T_STATUS[t.status].label} tone={T_STATUS[t.status].tone} />
      </View>
      <T variant="small" tone={t.winner_name ? 'pitch' : 'muted'} numberOfLines={2}>
        {t.winner_name ? `Won by ${t.winner_name}` : `${formatDate(t.start_date)} to ${formatDate(t.end_date)}. ${t.accepted_teams}/${t.team_count} teams${t.venue ? `. ${t.venue}` : ''}`}
      </T>
    </Card>
  );
}
