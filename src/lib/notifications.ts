import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { Match } from '@/domain/types';
import { accountApi } from '@/services/api';

import { formatTime } from './dates';

export interface NotificationTarget { match_id?: string; team_id?: string; tournament_id?: string }

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

let token: string | null = null;

/** Asks for permission (if needed) and registers this device. Returns whether notifications are allowed. */
export async function enableNotifications(): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Android 13+ only shows the permission prompt once a channel exists.
    // eslint-disable-next-line import/namespace -- the rule cannot follow this package's re-exports; the enum is documented and typed
    await Notifications.setNotificationChannelAsync('default', { name: 'Matches and tournaments', importance: Notifications.AndroidImportance.DEFAULT });
  }
  let status = await Notifications.getPermissionsAsync();
  if (!status.granted && status.canAskAgain) status = await Notifications.requestPermissionsAsync();
  if (!status.granted) return false;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (projectId) {
    // Remote push needs a development or store build; local reminders work without it.
    try {
      token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      await accountApi.registerPushToken(token, Platform.OS);
    } catch (e) {
      console.warn('Push registration skipped:', (e as Error).message);
    }
  }
  return true;
}

export async function disableNotifications() {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (token) await accountApi.removePushToken(token).catch(() => undefined);
  token = null;
}

/** Keeps one reminder per upcoming match, an hour before it starts. */
export async function scheduleReminders(matches: Match[], enabled: boolean) {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(pending.filter((n) => n.identifier.startsWith('match-')).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!enabled || !(await Notifications.getPermissionsAsync()).granted) return;
  for (const m of matches.slice(0, 30)) {
    const date = new Date(new Date(m.scheduled_at).getTime() - 3600_000);
    if (m.status !== 'upcoming' || date.getTime() < Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `match-${m.id}`,
      content: { title: `${m.team_a_name} v ${m.team_b_name}`, body: `Starts at ${formatTime(m.scheduled_at)}${m.venue ? `, ${m.venue}` : ''}`, data: { match_id: m.id } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'default' },
    });
  }
}

/** Calls back when the user taps a notification, including the one that opened the app. */
export function onNotificationOpened(open: (target: NotificationTarget) => void) {
  const handle = (r: Notifications.NotificationResponse) => open((r.notification.request.content.data ?? {}) as NotificationTarget);
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    handle(last);
    Notifications.clearLastNotificationResponse();
  }
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
