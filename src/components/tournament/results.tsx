import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, Row, Section, StatGrid } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Choice } from '@/components/ui/fields';
import { Award, Share, Trophy } from '@/components/ui/icons';
import { Empty, QueryView } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { useLeaders } from '@/hooks/queries';
import { shareText } from '@/lib/share';
import { ACCENT } from '@/lib/theme';
import type { Leader, Standing, TournamentDetail } from '@/services/types';

const nrr = (n: number) => `${Number(n) > 0 ? '+' : ''}${Number(n).toFixed(3)}`;

export function resultsText(d: TournamentDetail): string {
  const name = (id: string | null) => d.teams.find((t) => t.id === id)?.name;
  const t = d.tournament;
  return [
    t.name, t.winner_id ? `Winner: ${name(t.winner_id)}` : null, t.runner_up_id ? `Runner-up: ${name(t.runner_up_id)}` : null,
    d.player_of_tournament ? `Player of the Tournament: ${d.player_of_tournament.name}` : null,
    ...(t.format === 'knockout' ? [] : ['', 'Points table', ...d.standings.map((s, i) => `${i + 1}. ${s.name}: ${s.points} pts, ${s.won}-${s.lost}, NRR ${nrr(s.nrr)}`)]),
    '', `Tournament ID: ${t.code}`,
  ].filter((x) => x !== null).join('\n');
}

export function PointsTable({ d }: { d: TournamentDetail }) {
  if (d.tournament.format === 'knockout') return <Empty icon={Trophy} title="No points table" text="This is a straight knockout, so results decide who goes through." />;
  if (!d.standings.length) return <Empty icon={Trophy} title="No teams yet" text="The table fills in once teams are accepted and matches are played." />;
  const q = d.tournament.format === 'league_knockout' ? Math.min(d.tournament.qualifiers, d.standings.length) : 0;
  return (
    <>
      <Card>
        <DataTable<Standing>
          head="Team" minFirst={156} rows={d.standings} rowKey={(s) => s.tournament_team_id}
          first={(s) => {
            const i = d.standings.indexOf(s);
            return (
              <View className="flex-row items-center gap-2">
                <T variant="label" tone={i < q ? 'pitch' : 'muted'} className="w-6">{i + 1}{i < q ? '*' : ''}</T>
                <T variant="strong" className="min-w-0 flex-1" numberOfLines={2}>{s.name}</T>
              </View>
            );
          }}
          columns={[
            // Points come first so they are visible without scrolling on a small phone
            { key: 'pts', title: 'Pts', width: 40, strong: true, value: (s) => s.points }, { key: 'p', title: 'P', width: 30, value: (s) => s.played }, { key: 'w', title: 'W', width: 30, value: (s) => s.won }, { key: 'l', title: 'L', width: 30, value: (s) => s.lost },
            { key: 't', title: 'T', width: 30, value: (s) => s.tied }, { key: 'n', title: 'NR', width: 34, value: (s) => s.no_result },
            { key: 'nrr', title: 'NRR', width: 70, value: (s) => nrr(s.nrr) },
          ]}
        />
      </Card>
      <T variant="small" tone="muted">Win 2 points, tie or no result 1. Teams level on points are split by Net Run Rate.{q ? ` The top ${q} (marked *) reach the knockouts.` : ''}</T>
      <Button compact kind="secondary" icon={Share} label="Share table" onPress={() => void shareText(resultsText(d), d.tournament.name)} />
    </>
  );
}

const avg = (l: Leader) => (l.outs ? l.runs / l.outs : l.runs);
const BOARDS = {
  runs: { label: 'Runs', sort: (a: Leader, b: Leader) => b.runs - a.runs, show: (l: Leader) => l.runs, value: (l: Leader) => String(l.runs) },
  wickets: { label: 'Wickets', sort: (a: Leader, b: Leader) => b.wickets - a.wickets || a.conceded - b.conceded, show: (l: Leader) => l.wickets, value: (l: Leader) => String(l.wickets) },
  average: { label: 'Batting average', sort: (a: Leader, b: Leader) => avg(b) - avg(a) || b.runs - a.runs, show: (l: Leader) => l.runs, value: (l: Leader) => `${avg(l).toFixed(1)}${l.outs ? '' : '*'}` },
  figures: { label: 'Best bowling', sort: (a: Leader, b: Leader) => b.best_wickets - a.best_wickets || a.best_runs - b.best_runs, show: (l: Leader) => l.best_wickets, value: (l: Leader) => `${l.best_wickets}/${l.best_runs}` },
  sixes: { label: 'Sixes', sort: (a: Leader, b: Leader) => b.sixes - a.sixes, show: (l: Leader) => l.sixes, value: (l: Leader) => String(l.sixes) },
  fours: { label: 'Fours', sort: (a: Leader, b: Leader) => b.fours - a.fours, show: (l: Leader) => l.fours, value: (l: Leader) => String(l.fours) },
  keeper: { label: 'Wicketkeeper', sort: (a: Leader, b: Leader) => b.keeper_dismissals - a.keeper_dismissals, show: (l: Leader) => l.keeper_dismissals, value: (l: Leader) => String(l.keeper_dismissals) },
} as const;
type Board = keyof typeof BOARDS;

