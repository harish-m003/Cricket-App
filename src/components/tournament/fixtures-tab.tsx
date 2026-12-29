import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Badge, Card, Row, Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { Choice, Field } from '@/components/ui/fields';
import { Calendar, FileText, Pencil, Play, Plus, Trash, Trophy } from '@/components/ui/icons';
import { Sheet } from '@/components/ui/sheet';
import { Empty } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { oversText } from '@/domain/cricket-format';
import { generateFixtures, schedule } from '@/domain/fixtures';
import { useAction } from '@/hooks/queries';
import { errorText } from '@/lib/errors';
import { formatWhen, parseDay } from '@/lib/dates';
import { newId } from '@/lib/id';
import { tournamentApi } from '@/services/api';
import type { Fixture, TournamentDetail } from '@/services/types';
import { afterSheet, confirm } from '@/store/ui';

const REFRESH = ['tournament', 'tournaments', 'matches', 'leaders'];
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;

/** What to show in a bracket slot before the team is known. */
export function slotName(d: TournamentDetail, f: Fixture, slot: 'home' | 'away'): string {
  const team = d.teams.find((t) => t.id === f[`${slot}_id`]);
  if (team) return team.name;
  const seed = f[`${slot}_seed`];
  if (seed) return `${ordinal(seed)} in the table`;
  const from = d.fixtures.find((x) => x.next_fixture_id === f.id && x.next_slot === slot);
  return from ? `Winner of ${from.label}` : 'To be decided';
}

function FixtureCard({ d, f, onOpen }: { d: TournamentDetail; f: Fixture; onOpen: () => void }) {
  const line = (slot: 'home' | 'away') => {
    const m = f.match, a = slot === 'home';
    const runs = a ? m?.score_a : m?.score_b, w = a ? m?.wickets_a : m?.wickets_b, balls = a ? m?.balls_a : m?.balls_b;
    const known = !!f[`${slot}_id`];
    const lost = f.winner_id && f.winner_id !== f[`${slot}_id`];
    return (
      <View className={`flex-row items-center justify-between gap-3 ${lost ? 'opacity-60' : ''}`}>
        <T variant={known ? 'strong' : 'body'} tone={known ? 'ink' : 'muted'} className="min-w-0 flex-1" numberOfLines={1}>{slotName(d, f, slot)}</T>
        {runs !== null && runs !== undefined ? <T variant="heading">{runs}/{w} <T variant="caption" tone="muted">({oversText(balls ?? 0)})</T></T> : null}
      </View>
    );
  };
  const text = f.is_walkover ? `${d.teams.find((t) => t.id === f.winner_id)?.name ?? ''} awarded the match` : f.match?.result_text ?? [f.scheduled_at ? formatWhen(f.scheduled_at) : 'Time not set', f.venue].filter(Boolean).join(', ');
  return (
    <Card onPress={onOpen} label={`${f.label}: ${slotName(d, f, 'home')} v ${slotName(d, f, 'away')}. ${text}`} className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <T variant="small" tone="muted">{f.label}</T>
        {f.status === 'live' ? <Badge label="Live" tone="live" /> : f.match_id && f.status === 'upcoming' ? <Badge label="Set up" tone="info" /> : null}
      </View>
      {line('home')}
      {line('away')}
      <T variant="small" tone={f.status === 'completed' ? 'pitch' : 'muted'} numberOfLines={2}>{text}</T>
    </Card>
  );
}

