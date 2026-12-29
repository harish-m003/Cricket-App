import { router } from 'expo-router';

import { IconButton } from '@/components/ui/button';
import { Bell } from '@/components/ui/icons';
import { useInvitations, useUnread } from '@/hooks/queries';

export function BellButton() {
  const unread = useUnread().data ?? 0;
  const invites = useInvitations().data?.length ?? 0;
  return <IconButton icon={Bell} label="Notifications" badge={Math.max(unread, invites)} onPress={() => router.push('/notifications')} />;
}
