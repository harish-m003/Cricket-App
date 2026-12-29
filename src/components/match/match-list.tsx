import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Swords } from '@/components/ui/icons';
import { Empty, ErrorState, SkeletonList } from '@/components/ui/states';
import { useMatches } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/lib/theme';
import type { MatchFilter } from '@/services/api';

import { MatchCard } from './match-card';

/** Paged, refreshable match list. Two or three columns on wide screens. */
export function MatchList({ filter, empty, header }: { filter: MatchFilter; empty: { title: string; text: string; action?: { label: string; onPress: () => void } }; header?: ReactElement }) {
  const q = useMatches(filter);
  const { columns, gutter } = useLayout();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const data = q.data?.pages.flat() ?? [];
  return (
    <FlatList
      key={columns}
      data={data}
      numColumns={columns}
      keyExtractor={(m) => m.id}
      columnWrapperStyle={columns > 1 ? { gap: 12 } : undefined}
      contentContainerStyle={{ gap: 12, paddingHorizontal: gutter, paddingTop: 12, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 1200, alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={6}
      ListHeaderComponent={header}
      renderItem={({ item }) => <View style={{ flex: 1, maxWidth: columns > 1 ? `${100 / columns}%` : undefined }}><MatchCard match={item} /></View>}
      ListEmptyComponent={q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : q.isPending ? <SkeletonList rows={3} height={150} /> : <Empty icon={Swords} {...empty} />}
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={c.pitch} style={{ margin: 16 }} /> : undefined}
      onEndReachedThreshold={0.5}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={c.pitch} colors={[c.pitch]} />}
    />
  );
}