export function Leaderboard({ id }: { id: string }) {
  const q = useLeaders(id);
  const [board, setBoard] = useState<Board>('runs');
  const b = BOARDS[board];
  return (
    <>
      <Choice options={(Object.keys(BOARDS) as Board[]).map((value) => ({ value, label: BOARDS[value].label }))} value={board} onChange={setBoard} />
      <QueryView query={q}>
        {(all) => {
          const rows = all.filter((l) => b.show(l) > 0).sort(b.sort).slice(0, 10);
          return rows.length ? (
            <>
              <Card className="py-1">
                {rows.map((l, i) => (
                  <Row
                    key={l.player_id} first={i === 0} title={l.name} subtitle={`${l.team_name}, ${l.matches} ${l.matches === 1 ? 'match' : 'matches'}`}
                    left={<View className="flex-row items-center gap-2"><T variant="heading" tone="muted" className="w-6">{i + 1}</T><Avatar name={l.name} uri={l.photo_url} size={38} /></View>}
                    right={<T variant="title">{b.value(l)}</T>} onPress={() => router.push({ pathname: '/player/[id]', params: { id: l.player_id } })}
                  />
                ))}
              </Card>
              {board === 'average' ? <T variant="small" tone="muted">* Not dismissed yet, so total runs are shown.</T> : null}
            </>
          ) : <Empty icon={Award} title="No entries yet" text="Leaders appear after the first completed match." />;
        }}
      </QueryView>
    </>
  );
}

/** Winner, runner-up and the rest of the roll of honour. */
export function Results({ d }: { d: TournamentDetail }) {
  const t = d.tournament;
  const leaders = useLeaders(t.id).data ?? [];
  const team = (id: string | null) => d.teams.find((x) => x.id === id);
  const winner = team(t.winner_id), runner = team(t.runner_up_id);
  const ko = d.fixtures.filter((f) => f.stage === 'knockout');
  const inStage = (label: string) => [...new Set(ko.filter((f) => f.label.startsWith(label)).flatMap((f) => [f.home_id, f.away_id]))].map((id) => team(id)?.name).filter(Boolean);
  const first = ko.length ? Math.min(...ko.map((f) => f.round)) : 0;
  const leagueDone = d.fixtures.some((f) => f.stage === 'league') && d.fixtures.every((f) => f.stage !== 'league' || f.status === 'completed');
  const lines = [
    ['Qualified', t.format === 'league_knockout' && leagueDone ? ko.filter((f) => f.round === first).flatMap((f) => [team(f.home_id)?.name, team(f.away_id)?.name]).filter(Boolean) : []],
    ['Semi-finalists', inStage('Semi')], ['Finalists', inStage('Final')],
  ] as [string, string[]][];
  const known = lines.filter(([, v]) => v.length);
  const done = d.fixtures.filter((f) => f.status === 'completed').length;
  const sum = (k: 'runs' | 'wickets' | 'sixes' | 'fours') => leaders.reduce((n, l) => n + Number(l[k]), 0);
  if (!winner && !known.length && !done) return null;
  return (
    <>
      {winner ? (
        <View className="items-center gap-2 rounded-2xl bg-field p-6">
          <Trophy size={36} color={ACCENT} />
          <Avatar square name={winner.name} uri={winner.logo_url} size={64} />
          <T variant="title" tone="cream" className="text-center">{winner.name}</T>
          <T variant="small" tone="creamMuted" className="text-center">Winner of {t.name}{runner ? `. ${runner.name} finished second.` : ''}</T>
          <Button compact kind="light" icon={Share} label="Share results" onPress={() => void shareText(resultsText(d), t.name)} className="mt-2" />
        </View>
      ) : null}
      {d.player_of_tournament ? (
        <Card onPress={() => router.push({ pathname: '/player/[id]', params: { id: d.player_of_tournament!.id } })} className="flex-row items-center gap-4">
          <Avatar name={d.player_of_tournament.name} uri={d.player_of_tournament.photo_url} size={52} />
          <View className="min-w-0 flex-1"><T variant="small" tone="muted">Player of the Tournament</T><T variant="heading" numberOfLines={1}>{d.player_of_tournament.name}</T></View>
          <Award size={24} color={ACCENT} />
        </Card>
      ) : null}
      {known.length ? <Card className="py-1">{known.map(([k, v], i) => <Row key={k} first={i === 0} title={k} subtitle={v.join(', ')} />)}</Card> : null}
      {done ? (
        <Section title="Tournament statistics">
          <StatGrid items={[{ label: 'Matches played', value: `${done}/${d.fixtures.length}` }, { label: 'Runs off the bat', value: sum('runs') }, { label: 'Bowlers’ wickets', value: sum('wickets') }, { label: 'Fours', value: sum('fours') }, { label: 'Sixes', value: sum('sixes') }]} />
        </Section>
      ) : null}
    </>
  );
}