function GenerateSheet({ d, onClose }: { d: TournamentDetail; onClose: () => void }) {
  const t = d.tournament;
  const teams = d.teams.filter((x) => x.status === 'accepted');
  const [first, setFirst] = useState(() => { const x = parseDay(t.start_date); x.setHours(9, 0, 0, 0); return x; });
  const [order, setOrder] = useState<'entry' | 'random'>('random');
  const save = useAction(
    () => {
      const ids = teams.map((x) => x.id);
      if (order === 'random') for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      const pad = (n: number) => String(n).padStart(2, '0');
      const list = generateFixtures(t.format, ids, { legs: t.legs, qualifiers: t.qualifiers }, newId);
      return tournamentApi.saveFixtures(t.id, schedule(list, { startDate: t.start_date, endDate: t.end_date, firstMatch: `${pad(first.getHours())}:${pad(first.getMinutes())}`, overs: t.overs }));
    },
    { refresh: REFRESH, success: 'Fixtures published', quiet: true, onDone: onClose },
  );
  const pending = d.teams.length - teams.length;
  return (
    <Sheet open onClose={onClose} title="Generate fixtures" footer={<>{save.isError ? <T variant="small" tone="ball">{errorText(save.error)}</T> : null}<Button label="Publish fixtures" loading={save.isPending} onPress={() => save.mutate()} /></>}>
      <T tone="muted">Fixtures for {teams.length} teams are spread evenly between the start and end dates. You can move any match afterwards.</T>
      {pending ? <T tone="ball">{pending} {pending === 1 ? 'team has' : 'teams have'} not been accepted yet and will be left out.</T> : null}
      <DateField label="First match each day" mode="time" value={first} onChange={setFirst} />
      <Choice label={t.format === 'knockout' ? 'Seeding' : 'Draw'} options={[{ value: 'random', label: 'Random' }, { value: 'entry', label: 'Order of entry' }]} value={order} onChange={setOrder} />
    </Sheet>
  );
}

function EditFixtureSheet({ d, f, onClose }: { d: TournamentDetail; f: Fixture | null; onClose: () => void }) {
  const t = d.tournament;
  const [id] = useState(() => f?.id ?? newId());
  const [home, setHome] = useState(f?.home_id ?? null);
  const [away, setAway] = useState(f?.away_id ?? null);
  const [at, setAt] = useState(() => { if (f?.scheduled_at) return new Date(f.scheduled_at); const x = parseDay(t.start_date); x.setHours(9, 0, 0, 0); return x; });
  const [venue, setVenue] = useState(f?.venue ?? t.venue ?? '');
  const save = useAction(() => tournamentApi.upsertFixture(t.id, { id, home_id: home ?? undefined, away_id: away ?? undefined, scheduled_at: at.toISOString(), venue }), { refresh: REFRESH, success: 'Fixture saved', quiet: true, onDone: onClose });
  const teams = d.teams.filter((x) => x.status === 'accepted').map((x) => ({ value: x.id, label: x.name }));
  const pairing = !f || f.stage === 'league';
  return (
    <Sheet open onClose={onClose} title={f ? f.label : 'Add a fixture'} footer={<>{save.isError ? <T variant="small" tone="ball">{errorText(save.error)}</T> : null}<Button label="Save fixture" loading={save.isPending} disabled={pairing && (!home || !away || home === away)} onPress={() => save.mutate()} /></>}>
      {pairing ? (
        <>
          <Choice label="First team" options={teams.map((x) => ({ ...x, disabled: x.value === away }))} value={home} onChange={setHome} />
          <Choice label="Second team" options={teams.map((x) => ({ ...x, disabled: x.value === home }))} value={away} onChange={setAway} />
        </>
      ) : <T tone="muted">Teams in the knockout rounds come from results, so only the time and venue can change.</T>}
      <DateField label="Date" mode="date" value={at} onChange={setAt} />
      <DateField label="Start time" mode="time" value={at} onChange={setAt} />
      <Field label="Venue" value={venue} onChangeText={setVenue} maxLength={100} />
    </Sheet>
  );
}

