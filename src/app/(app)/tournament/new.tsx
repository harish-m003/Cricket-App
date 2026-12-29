import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Choice, Field } from '@/components/ui/fields';
import { ImageField } from '@/components/ui/image-field';
import { goBack, Screen } from '@/components/ui/screen';
import { SkeletonList } from '@/components/ui/states';
import type { TournamentFormat } from '@/domain/fixtures';
import { TOURNAMENT_FORMAT } from '@/domain/tournament-format';
import { useAction, useTournament } from '@/hooks/queries';
import { parseDay, toDay } from '@/lib/dates';
import { newId } from '@/lib/id';
import { tournamentApi } from '@/services/api';
import { removeImage, resolveImage } from '@/services/media';
import type { Tournament } from '@/services/types';
import { useSession } from '@/store/session';
import { toast } from '@/store/ui';

/** Creates a tournament, or edits one when opened with ?edit=<id>. */
export default function TournamentFormScreen() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const q = useTournament(edit ?? '');
  if (edit && !q.data) return <Screen title="Edit tournament"><SkeletonList /></Screen>;
  return <TournamentForm current={q.data?.tournament} />;
}

const inRange = (t: string, lo: number, hi: number) => /^\d+$/.test(t) && Number(t) >= lo && Number(t) <= hi;

function TournamentForm({ current }: { current?: Tournament }) {
  const profile = useSession((s) => s.profile!);
  const [id] = useState(() => current?.id ?? newId());
  const [name, setName] = useState(current?.name ?? '');
  const [logo, setLogo] = useState(current?.logo_url ?? null);
  const [organizer, setOrganizer] = useState(current?.organizer_name ?? profile.full_name);
  const [venue, setVenue] = useState(current?.venue ?? '');
  const [start, setStart] = useState(() => (current ? parseDay(current.start_date) : new Date()));
  const [end, setEnd] = useState(() => (current ? parseDay(current.end_date) : new Date(Date.now() + 13 * 86400000)));
  const [teams, setTeams] = useState('8');
  const [overs, setOvers] = useState('20');
  const [size, setSize] = useState('11');
  const [format, setFormat] = useState<TournamentFormat>('league');
  const [legs, setLegs] = useState(1);
  const [qualifiers, setQualifiers] = useState(4);
  const [rules, setRules] = useState(current?.rules ?? '');
  const [checked, setChecked] = useState(false);
  const errors = {
    name: name.trim().length < 3 ? 'Enter a name with at least 3 letters.' : null,
    organizer: organizer.trim().length < 2 ? 'Enter the organiser’s name.' : null,
    end: toDay(end) < toDay(start) ? 'The end date is before the start date.' : null,
    teams: current || inRange(teams, 2, 32) ? null : 'Choose between 2 and 32 teams.',
    overs: current || inRange(overs, 1, 50) ? null : 'Choose between 1 and 50 overs.',
    size: current || inRange(size, 2, 11) ? null : 'Choose between 2 and 11 players.',
    qualifiers: !current && format === 'league_knockout' && Number(teams) < qualifiers ? 'There are fewer teams than knockout places.' : null,
  };
  const show = (k: keyof typeof errors) => (checked ? errors[k] : null);
  const save = useAction(
    async () => {
      const basics = {
        name: name.trim(), logo_url: await resolveImage(logo, 'tournaments'), organizer_name: organizer.trim(), venue: venue.trim() || null,
        start_date: toDay(start), end_date: toDay(end), rules: rules.trim() || null,
      };
      if (current) {
        await tournamentApi.update(id, basics);
        if (basics.logo_url !== current.logo_url) await removeImage(current.logo_url);
      } else await tournamentApi.create(id, profile.id, { ...basics, team_count: Number(teams), overs: Number(overs), players_per_side: Number(size), format, legs, qualifiers });
    },
    {
      success: current ? 'Tournament saved' : 'Tournament created', refresh: ['tournaments', 'tournament'],
      onDone: () => (current ? goBack() : router.replace({ pathname: '/tournament/[id]', params: { id } })),
    },
  );
  const submit = () => {
    setChecked(true);
    if (Object.values(errors).some(Boolean)) return toast('Check the highlighted fields', 'error');
    save.mutate();
  };
  const digits = (set: (t: string) => void) => (t: string) => set(t.replace(/\D/g, '').slice(0, 2));
  return (
    <Screen title={current ? 'Edit tournament' : 'New tournament'} maxWidth={720} footer={<Button label={current ? 'Save changes' : 'Create tournament'} loading={save.isPending} onPress={submit} />}>
      <View className="gap-5">
        <ImageField label="tournament logo" square name={name} value={logo} onChange={setLogo} />
        <Field label="Tournament name" value={name} onChangeText={setName} maxLength={60} autoCapitalize="words" error={show('name')} />
        <Field label="Organiser" value={organizer} onChangeText={setOrganizer} maxLength={60} autoCapitalize="words" error={show('organizer')} />
        <Field label="Venue (optional)" value={venue} onChangeText={setVenue} maxLength={100} autoCapitalize="words" />
        <View className="flex-row flex-wrap gap-3">
          <View className="min-w-[150px] flex-1"><DateField label="Start date" mode="date" value={start} onChange={(d) => { setStart(d); if (d > end) setEnd(d); }} /></View>
          <View className="min-w-[150px] flex-1"><DateField label="End date" mode="date" value={end} min={start} onChange={setEnd} error={errors.end} /></View>
        </View>
        {current ? null : (
          <>
            <Choice label="Format" options={(Object.keys(TOURNAMENT_FORMAT) as TournamentFormat[]).map((value) => ({ value, label: TOURNAMENT_FORMAT[value].label }))} value={format} onChange={setFormat} hint={TOURNAMENT_FORMAT[format].hint} />
            {format === 'league' || format === 'league_knockout' ? <Choice label="Each pair of teams meets" options={[{ value: 1, label: 'Once' }, { value: 2, label: 'Twice' }]} value={legs} onChange={setLegs} /> : null}
            {format === 'league_knockout' ? <Choice label="Teams that reach the knockouts" options={[{ value: 2, label: '2 (final only)' }, { value: 4, label: '4 (semi-finals)' }, { value: 8, label: '8 (quarter-finals)' }]} value={qualifiers} onChange={setQualifiers} error={show('qualifiers')} /> : null}
            <View className="flex-row flex-wrap gap-3">
              <View className="min-w-[100px] flex-1"><Field label="Teams" value={teams} onChangeText={digits(setTeams)} keyboardType="number-pad" error={show('teams')} /></View>
              <View className="min-w-[100px] flex-1"><Field label="Overs" value={overs} onChangeText={digits(setOvers)} keyboardType="number-pad" error={show('overs')} /></View>
              <View className="min-w-[100px] flex-1"><Field label="Players a side" value={size} onChangeText={digits(setSize)} keyboardType="number-pad" error={show('size')} /></View>
            </View>
          </>
        )}
        <Field label="Rules (optional)" value={rules} onChangeText={setRules} maxLength={4000} multiline placeholder="Playing conditions, ball type, tie-breaks" />
      </View>
    </Screen>
  );
}
