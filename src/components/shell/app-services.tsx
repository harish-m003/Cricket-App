import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { useMatches } from '@/hooks/queries';
import { enableNotifications, onNotificationOpened, scheduleReminders } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import type { AppNotification } from '@/services/types';
import { usePrefs } from '@/store/prefs';
import { startBackgroundSync } from '@/store/scoring';
import { useSession } from '@/store/session';
import { toast } from '@/store/ui';

export function openTarget(t: AppNotification['data']) {
  if (t.match_id) router.push({ pathname: '/match/[id]', params: { id: t.match_id } });
  else if (t.tournament_id) router.push({ pathname: '/tournament/[id]', params: { id: t.tournament_id } });
  else if (t.team_id) router.push({ pathname: '/team/[id]', params: { id: t.team_id } });
}

/** Background work for a signed-in user: score sync, live inbox, reminders. */
export function AppServices() {
  const client = useQueryClient();
  const profileId = useSession((s) => s.profile?.id);
  const push = usePrefs((s) => s.push);
  const reminders = usePrefs((s) => s.matchReminders);
  const upcoming = useMatches({ scope: 'mine', status: ['upcoming'] }).data;

  useEffect(startBackgroundSync, []);
  useEffect(() => onNotificationOpened(openTarget), []);
  useEffect(() => {
    if (push) void enableNotifications().catch(() => undefined);
  }, [push]);
  useEffect(() => {
    if (upcoming) void scheduleReminders(upcoming.pages.flat(), push === true && reminders).catch(() => undefined);
  }, [upcoming, push, reminders]);

  useEffect(() => {
    if (!profileId) return;
    const channel = supabase
      .channel(`inbox-${profileId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `profile_id=eq.${profileId}` }, (p) => {
        const n = p.new as AppNotification;
        toast(n.title, 'info');
        const affected = ['inbox', 'unread', 'invitations', 'matches', 'tournaments', 'tournament', 'teams', 'team'];
        for (const key of affected) void client.invalidateQueries({ queryKey: [key] });
        if (n.type === 'match_result') void client.invalidateQueries({ queryKey: ['player'] });
      })
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [profileId, client]);
  return null;
}
