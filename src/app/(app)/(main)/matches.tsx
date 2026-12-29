import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { MatchList } from '@/components/match/match-list';
import { BellButton } from '@/components/shell/bell';
import { IconButton } from '@/components/ui/button';
import { Choice, Tabs } from '@/components/ui/fields';
import { Plus } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { SearchBar } from '@/components/ui/search-bar';
import type { MatchStatus, MatchType } from '@/domain/types';
import { useDebounced } from '@/hooks/use-debounced';
import { useLayout } from '@/hooks/use-layout';

const TABS = {
  live: { label: 'Live', status: ['live', 'paused'], title: 'Nothing live right now', text: 'Matches in progress appear here as soon as the first ball is bowled.' },
  upcoming: { label: 'Upcoming', status: ['upcoming'], title: 'No upcoming matches', text: 'Set up a match and it will wait here until the toss.' },
  completed: { label: 'Completed', status: ['completed'], title: 'No completed matches', text: 'Finished matches and their scorecards are kept here.' },
  cancelled: { label: 'Cancelled', status: ['cancelled'], title: 'No cancelled matches', text: 'Matches that were called off are listed here.' },
} satisfies Record<string, { label: string; status: MatchStatus[]; title: string; text: string }>;
type Tab = keyof typeof TABS;

export default function MatchesScreen() {
  const [tab, setTab] = useState<Tab>('upcoming');
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [type, setType] = useState<MatchType | 'any'>('any');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const { gutter } = useLayout();
  const t = TABS[tab];
  const filtered = !!query || type !== 'any';
  return (
    <Screen
      main scroll={false} title="Matches"
      right={<><IconButton icon={Plus} label="New match" onPress={() => router.push('/match/new')} /><BellButton /></>}
      top={
        <>
          <Tabs options={(Object.keys(TABS) as Tab[]).map((value) => ({ value, label: TABS[value].label }))} value={tab} onChange={setTab} />
          <View className="w-full max-w-[1200px] gap-2 self-center pt-3" style={{ paddingHorizontal: gutter }}>
            <SearchBar value={text} onChange={setText} placeholder="Team, venue or Match ID" />
            <View className="flex-row flex-wrap gap-x-4 gap-y-2">
              <Choice options={[{ value: 'mine', label: 'Mine' }, { value: 'all', label: 'Everyone' }]} value={scope} onChange={setScope} />
              <Choice options={[{ value: 'any', label: 'All types' }, { value: 'friendly', label: 'Friendly' }, { value: 'practice', label: 'Practice' }, { value: 'tournament', label: 'Tournament' }]} value={type} onChange={setType} />
            </View>
          </View>
        </>
      }
    >
      <MatchList
        filter={{ scope, status: [...t.status], type: type === 'any' ? undefined : type, query: query || undefined }}
        empty={filtered ? { title: 'No matches found', text: 'Try a different name or remove a filter.' } : { title: t.title, text: t.text, action: tab === 'upcoming' ? { label: 'Create a match', onPress: () => router.push('/match/new') } : undefined }}
      />
    </Screen>
  );
}
