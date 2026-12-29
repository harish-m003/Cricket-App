import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openTarget } from '@/components/shell/app-services';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Bell, Calendar, FileText, type Icon, Megaphone, Swords, Trash, Trophy, Users, X } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Empty, ErrorState, SkeletonList } from '@/components/ui/states';
import { T } from '@/components/ui/text';
import { useAction, useInbox, useInvitations } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import { timeAgo } from '@/lib/dates';
import { enableNotifications } from '@/lib/notifications';
import { useTheme } from '@/lib/theme';
import { inboxApi } from '@/services/api';
import type { NotificationType } from '@/services/types';
import { usePrefs } from '@/store/prefs';
import { useSession } from '@/store/session';
import { confirm, toast } from '@/store/ui';

const ICONS: Record<NotificationType, Icon> = {
  upcoming_match: Swords, team_invitation: Users, tournament_invitation: Trophy, match_result: FileText, fixture_update: Calendar, announcement: Megaphone,
};

export default function NotificationsScreen() {
  const inbox = useInbox();
  const invites = useInvitations();
  const client = useQueryClient();
  const { c } = useTheme();
  const { gutter } = useLayout();
  const insets = useSafeAreaInsets();
  const profileId = useSession((s) => s.profile?.id);
  const push = usePrefs((s) => s.push);
  const setPrefs = usePrefs((s) => s.set);
  const remove = useAction((id: string) => inboxApi.remove(id), { refresh: ['inbox', 'unread'] });
  const clear = useAction(async () => { if (profileId) await inboxApi.clear(profileId); }, { refresh: ['inbox', 'unread'], success: 'Notifications deleted' });
  const askClear = async () => {
    if (await confirm({ title: 'Delete all notifications?', message: 'Invitations waiting for your answer are kept.', confirm: 'Delete all', danger: true })) clear.mutate();
  };
  const respond = useAction((a: { id: string; accept: boolean }) => inboxApi.respond(a.id, a.accept), { refresh: ['invitations', 'tournaments', 'tournament', 'inbox'] });

  // Opening the inbox marks it read; unread dots stay for this visit.
  const loaded = inbox.isSuccess;
  useEffect(() => {
    if (loaded) void inboxApi.markAllRead().then(() => client.setQueryData(['unread'], 0)).catch(() => undefined);
  }, [loaded, client]);

  const allow = async () => {
    const on = await enableNotifications().catch(() => false);
    setPrefs({ push: on });
    toast(on ? 'Notifications are on' : 'You can turn notifications on later in Settings', on ? 'success' : 'info');
  };
  const rows = inbox.data?.pages.flat() ?? [];
  return (
    <Screen title="Notifications" scroll={false} right={rows.length ? <IconButton icon={Trash} label="Delete all notifications" disabled={clear.isPending} onPress={() => void askClear()} /> : undefined}>
      <FlatList
        data={rows} keyExtractor={(n) => n.id}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
            {push === null ? (
              <Card className="gap-3">
                <T variant="heading">Hear about it straight away</T>
                <T tone="muted">Get match reminders, invitations and results on this device.</T>
                <View className="flex-row gap-2">
                  <Button compact kind="secondary" label="Not now" onPress={() => setPrefs({ push: false })} className="flex-1" />
                  <Button compact label="Turn on" onPress={() => void allow()} className="flex-1" />
                </View>
              </Card>
            ) : null}
            {invites.data?.map((i) => (
              <Card key={i.id} className="gap-3">
                <View>
                  <T variant="heading">{i.kind === 'tournament_invite' ? `${i.team_name} is invited to ${i.tournament_name}` : `${i.team_name} wants to join ${i.tournament_name}`}</T>
                  <T variant="small" tone="muted">{timeAgo(i.created_at)}</T>
                </View>
                <View className="flex-row gap-2">
                  <Button compact kind="secondary" label="Decline" disabled={respond.isPending} onPress={() => respond.mutate({ id: i.id, accept: false })} className="flex-1" />
                  <Button compact label="Accept" disabled={respond.isPending} onPress={() => respond.mutate({ id: i.id, accept: true })} className="flex-1" />
                </View>
              </Card>
            ))}
          </View>
        }
        renderItem={({ item: n }) => {
          const IconView = ICONS[n.type];
          return (
            <View className="flex-row items-center border-b border-line">
              <Pressable accessibilityRole="button" onPress={() => openTarget(n.data)} className="min-h-[68px] min-w-0 flex-1 flex-row items-center gap-3 py-3 active:opacity-60">
                <View className="h-10 w-10 items-center justify-center rounded-full bg-raised"><IconView size={19} color={c.pitch} /></View>
                <View className="min-w-0 flex-1">
                  <T variant="strong" numberOfLines={2}>{n.title}</T>
                  <T variant="small" tone="muted" numberOfLines={3}>{n.body}</T>
                  <T variant="caption" tone="muted">{timeAgo(n.created_at)}</T>
                </View>
                {n.read_at ? null : <View accessibilityLabel="Unread" className="h-2.5 w-2.5 rounded-full bg-ball" />}
              </Pressable>
              <IconButton icon={X} label="Delete notification" color={c.muted} onPress={() => remove.mutate(n.id)} />
            </View>
          );
        }}
        ListEmptyComponent={inbox.isError ? <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} /> : inbox.isPending ? <SkeletonList rows={5} height={64} /> : invites.data?.length ? undefined : <Empty icon={Bell} title="Nothing new" text="Invitations, results and fixture changes arrive here." />}
        ListFooterComponent={inbox.isFetchingNextPage ? <ActivityIndicator color={c.pitch} style={{ margin: 16 }} /> : undefined}
        onEndReachedThreshold={0.5} onEndReached={() => inbox.hasNextPage && !inbox.isFetchingNextPage && void inbox.fetchNextPage()}
        refreshControl={<RefreshControl refreshing={inbox.isRefetching && !inbox.isFetchingNextPage} onRefresh={() => { void inbox.refetch(); void invites.refetch(); }} tintColor={c.pitch} colors={[c.pitch]} />}
      />
    </Screen>
  );
}
