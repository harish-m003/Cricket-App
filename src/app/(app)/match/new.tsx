import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { playingCount, SquadEditor, squadFromTeam, withKeeper } from '@/components/match/squad-editor';
import { TeamPicker } from '@/components/pickers';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, Row, Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { Choice, Field } from '@/components/ui/fields';
import { Users } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Empty, ErrorState, SkeletonList } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { FORMAT_LABEL, FORMAT_OVERS, oversLabel } from '@/domain/cricket-format';
import type { MatchFormat, MatchType } from '@/domain/types';
import { useAction, useMyTeams, useTeam, useTournament } from '@/hooks/queries';
import { newId } from '@/lib/id';
import { matchApi } from '@/services/api';
import type { SquadPlayer } from '@/services/types';
import { toast } from '@/store/ui';

const FORMATS = (Object.keys(FORMAT_LABEL) as MatchFormat[]).map((value) => ({ value, label: value === 'custom' ? 'Custom overs' : FORMAT_LABEL[value] }));
const clampInt = (t: string, max: number) => t.replace(/\D/g, '').slice(0, String(max).length);

export default function NewMatch() {
  const params = useLocalSearchParams<{ team?: string; fixture?: string; tournament?: string }>();
  return params.fixture && params.tournament ? <FixtureMatch tournamentId={params.tournament} fixtureId={params.fixture} /> : <TeamMatch initialTeam={params.team} />;
}

function useCreate() {
  const [id] = useState(newId);
  return {
    id,
    create: useAction(matchApi.create, {
      refresh: ['matches', 'tournament'],
      onDone: (matchId) => router.replace({ pathname: '/match/[id]', params: { id: matchId } }),
    }),
  };
}

function When({ at, setAt, venue, setVenue }: { at: Date; setAt: (d: Date) => void; venue: string; setVenue: (t: string) => void }) {
  return (
    <Section title="Where and when">
      <Field label="Venue" value={venue} onChangeText={setVenue} maxLength={100} placeholder="Ground or park" autoCapitalize="words" />
      <View className="flex-row flex-wrap gap-3">
        <View className="min-w-[150px] flex-1"><DateField label="Date" mode="date" value={at} onChange={setAt} /></View>
        <View className="min-w-[130px] flex-1"><DateField label="Start time" mode="time" value={at} onChange={setAt} /></View>
      </View>
    </Section>
  );
}

function TeamMatch({ initialTeam }: { initialTeam?: string }) {
  const teams = useMyTeams();
  const mine = teams.data?.filter((t) => t.can_manage) ?? [];
  const [teamId, setTeamId] = useState<string | null>(initialTeam ?? null);
  const [opponent, setOpponent] = useState<{ id: string | null; name: string; logo: string | null } | null>(null);
  const [picking, setPicking] = useState(false);
  const [type, setType] = useState<MatchType>('friendly');
  const [format, setFormat] = useState<MatchFormat>('t20');
  const [overs, setOvers] = useState('8');
  const [size, setSize] = useState('11');
  const [venue, setVenue] = useState('');
  const [at, setAt] = useState(() => { const d = new Date(Date.now() + 3600_000); d.setMinutes(0, 0, 0); return d; });
  // Null means "still the team's own squad"; a list means the user has changed it for this match.
  const [editA, setEditA] = useState<SquadPlayer[] | null>(null);
  const [editB, setEditB] = useState<SquadPlayer[] | null>(null);
  const { id, create } = useCreate();

  const custom = format === 'custom';
  const perSide = custom ? Math.min(11, Number(size) || 0) : 11;
  const oversN = custom ? Number(overs) || 0 : FORMAT_OVERS[format];
  const a = useTeam(teamId ?? '');
  const b = useTeam(opponent?.id ?? '');
  const squadA = editA ?? (a.data ? squadFromTeam(a.data, perSide) : []);
  const squadB = editB ?? (b.data ? squadFromTeam(b.data, perSide) : []);
  const oversError = custom && (oversN < 1 || oversN > 50) ? 'Choose between 1 and 50 overs.' : null;
  const sizeError = custom && (perSide < 2 || Number(size) > 11) ? 'Choose between 2 and 11 players.' : null;

  if (teams.isError && !teams.data) return <Screen title="New match"><ErrorState error={teams.error} onRetry={() => void teams.refetch()} /></Screen>;
  if (!teams.data) return <Screen title="New match"><SkeletonList /></Screen>;
  if (!mine.length) {
    return (
      <Screen title="New match">
        <Empty icon={Users} title="Create a team first" text="Every match starts with one of your own teams." action={{ label: 'Create a team', onPress: () => router.replace({ pathname: '/teams', params: { create: '1' } }) }} />
      </Screen>
    );
  }

  const submit = () => {
    if (!teamId || !a.data) return toast('Pick your team', 'error');
    if (!opponent) return toast('Pick an opponent', 'error');
    if (oversError || sizeError) return toast(oversError ?? sizeError!, 'error');
    if (playingCount(squadA) > perSide || playingCount(squadB) > perSide) return toast(`Only ${perSide} can play for each side`, 'error');
    const both = squadA.find((p) => p.player_id && squadB.some((q) => q.player_id === p.player_id));
    if (both) return toast(`${both.name} is in both teams. Remove them from one side.`, 'error');
    create.mutate({
      id, type, format, overs: oversN, players_per_side: perSide, venue: venue.trim(), scheduled_at: at.toISOString(),
      side_a: { team_id: teamId, name: a.data.name, players: withKeeper(squadA) },
      side_b: { team_id: opponent.id, name: opponent.name, players: withKeeper(squadB) },
    });
  };
  return (
    <Screen title="New match" maxWidth={720} footer={<Button label="Create match" loading={create.isPending} onPress={submit} />}>
      <Choice label="Your team" options={mine.map((t) => ({ value: t.id, label: t.name }))} value={teamId} onChange={(t) => { setTeamId(t); setEditA(null); if (opponent?.id === t) { setOpponent(null); setEditB(null); } }} />
      <View className="gap-1.5">
        <T variant="label">Opponent</T>
        <Card className="py-1">
          <Row first left={opponent ? <Avatar square name={opponent.name} uri={opponent.logo} size={40} /> : undefined} icon={Users} title={opponent?.name ?? 'Choose an opponent'} subtitle={opponent ? (opponent.id ? 'Registered team' : 'Unregistered team, for this match only') : 'Search by Team Name or Team ID, or type a new name'} onPress={() => setPicking(true)} />
        </Card>
      </View>
      <Choice label="Match type" options={[{ value: 'friendly', label: 'Friendly' }, { value: 'practice', label: 'Practice' }]} value={type} onChange={setType} hint="Tournament matches start from the tournament's fixtures." />
      <Choice label="Format" options={FORMATS} value={format} onChange={(f) => { setFormat(f); setEditA(null); }} />
      {custom ? (
        <View className="flex-row flex-wrap gap-3">
          <View className="min-w-[140px] flex-1"><Field label="Overs per side" value={overs} onChangeText={(t) => setOvers(clampInt(t, 50))} keyboardType="number-pad" error={oversError} /></View>
          <View className="min-w-[140px] flex-1"><Field label="Players per side" value={size} onChangeText={(t) => setSize(clampInt(t, 11))} keyboardType="number-pad" error={sizeError} /></View>
        </View>
      ) : null}
      <When at={at} setAt={setAt} venue={venue} setVenue={setVenue} />
      {teamId || opponent ? (
        <Section title="Playing sides">
          <T variant="small" tone="muted">Both sides need exactly {perSide || '–'} players before the toss. You can finish this later.</T>
          {teamId ? (a.data ? <SquadEditor team={a.data.name} players={squadA} onChange={setEditA} size={perSide} taken={squadB.map((p) => p.player_id)} /> : <SkeletonList rows={1} height={160} />) : null}
          {opponent ? (!opponent.id || b.data ? <SquadEditor team={opponent.name} players={squadB} onChange={setEditB} size={perSide} taken={squadA.map((p) => p.player_id)} /> : <SkeletonList rows={1} height={160} />) : null}
        </Section>
      ) : null}
      <TeamPicker
        open={picking} onClose={() => setPicking(false)} title="Choose an opponent" exclude={[teamId]}
        onPick={(h) => { setOpponent({ id: h.id, name: h.name, logo: h.image_url }); setEditB(null); setPicking(false); }}
        onManual={(name) => { setOpponent({ id: null, name, logo: null }); setEditB([]); setPicking(false); }}
      />
    </Screen>
  );
}

