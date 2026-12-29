import { router } from 'expo-router';

import { PlayerView } from '@/components/player/player-view';
import { IconButton } from '@/components/ui/button';
import { Pencil } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { QueryView } from '@/components/ui/states';
import { useMyPlayer } from '@/hooks/queries';

export default function ProfileScreen() {
  const query = useMyPlayer();
  return (
    <Screen main title="My Profile" right={<IconButton icon={Pencil} label="Edit profile" onPress={() => router.push('/profile-edit')} />} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>{(data) => <PlayerView data={data} />}</QueryView>
    </Screen>
  );
}
