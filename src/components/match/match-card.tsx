import { router } from 'expo-router';
import { View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Badge, type BadgeTone, Card } from '@/components/ui/card';
import { T } from '@/components/ui/text';
import { formatText, oversText, TYPE_LABEL } from '@/domain/cricket-format';
import type { Match, MatchStatus } from '@/domain/types';
import { formatWhen } from '@/lib/dates';

export const STATUS: Record<MatchStatus, { label: string; tone: BadgeTone }> = {
  upcoming: { label: 'Upcoming', tone: 'info' }, live: { label: 'Live', tone: 'live' }, paused: { label: 'Paused', tone: 'gold' },
  completed: { label: 'Completed', tone: 'neutral' }, cancelled: { label: 'Cancelled', tone: 'neutral' },
};

function TeamLine({ name, logo, runs, wickets, balls, dim }: { name: string; logo: string | null; runs: number | null; wickets: number | null; balls: number | null; dim: boolean }) {
  return (
    <View className={`flex-row items-center gap-3 ${dim ? 'opacity-60' : ''}`}>
      <Avatar name={name} uri={logo} size={30} square />
      <T variant="strong" className="min-w-0 flex-1" numberOfLines={1}>{name}</T>
      {runs !== null ? (
        <View className="flex-row items-baseline gap-1.5">
          <T variant="heading">{runs}/{wickets}</T>
          <T variant="caption" tone="muted">({oversText(balls ?? 0)})</T>
        </View>
      ) : null}
    </View>
  );
}

export function MatchCard({ match: m }: { match: Match }) {
  const s = STATUS[m.status];
  return (
    <Card
      onPress={() => router.push({ pathname: '/match/[id]', params: { id: m.id } })}
      label={`${m.team_a_name} v ${m.team_b_name}, ${s.label}. ${m.result_text ?? formatWhen(m.scheduled_at)}`}
      className="gap-3"
    >
      <View className="flex-row items-center justify-between gap-2">
        <T variant="small" tone="muted" className="shrink" numberOfLines={1}>{TYPE_LABEL[m.type]}, {formatText(m)}</T>
        <Badge label={s.label} tone={s.tone} />
      </View>
      <View className="gap-2">
        <TeamLine name={m.team_a_name} logo={m.team_a_logo} runs={m.score_a} wickets={m.wickets_a} balls={m.balls_a} dim={m.winner_side === 'b'} />
        <TeamLine name={m.team_b_name} logo={m.team_b_logo} runs={m.score_b} wickets={m.wickets_b} balls={m.balls_b} dim={m.winner_side === 'a'} />
      </View>
      <T variant="small" tone={m.status === 'completed' ? 'pitch' : 'muted'} numberOfLines={2}>
        {m.result_text ?? `${formatWhen(m.scheduled_at)}${m.venue ? `, ${m.venue}` : ''}`}
      </T>
    </Card>
  );
}
