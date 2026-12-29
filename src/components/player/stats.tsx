import { router } from 'expo-router';
import { View } from 'react-native';

import { BarChart } from '@/components/charts/bar-chart';
import { Card, Row, StatGrid } from '@/components/ui/card';
import { Award } from '@/components/ui/icons';
import { T } from '@/components/ui/text';
import { oversText } from '@/domain/cricket-format';
import type { Role } from '@/domain/types';
import { formatDay } from '@/lib/dates';
import { ACCENT, useTheme } from '@/lib/theme';
import type { PlayerStats, RecentPerformance } from '@/services/types';

const fix = (n: number | null, d = 2) => (n === null ? null : Number(n).toFixed(d));

export function BattingStats({ s }: { s: PlayerStats }) {
  const b = s.batting;
  return (
    <StatGrid
      items={[
        { label: 'Runs', value: b.runs },
        { label: 'Average', value: b.average !== null ? fix(b.average) : null, hint: b.innings > 0 && b.average === null ? 'Never dismissed' : undefined },
        { label: 'Strike rate', value: fix(b.strike_rate, 1) },
        { label: 'Highest', value: b.innings ? `${b.highest}${b.highest_not_out ? '*' : ''}` : null },
        { label: 'Fours', value: b.fours },
        { label: 'Sixes', value: b.sixes },
        { label: 'Fifties', value: b.fifties },
        { label: 'Hundreds', value: b.hundreds },
      ]}
    />
  );
}

export function BowlingStats({ s }: { s: PlayerStats }) {
  const b = s.bowling;
  return (
    <StatGrid
      items={[
        { label: 'Wickets', value: b.wickets },
        { label: 'Overs', value: oversText(b.balls) },
        { label: 'Economy', value: fix(b.economy) },
        { label: 'Average', value: fix(b.average) },
        { label: 'Strike rate', value: fix(b.strike_rate, 1) },
        { label: 'Best figures', value: b.best ? `${b.best.wickets}/${b.best.runs}` : null },
        { label: 'Maidens', value: b.maidens },
      ]}
    />
  );
}

export function FieldingStats({ s }: { s: PlayerStats }) {
  const f = s.fielding;
  return (
    <StatGrid
      items={[
        { label: 'Dismissals', value: f.catches + f.stumpings + f.run_outs },
        { label: 'Catches', value: f.catches },
        { label: 'Stumpings', value: f.stumpings },
        { label: 'Run-outs', value: f.run_outs },
      ]}
    />
  );
}

const opponent = (r: RecentPerformance) => (r.side === 'a' ? r.team_b_name : r.team_a_name);

/** Last ten matches, oldest first. All-rounders get both charts, on separate scales. */
export function FormCharts({ recent, role }: { recent: RecentPerformance[]; role: Role }) {
  const { c } = useTheme();
  const rows = [...recent].reverse();
  const bat = rows.filter((r) => r.runs !== null);
  const bowl = rows.filter((r) => r.wickets !== null);
  const showBat = role !== 'bowler' && bat.length > 0;
  const showBowl = (role === 'bowler' || role === 'all_rounder') && bowl.length > 0;
  if (!showBat && !showBowl) return null;
  const label = (r: RecentPerformance) => new Date(r.completed_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return (
    <View className="gap-3">
      {showBat ? (
        <Card>
          <BarChart
            title="Runs per match"
            color={c.seriesA}
            bars={bat.map((r) => ({ key: r.match_id, label: label(r), value: Number(r.runs), detail: `${r.runs}${r.not_out ? '*' : ''} off ${r.balls} v ${opponent(r)}, ${formatDay(r.completed_at)}` }))}
          />
        </Card>
      ) : null}
      {showBowl ? (
        <Card>
          <BarChart
            title="Wickets per match"
            color={c.seriesA}
            bars={bowl.map((r) => ({ key: r.match_id, label: label(r), value: Number(r.wickets), detail: `${r.wickets}/${r.conceded} in ${oversText(Number(r.balls_bowled))} overs v ${opponent(r)}, ${formatDay(r.completed_at)}` }))}
          />
        </Card>
      ) : null}
    </View>
  );
}

export function RecentPerformances({ recent }: { recent: RecentPerformance[] }) {
  if (!recent.length) return <T tone="muted">Performances appear here after a completed match.</T>;
  return (
    <Card className="py-1">
      {recent.map((r, i) => {
        const parts = [
          r.runs !== null ? `${r.runs}${r.not_out ? '*' : ''} (${r.balls})` : null,
          r.wickets !== null ? `${r.wickets}/${r.conceded}` : null,
          r.dismissals ? `${r.dismissals} in the field` : null,
        ].filter(Boolean);
        return (
          <Row
            key={r.match_id}
            first={i === 0}
            title={`v ${opponent(r)}`}
            subtitle={`${formatDay(r.completed_at)}. ${r.result_text ?? ''}`}
            right={<T variant="heading" numberOfLines={2} className="max-w-[45%] text-right">{parts.join(', ') || 'Did not bat'}</T>}
            onPress={() => router.push({ pathname: '/match/[id]', params: { id: r.match_id } })}
          />
        );
      })}
    </Card>
  );
}

export function achievements(s: PlayerStats): { title: string; text: string }[] {
  const out: { title: string; text: string }[] = [];
  const times = (n: number) => (n === 1 ? 'Once' : `${n} times`);
  const best = (values: number[], n: number) => [...values].reverse().find((v) => n >= v);
  if (s.batting.hundreds) out.push({ title: 'Century', text: times(s.batting.hundreds) });
  if (s.batting.fifties) out.push({ title: 'Half-century', text: times(s.batting.fifties) });
  if (s.bowling.five_wickets) out.push({ title: 'Five-wicket haul', text: times(s.bowling.five_wickets) });
  if (s.bowling.three_wickets) out.push({ title: 'Three wickets in a match', text: times(s.bowling.three_wickets) });
  if (s.player_of_match) out.push({ title: 'Player of the Match', text: times(s.player_of_match) });
  const runs = best([100, 250, 500, 1000, 2500, 5000, 10000], s.batting.runs);
  if (runs) out.push({ title: `${runs.toLocaleString()} career runs`, text: `${s.batting.runs.toLocaleString()} so far` });
  const wickets = best([10, 25, 50, 100, 250, 500], s.bowling.wickets);
  if (wickets) out.push({ title: `${wickets} career wickets`, text: `${s.bowling.wickets} so far` });
  const caps = best([10, 25, 50, 100, 250], s.matches);
  if (caps) out.push({ title: `${caps} matches`, text: `${s.matches} played` });
  return out;
}

export function Achievements({ s }: { s: PlayerStats }) {
  const list = achievements(s);
  if (!list.length) return <T tone="muted">Your first fifty, three-wicket spell or 100 career runs will show up here.</T>;
  return (
    <Card className="py-1">
      {list.map((a, i) => <Row key={a.title} first={i === 0} left={<Award size={22} color={ACCENT} />} title={a.title} subtitle={a.text} />)}
    </Card>
  );
}
