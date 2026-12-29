import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';

import { BarChart } from '@/components/charts/bar-chart';
import { WormChart } from '@/components/charts/worm-chart';
import { Card, Section } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Choice } from '@/components/ui/fields';
import { FileText } from '@/components/ui/icons';
import { Empty } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { commentary, dismissalText, nameLookup, oversText, rate, strikeRate, teamName } from '@/domain/cricket-format';
import { reduceInnings } from '@/domain/scoring';
import type { Innings, MatchBundle } from '@/domain/types';
import { useTheme } from '@/lib/theme';

export const inningsTitle = (b: MatchBundle, i: Innings) => {
  const team = teamName(b.match, i.batting_side);
  return i.is_super_over ? `${team}, Super Over${i.number > 4 ? ` ${Math.ceil((i.number - 2) / 2)}` : ''}` : team;
};
const stateOf = (b: MatchBundle, i: Innings) => reduceInnings(i, b.players, b.match.players_per_side);

function InningsCard({ bundle, innings }: { bundle: MatchBundle; innings: Innings }) {
  const s = stateOf(bundle, innings);
  const name = nameLookup(bundle.players);
  const player = (id: string) => bundle.players.find((p) => p.id === id);
  const open = (id: string) => {
    const pid = player(id)?.player_id;
    if (pid) router.push({ pathname: '/player/[id]', params: { id: pid } });
  };
  const yet = bundle.players.filter((p) => p.side === innings.batting_side && p.is_playing && !s.batters.some((b) => b.id === p.id));
  const x = s.extras;
  return (
    <Section title={`${inningsTitle(bundle, innings)}: ${s.runs}/${s.wickets} (${oversText(s.legalBalls)} ov)`}>
      <Card className="gap-1">
        <DataTable
          head="Batting" rows={s.batters} rowKey={(b) => b.id} onRow={(b) => open(b.id)}
          first={(b) => (
            <>
              <T variant="strong" numberOfLines={3}>{name(b.id)}{player(b.id)?.is_captain ? ' (c)' : ''}{player(b.id)?.is_keeper ? ' (wk)' : ''}</T>
              <T variant="small" tone="muted" numberOfLines={2}>{dismissalText(b, name, b.id === s.strikerId || b.id === s.nonStrikerId ? innings.status === 'live' : false)}</T>
            </>
          )}
          columns={[
            { key: 'r', title: 'R', width: 40, strong: true, value: (b) => b.runs }, { key: 'b', title: 'B', width: 40, value: (b) => b.balls },
            { key: '4', title: '4s', width: 34, value: (b) => b.fours }, { key: '6', title: '6s', width: 34, value: (b) => b.sixes },
            { key: 'sr', title: 'SR', width: 58, value: (b) => strikeRate(b.runs, b.balls) },
          ]}
        />
        <View className="flex-row justify-between gap-3 py-2">
          <T variant="small" className="shrink">Extras <T variant="small" tone="muted">(wd {x.wides}, nb {x.noballs}, b {x.byes}, lb {x.legbyes})</T></T>
          <T variant="strong">{x.total}</T>
        </View>
        {yet.length ? <T variant="small" tone="muted">{innings.status === 'live' ? 'Yet to bat' : 'Did not bat'}: {yet.map((p) => p.name).join(', ')}</T> : null}
      </Card>
      <Card>
        <DataTable
          head="Bowling" rows={s.bowlers} rowKey={(b) => b.id} onRow={(b) => open(b.id)}
          first={(b) => <T variant="strong" numberOfLines={3}>{name(b.id)}</T>}
          columns={[
            { key: 'o', title: 'O', width: 44, value: (b) => oversText(b.balls) }, { key: 'm', title: 'M', width: 30, value: (b) => b.maidens },
            { key: 'r', title: 'R', width: 40, value: (b) => b.runs }, { key: 'w', title: 'W', width: 30, strong: true, value: (b) => b.wickets },
            { key: 'e', title: 'Econ', width: 56, value: (b) => rate(b.runs, b.balls) },
          ]}
        />
      </Card>
      {s.fallOfWickets.length ? (
        <Card className="gap-1">
          <T variant="strong">Fall of wickets</T>
          <T variant="small" tone="muted">{s.fallOfWickets.map((f) => `${f.wicket}-${f.runs} (${name(f.batterId)}, ${oversText(f.balls)})`).join(', ')}</T>
        </Card>
      ) : null}
      {s.partnerships.some((p) => p.balls || p.runs) ? (
        <Card>
          <DataTable
            head="Partnerships" rows={s.partnerships} rowKey={(p) => `${p.wicket}${p.batters.join()}`}
            first={(p) => <T variant="small" numberOfLines={4}>{name(p.batters[0])} and {name(p.batters[1])}{p.unbroken ? ' (unbroken)' : ''}</T>}
            columns={[{ key: 'w', title: 'Wkt', width: 40, value: (p) => p.wicket }, { key: 'r', title: 'Runs', width: 50, strong: true, value: (p) => p.runs }, { key: 'b', title: 'Balls', width: 46, value: (p) => p.balls }]}
          />
        </Card>
      ) : null}
    </Section>
  );
}

