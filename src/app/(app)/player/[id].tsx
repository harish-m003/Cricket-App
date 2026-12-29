import { useLocalSearchParams } from 'expo-router';

import { PlayerView } from '@/components/player/player-view';
import { Screen } from '@/components/ui/screen';
import { QueryView } from '@/components/ui/states';
import { usePlayer } from '@/hooks/queries';

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = usePlayer(id);
  return (
    <Screen title="Player" refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>{(data) => <PlayerView data={data} />}</QueryView>
    </Screen>
  );
}
