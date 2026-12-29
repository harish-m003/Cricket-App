import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card, Row, Section } from '@/components/ui/card';
import { Choice, Toggle } from '@/components/ui/fields';
import { Copy, Key, LifeBuoy, Pencil, Share, Trash } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { T } from '@/components/ui/text';
import { useAction } from '@/hooks/queries';
import { disableNotifications, enableNotifications } from '@/lib/notifications';
import { copyText, shareText } from '@/lib/share';
import { accountApi } from '@/services/api';
import type { NotificationType, Profile } from '@/services/types';
import { usePrefs } from '@/store/prefs';
import { useSession } from '@/store/session';
import { confirm, toast } from '@/store/ui';

const KINDS: { type: NotificationType; label: string }[] = [
  { type: 'upcoming_match', label: 'New matches' }, { type: 'team_invitation', label: 'Team invitations' }, { type: 'tournament_invitation', label: 'Tournament invitations' },
  { type: 'match_result', label: 'Match results' }, { type: 'fixture_update', label: 'Fixture updates' }, { type: 'announcement', label: 'Tournament announcements' },
];

export default function SettingsScreen() {
  const prefs = usePrefs();
  const profile = useSession((s) => s.profile)!;
  const [code, setCode] = useState<string | null>(null);
  const save = useAction(async (patch: Partial<Profile>) => useSession.getState().setProfile(await accountApi.updateProfile(profile.id, patch)), { refresh: ['player'] });
  const makeCode = useAction(accountApi.createRecoveryCode, { onDone: setCode });
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '1.0.0';

  const setPush = async (on: boolean) => {
    if (!on) {
      prefs.set({ push: false });
      return disableNotifications();
    }
    if (await enableNotifications().catch(() => false)) {
      prefs.set({ push: true });
      return toast('Notifications are on');
    }
    if (Platform.OS === 'web') return toast('Device notifications are not available in the browser. Updates still arrive in your inbox.', 'info');
    if (await confirm({ title: 'Notifications are blocked', message: 'Allow them for this app in your device settings.', confirm: 'Open settings' })) await Linking.openSettings();
  };
  const askCode = async () => {
    if (await confirm({ title: 'Create a recovery code?', message: 'Any code you made earlier stops working. Anyone with the code can move this account to their device, so keep it private.', confirm: 'Create code' })) makeCode.mutate();
  };

  return (
    <Screen main title="Settings" maxWidth={720}>
      <Section title="Appearance">
        <Choice label="Theme" options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} value={prefs.theme} onChange={(theme) => prefs.set({ theme })} />
        {Platform.OS !== 'web' ? <Card className="py-1"><Toggle first label="Vibrate when scoring" value={prefs.haptics} onChange={(haptics) => prefs.set({ haptics })} /></Card> : null}
      </Section>
      <Section title="Notifications">
        <Card className="py-1">
          <Toggle first label="Notifications on this device" value={prefs.push === true} onChange={(v) => void setPush(v)} />
          <Toggle label="Match reminders" hint="One hour before each of your matches" value={prefs.matchReminders} disabled={prefs.push !== true} onChange={(matchReminders) => prefs.set({ matchReminders })} />
        </Card>
        <T variant="small" tone="muted">Choose what reaches your inbox and this device.</T>
        <Card className="py-1">
          {KINDS.map((k, i) => (
            <Toggle key={k.type} first={i === 0} label={k.label} disabled={save.isPending} value={profile.notification_prefs[k.type] !== false} onChange={(on) => save.mutate({ notification_prefs: { ...profile.notification_prefs, [k.type]: on } })} />
          ))}
        </Card>
      </Section>
      <Section title="Privacy">
        <Card className="py-1">
          <Toggle first label="Show me in search" hint="When off, people need your exact Player ID to find you" value={profile.is_searchable} disabled={save.isPending} onChange={(is_searchable) => save.mutate({ is_searchable })} />
          <Toggle label="Share my career statistics" hint="Match scorecards stay visible either way" value={profile.show_stats} disabled={save.isPending} onChange={(show_stats) => save.mutate({ show_stats })} />
        </Card>
      </Section>
      <Section title="Account">
        <T variant="small" tone="muted">There is no password. This device is your key, so save a recovery code in case you lose it or change phone.</T>
        <Card className="py-1">
          <Row first icon={Pencil} title="Edit profile" onPress={() => router.push('/profile-edit')} />
          <Row icon={Key} title="Create a recovery code" subtitle="Move your account to another device" onPress={() => void askCode()} />
          <Row icon={Trash} title="Delete my account" subtitle="Removes your profile, teams and photos for good" danger onPress={() => router.push('/delete-account')} />
        </Card>
      </Section>
      <Section title="About">
        <Card className="py-1">
          <Row first icon={LifeBuoy} title="Help & Support" onPress={() => router.navigate('/help')} />
          <Row title="Version" right={<T tone="muted">{version}{Application.nativeBuildVersion ? ` (${Application.nativeBuildVersion})` : ''}</T>} />
        </Card>
        <T variant="small" tone="muted">CricketApp keeps score for club, school and weekend cricket: teams, live matches, tournaments and every player’s record.</T>
      </Section>
      <Sheet open={!!code} onClose={() => setCode(null)} title="Your recovery code">
        <T tone="muted">Write this down or save it somewhere safe. It is shown once and works once.</T>
        <View className="items-center rounded-2xl bg-field px-4 py-6"><T variant="title" tone="cream" selectable className="text-center">{code}</T></View>
        <View className="flex-row flex-wrap gap-2">
          <Button compact icon={Copy} label="Copy code" onPress={() => void copyText(code!, 'Recovery code')} className="min-w-[130px] flex-1" />
          <Button compact kind="secondary" icon={Share} label="Save elsewhere" onPress={() => void shareText(`CricketApp recovery code: ${code}`)} className="min-w-[130px] flex-1" />
        </View>
        <T tone="muted">On the new device, open the app, tap {'"'}I have a recovery code{'"'} and enter it. This device is then signed out.</T>
      </Sheet>
    </Screen>
  );
}
