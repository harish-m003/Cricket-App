import { router } from 'expo-router';
import { View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Badge, Card, Row, Section, StatGrid } from '@/components/ui/card';
import { Lock } from '@/components/ui/icons';
import { Empty } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { ROLE_LABEL } from '@/domain/cricket-format';
import { formatDate } from '@/lib/dates';
import type { PlayerDetail } from '@/services/types';

import { IdChip } from './id-chip';
import { Achievements, BattingStats, BowlingStats, FieldingStats, FormCharts, RecentPerformances } from './stats';

/** The full public record of a player. Used for My Profile and for other players. */
export function PlayerView({ data }: { data: PlayerDetail }) {
  const { player: p, stats: s } = data;
  const details = [
    p.nickname ? ['Nickname', p.nickname] : null,
    p.jersey_number !== null ? ['Jersey number', String(p.jersey_number)] : null,
    p.batting_style ? ['Batting style', p.batting_style === 'right' ? 'Right-hand bat' : 'Left-hand bat'] : null,
    p.bowling_style ? ['Bowling style', p.bowling_style] : null,
  ].filter((x): x is string[] => !!x);
  return (
    <>
      <View className="flex-row flex-wrap items-center gap-4">
        <Avatar name={p.full_name} uri={p.photo_url} size={88} />
        <View className="min-w-[180px] flex-1 gap-1">
          <T variant="title" numberOfLines={3}>{p.full_name}</T>
          <T tone="muted">{ROLE_LABEL[p.role]}</T>
          {!p.registered ? <Badge label="Added by a team, not registered" /> : null}
        </View>
      </View>
      <IdChip kind="Player" code={p.player_code} name={p.full_name} />
      {details.length ? (
        <Card className="py-1">
          {details.map(([label, value], i) => <Row key={label} first={i === 0} title={label} right={<T tone="muted" className="max-w-[55%] text-right">{value}</T>} />)}
        </Card>
      ) : null}
      {s ? (
        <>
          <Section title="Career">
            <StatGrid items={[{ label: 'Matches', value: s.matches }, { label: 'Won', value: s.won }, { label: 'Lost', value: s.lost }, { label: 'Tied', value: s.tied }, { label: 'Player of the Match', value: s.player_of_match }]} />
          </Section>
          <Section title="Batting"><BattingStats s={s} /></Section>
          <Section title="Bowling"><BowlingStats s={s} /></Section>
          <Section title="Fielding"><FieldingStats s={s} /></Section>
          {s.recent.length ? <Section title="Form"><FormCharts recent={s.recent} role={p.role} /></Section> : null}
          <Section title="Recent performances"><RecentPerformances recent={s.recent} /></Section>
          <Section title="Achievements"><Achievements s={s} /></Section>
        </>
      ) : <Empty icon={Lock} title="Statistics are private" text="This player has chosen not to share their career statistics." />}
      <Section title="Teams">
        {data.teams.length ? (
          <Card className="py-1">
            {data.teams.map((t, i) => <Row key={t.id} first={i === 0} left={<Avatar square size={36} name={t.name} uri={t.logo_url} />} title={t.name} subtitle={t.code} onPress={() => router.push({ pathname: '/team/[id]', params: { id: t.id } })} />)}
          </Card>
        ) : <T tone="muted">Not in any teams at the moment.</T>}
      </Section>
      <Section title="Tournaments">
        {data.tournaments.length ? (
          <Card className="py-1">
            {data.tournaments.map((t, i) => <Row key={t.id} first={i === 0} left={<Avatar square size={36} name={t.name} uri={t.logo_url} />} title={t.name} subtitle={formatDate(t.start_date)} onPress={() => router.push({ pathname: '/tournament/[id]', params: { id: t.id } })} />)}
          </Card>
        ) : <T tone="muted">No tournaments played yet.</T>}
      </Section>
    </>
  );
}
