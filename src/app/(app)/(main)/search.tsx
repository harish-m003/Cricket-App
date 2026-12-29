import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { SearchResults } from '@/components/pickers';
import { BellButton } from '@/components/shell/bell';
import { Button } from '@/components/ui/button';
import { Row } from '@/components/ui/card';
import { Choice } from '@/components/ui/fields';
import { Search } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { SearchBar } from '@/components/ui/search-bar';
import { Sheet } from '@/components/ui/sheet';
import { Empty } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { useAction, useMyTeams } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import { errorText } from '@/lib/errors';
import { teamApi } from '@/services/api';
import type { SearchHit, SearchKind } from '@/services/types';

const KINDS = { all: ['player', 'team', 'tournament'], player: ['player'], team: ['team'], tournament: ['tournament'] } satisfies Record<string, SearchKind[]>;

function AddToTeam({ hit, onClose }: { hit: SearchHit; onClose: () => void }) {
  const teams = (useMyTeams().data ?? []).filter((t) => t.can_manage);
  const add = useAction((teamId: string) => teamApi.addPlayer(teamId, { playerId: hit.id }, 'reserve'), { refresh: ['team', 'teams'], success: `${hit.name} added to the reserves`, quiet: true, onDone: onClose });
  return (
    <Sheet open onClose={onClose} title={`Add ${hit.name} to`}>
      {add.isError ? <T variant="small" tone="ball">{errorText(add.error)}</T> : null}
      <View>
        {teams.map((t, i) => <Row key={t.id} first={i === 0} title={t.name} subtitle={t.code} onPress={() => !add.isPending && add.mutate(t.id)} />)}
        {teams.length ? null : <T tone="muted">Create a team first, then add players to it.</T>}
      </View>
    </Sheet>
  );
}

export default function SearchScreen() {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<keyof typeof KINDS>('all');
  const [adding, setAdding] = useState<SearchHit | null>(null);
  const { gutter } = useLayout();
  const open = (h: SearchHit) =>
    router.push({ pathname: h.kind === 'player' ? '/player/[id]' : h.kind === 'team' ? '/team/[id]' : '/tournament/[id]', params: { id: h.id } });
  return (
    <Screen main scroll={false} title="Search" right={<BellButton />}>
      <View className="w-full max-w-[820px] flex-1 gap-3 self-center pt-1" style={{ paddingHorizontal: gutter }}>
        <SearchBar value={text} onChange={setText} placeholder="Name or ID" />
        <Choice options={[{ value: 'all', label: 'All' }, { value: 'player', label: 'Players' }, { value: 'team', label: 'Teams' }, { value: 'tournament', label: 'Tournaments' }]} value={kind} onChange={setKind} />
        <SearchResults
          text={text} kinds={KINDS[kind]} onPick={open}
          renderAction={(h) => (h.kind === 'player' ? <Button compact kind="secondary" label="Add" accessibilityLabel={`Add ${h.name} to a team`} onPress={() => setAdding(h)} /> : undefined)}
          idle={<Empty icon={Search} title="Find players, teams and tournaments" text="Search by name, or paste an ID that starts with PL, TM or TR." />}
        />
      </View>
      {adding ? <AddToTeam hit={adding} onClose={() => setAdding(null)} /> : null}
    </Screen>
  );
}