const Nothing = () => <Empty icon={FileText} title="Nothing here yet" text="This fills in once the match starts." />;

export function Scorecard({ bundle }: { bundle: MatchBundle }) {
  if (!bundle.innings.length) return <Nothing />;
  return <>{[...bundle.innings].reverse().map((i) => <InningsCard key={i.id} bundle={bundle} innings={i} />)}</>;
}

export function MatchCharts({ bundle }: { bundle: MatchBundle }) {
  const { c } = useTheme();
  const main = bundle.innings.filter((i) => !i.is_super_over);
  if (!main.length) return <Nothing />;
  const list = main.map((i) => ({ innings: i, name: teamName(bundle.match, i.batting_side), state: stateOf(bundle, i) }));
  const name = nameLookup(bundle.players);
  return (
    <>
      <Card><WormChart innings={list} maxOvers={bundle.match.overs} /></Card>
      {list.map(({ innings, name: team, state }, k) => (
        <Card key={innings.id}>
          <BarChart
            title={`${team}: runs in each over`} color={k === 0 ? c.seriesA : c.seriesB} summary="Dots are wickets. Tap an over for details."
            bars={state.overs.map((o) => ({ key: String(o.number), label: String(o.number + 1), value: o.runs, marker: o.wickets, detail: `Over ${o.number + 1}, ${name(o.bowlerId)}: ${o.runs} runs, ${o.wickets} wickets` }))}
          />
        </Card>
      ))}
    </>
  );
}

const TONE = { wicket: ['bg-wicket', 'cream'], boundary: ['bg-pitch', 'onPitch'], extra: ['bg-accent/30', 'gold'], normal: ['bg-raised', 'ink'], info: ['bg-transparent', 'muted'] } as const;

/** Ball by ball, latest first. A long innings has 300+ rows, so this is a virtual list. */
export function Commentary({ bundle, gutter }: { bundle: MatchBundle; gutter: number }) {
  const [picked, setPicked] = useState<string | null>(null);
  const innings = bundle.innings.find((i) => i.id === picked) ?? bundle.innings.at(-1);
  if (!innings) return <Nothing />;
  const lines = commentary(stateOf(bundle, innings), innings.events, nameLookup(bundle.players));
  return (
    <FlatList
      data={lines} keyExtractor={(l) => l.id} initialNumToRender={14}
      contentContainerStyle={{ paddingHorizontal: gutter, paddingVertical: 12, paddingBottom: 48, width: '100%', maxWidth: 960, alignSelf: 'center' }}
      ListHeaderComponent={bundle.innings.length > 1 ? <View className="pb-3"><Choice options={bundle.innings.map((i) => ({ value: i.id, label: inningsTitle(bundle, i) }))} value={innings.id} onChange={setPicked} /></View> : undefined}
      ListEmptyComponent={<Empty title="No balls bowled yet" />}
      renderItem={({ item: l }) => l.tone === 'info' ? (
        <T variant="small" tone="muted" className="border-b border-line/60 py-3 pl-[104px]">{l.title}</T>
      ) : (
        <View className="flex-row items-center gap-3 border-b border-line/60 py-3">
          <T variant="heading" tone="muted" className="w-[52px]">{l.over}</T>
          <View className={`h-9 min-w-[36px] items-center justify-center rounded-full px-1.5 ${TONE[l.tone][0]}`}><T variant="label" tone={TONE[l.tone][1]} maxFontSizeMultiplier={1.1}>{l.label}</T></View>
          <View className="min-w-0 flex-1">
            <T variant="small" tone="muted" numberOfLines={2}>{l.title}</T>
            <T variant={l.tone === 'normal' ? 'body' : 'strong'}>{l.text}</T>
          </View>
        </View>
      )}
    />
  );
}
