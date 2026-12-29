import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BellButton } from '@/components/shell/bell';
import { TournamentCard } from '@/components/tournament/tournament-card';
import { IconButton } from '@/components/ui/button';
import { Choice } from '@/components/ui/fields';
import { Plus, Trophy } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { SearchBar } from '@/components/ui/search-bar';
import { Empty, ErrorState, SkeletonList } from '@/components/ui/states';
import { useTournaments } from '@/hooks/queries';
import { useDebounced } from '@/hooks/use-debounced';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/lib/theme';
import type { TournamentStatus } from '@/services/types';

export default function TournamentsScreen() {
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [status, setStatus] = useState<TournamentStatus | 'any'>('any');
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const q = useTournaments(scope, status === 'any' ? null : [status], query);
  const { columns, gutter } = useLayout();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const create = () => router.push('/tournament/new');
  return (
    <Screen
      main scroll={false} title="Tournaments" right={<><IconButton icon={Plus} label="New tournament" onPress={create} /><BellButton /></>}
      top={
        <View className="w-full max-w-[1200px] gap-2 self-center pt-1" style={{ paddingHorizontal: gutter }}>
          <SearchBar value={text} onChange={setText} placeholder="Tournament name or ID" />
          <View className="flex-row flex-wrap gap-x-4 gap-y-2">
            <Choice options={[{ value: 'mine', label: 'Mine' }, { value: 'all', label: 'Everyone' }]} value={scope} onChange={setScope} />
            <Choice options={[{ value: 'any', label: 'All' }, { value: 'draft', label: 'Registration' }, { value: 'live', label: 'In progress' }, { value: 'completed', label: 'Completed' }]} value={status} onChange={setStatus} />
          </View>
        </View>
      }
    >
      <FlatList
        key={columns} numColumns={columns} data={q.data?.pages.flat() ?? []} keyExtractor={(t) => t.id} columnWrapperStyle={columns > 1 ? { gap: 12 } : undefined}
        contentContainerStyle={{ gap: 12, paddingHorizontal: gutter, paddingTop: 12, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 1200, alignSelf: 'center' }}
        renderItem={({ item }) => <View style={{ flex: 1, maxWidth: columns > 1 ? `${100 / columns}%` : undefined }}><TournamentCard t={item} /></View>}
        ListEmptyComponent={
          q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : q.isPending ? <SkeletonList rows={3} height={120} />
            : query || status !== 'any' ? <Empty icon={Trophy} title="No tournaments found" text="Try a different name or remove a filter." />
            : <Empty icon={Trophy} title={scope === 'mine' ? 'No tournaments yet' : 'No tournaments to show'} text="Organise one with your own teams, invited teams or both. They do not use up your three team places." action={{ label: 'Create a tournament', onPress: create }} />
        }
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={c.pitch} style={{ margin: 16 }} /> : undefined}
        onEndReachedThreshold={0.5} onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
        refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={c.pitch} colors={[c.pitch]} />}
      />
    </Screen>
  );
}