function FixtureMatch({ tournamentId, fixtureId }: { tournamentId: string; fixtureId: string }) {
  const q = useTournament(tournamentId);
  const { id, create } = useCreate();
  const [a, setA] = useState<SquadPlayer[] | null>(null);
  const [b, setB] = useState<SquadPlayer[] | null>(null);
  const [venue, setVenue] = useState<string | null>(null);
  const [at, setAt] = useState<Date | null>(null);
  const [now] = useState(() => new Date());
  const fixture = q.data?.fixtures.find((f) => f.id === fixtureId);
  const matchId = fixture?.match_id;
  useEffect(() => {
    if (matchId) router.replace({ pathname: '/match/[id]', params: { id: matchId } });
  }, [matchId]);
  if (!q.data) return <Screen title="Start fixture">{q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : <SkeletonList />}</Screen>;
  const { tournament: t, teams } = q.data;
  const home = teams.find((x) => x.id === fixture?.home_id);
  const away = teams.find((x) => x.id === fixture?.away_id);
  if (!fixture || !home || !away) return <Screen title="Start fixture"><Empty title="This fixture is not ready" text="Both teams need to be known before it can be played." /></Screen>;
  const initial = (ps: SquadPlayer[]) => ps.map((p, i) => ({ ...p, is_playing: i < t.players_per_side }));
  const sa = a ?? initial(home.players), sb = b ?? initial(away.players);
  const when = at ?? (fixture.scheduled_at ? new Date(fixture.scheduled_at) : now);
  const place = venue ?? fixture.venue ?? t.venue ?? '';
  const submit = () => create.mutate({
    id, fixture_id: fixture.id, type: 'tournament', format: 'custom', overs: t.overs, players_per_side: t.players_per_side, venue: place, scheduled_at: when.toISOString(),
    side_a: { team_id: home.team_id, name: home.name, players: withKeeper(sa) }, side_b: { team_id: away.team_id, name: away.name, players: withKeeper(sb) },
  });
  return (
    <Screen title={`${home.name} v ${away.name}`} maxWidth={720} footer={<Button label="Set up match" loading={create.isPending} onPress={submit} />}>
      <T tone="muted">{t.name}, {fixture.label}. {oversLabel(t.overs)}, {t.players_per_side} a side.</T>
      <When at={when} setAt={setAt} venue={place} setVenue={setVenue} />
      <Section title="Playing sides">
        <SquadEditor team={home.name} players={sa} onChange={setA} size={t.players_per_side} taken={sb.map((p) => p.player_id)} />
        <SquadEditor team={away.name} players={sb} onChange={setB} size={t.players_per_side} taken={sa.map((p) => p.player_id)} />
      </Section>
    </Screen>
  );
}