export function FixturesTab({ d }: { d: TournamentDetail }) {
  const t = d.tournament;
  const [filter, setFilter] = useState<'all' | Fixture['status']>('all');
  const [generating, setGenerating] = useState(false);
  const [editing, setEditing] = useState<Fixture | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [awarding, setAwarding] = useState(false);
  const remove = useAction((id: string) => tournamentApi.deleteFixture(id), { refresh: REFRESH, success: 'Fixture deleted' });
  const award = useAction((a: { id: string; winner: string }) => tournamentApi.award(a.id, a.winner), { refresh: REFRESH, success: 'Match awarded' });
  const accepted = d.teams.filter((x) => x.status === 'accepted').length;
  const started = d.fixtures.some((f) => f.match_id || f.status !== 'upcoming');
  const open = d.fixtures.find((f) => f.id === openId);
  const shown = d.fixtures.filter((f) => filter === 'all' || f.status === filter);
  const groups = [...new Map(shown.map((f) => [`${f.stage}${f.round}`, f])).values()];
  const toMatch = (id: string) => router.push({ pathname: '/match/[id]', params: { id } });
  const tap = (f: Fixture) => (f.match_id ? toMatch(f.match_id) : d.is_organizer && f.status === 'upcoming' ? setOpenId(f.id) : undefined);
  const close = () => { setOpenId(null); setAwarding(false); };
  const regenerate = async () => {
    if (await confirm({ title: 'Generate new fixtures?', message: 'The current schedule, including any changes you made, is replaced.', confirm: 'Replace schedule', danger: true })) setGenerating(true);
  };
  return (
    <>
      {d.is_organizer && t.status !== 'completed' ? (
        <View className="flex-row flex-wrap gap-2">
          {!started ? <Button compact icon={Calendar} kind={d.fixtures.length ? 'outline' : 'primary'} label={d.fixtures.length ? 'Regenerate' : 'Generate fixtures'} disabled={accepted < 2} onPress={() => (d.fixtures.length ? void regenerate() : setGenerating(true))} className="min-w-[150px] flex-1" /> : null}
          {t.format !== 'knockout' ? <Button compact kind="outline" icon={Plus} label="Add fixture" disabled={accepted < 2} onPress={() => setEditing('new')} className="min-w-[150px] flex-1" /> : null}
        </View>
      ) : null}
      {d.fixtures.length ? (
        <>
          <Choice options={[{ value: 'all', label: 'All' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'live', label: 'Live' }, { value: 'completed', label: 'Completed' }]} value={filter} onChange={setFilter} />
          {groups.map((g) => {
            const list = shown.filter((f) => f.stage === g.stage && f.round === g.round);
            return (
              <Section key={`${g.stage}${g.round}`} title={g.stage === 'league' ? `Round ${g.round}` : list[0].label.replace(/ \d+$|, match \d+$/, '') + (list.length > 1 ? 's' : '')}>
                <View className="flex-row flex-wrap gap-3">{list.map((f) => <View key={f.id} className="min-w-[270px] flex-1"><FixtureCard d={d} f={f} onOpen={() => tap(f)} /></View>)}</View>
              </Section>
            );
          })}
          {shown.length ? null : <Empty title="Nothing here" text="No fixtures with this status." />}
        </>
      ) : <Empty icon={Trophy} title="No fixtures yet" text={d.is_organizer ? (accepted < 2 ? 'Add at least two teams, then generate the schedule.' : 'Generate the full schedule, or add matches one at a time.') : 'The organiser has not published the schedule yet.'} />}

      <Sheet open={!!open} onClose={close} title={awarding ? 'Who gets the win?' : open?.label ?? ''}>
        {open && awarding ? (
          <View>
            {[open.home_id, open.away_id].map((x, i) => {
              const team = d.teams.find((y) => y.id === x);
              return team ? <Row key={team.id} first={i === 0} icon={Trophy} title={team.name} onPress={() => { close(); award.mutate({ id: open.id, winner: team.id }); }} /> : null;
            })}
          </View>
        ) : open ? (
          <>
            <T tone="muted">{slotName(d, open, 'home')} v {slotName(d, open, 'away')}</T>
            <View>
              {open.home_id && open.away_id ? <Row first icon={Play} title="Set up and start this match" onPress={() => { close(); router.push({ pathname: '/match/new', params: { fixture: open.id, tournament: t.id } }); }} /> : null}
              <Row first={!(open.home_id && open.away_id)} icon={Pencil} title="Change teams, time or venue" onPress={() => { const f = open; close(); afterSheet(() => setEditing(f)); }} />
              {open.home_id && open.away_id ? <Row icon={FileText} title="Award without playing" subtitle="For a walkover or forfeit" onPress={() => setAwarding(true)} /> : null}
              {open.stage === 'league' ? <Row icon={Trash} danger title="Delete fixture" onPress={async () => { const id = open.id; close(); if (await confirm({ title: 'Delete this fixture?', confirm: 'Delete fixture', danger: true })) remove.mutate(id); }} /> : null}
            </View>
          </>
        ) : null}
      </Sheet>
      {generating ? <GenerateSheet d={d} onClose={() => setGenerating(false)} /> : null}
      {editing ? <EditFixtureSheet d={d} f={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
