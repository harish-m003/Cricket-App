import type { Match } from '@/domain/types';

export interface NotificationTarget { match_id?: string; team_id?: string; tournament_id?: string }

/** The web preview uses the in-app inbox only. */
export const enableNotifications = async () => false;
export const disableNotifications = async () => undefined;
export const scheduleReminders = async (_matches: Match[], _enabled: boolean) => undefined;
export const onNotificationOpened = (_open: (target: NotificationTarget) => void) => () => undefined;
