import { router } from 'expo-router';

import { Search } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Empty } from '@/components/ui/states';

export default function NotFound() {
  return (
    <Screen title="Page not found">
      <Empty icon={Search} title="There is nothing at this address" text="The link may be old or mistyped." action={{ label: 'Go to dashboard', onPress: () => router.replace('/') }} />
    </Screen>
  );
}
