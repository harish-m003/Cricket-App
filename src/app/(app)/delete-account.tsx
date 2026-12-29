import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { Field } from '@/components/ui/fields';
import { Check, type Icon, Trash } from '@/components/ui/icons';
import { goBack, Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { useAction } from '@/hooks/queries';
import { errorText } from '@/lib/errors';
import { useTheme } from '@/lib/theme';
import { useSession } from '@/store/session';

const DELETED = [
  'Your profile, Player ID, photo and recovery code',
  'Your teams, with their squads and logos',
  'Tournaments you organise, for everyone in them',
  'Matches you created that only involved you and people you typed in, and any that are unfinished',
  'Your notifications and settings',
];
const KEPT = ['Finished matches that other registered players took part in. They are part of their records too, so your runs and wickets stay, shown as “Deleted player”.'];

function List({ items, icon: IconView, color }: { items: string[]; icon: Icon; color: string }) {
  return (
    <Card className="gap-3">
      {items.map((x) => (
        <View key={x} className="flex-row gap-3">
          <View className="pt-0.5"><IconView size={18} color={color} /></View>
          <T className="min-w-0 flex-1">{x}</T>
        </View>
      ))}
    </Card>
  );
}

export default function DeleteAccount() {
  const { c } = useTheme();
  const [text, setText] = useState('');
  const remove = useAction(() => useSession.getState().deleteAccount(), { success: 'Your account has been deleted', quiet: true });
  const ready = text.trim().toUpperCase() === 'DELETE';
  return (
    <Screen
      title="Delete my account" maxWidth={620}
      footer={
        <>
          {remove.isError ? <T variant="small" tone="ball" accessibilityLiveRegion="polite">{errorText(remove.error)}</T> : null}
          <View className="flex-row gap-2">
            <Button kind="secondary" label="Keep my account" disabled={remove.isPending} onPress={goBack} className="flex-1" />
            <Button kind="danger" label="Delete for good" disabled={!ready} loading={remove.isPending} onPress={() => remove.mutate()} className="flex-1" />
          </View>
        </>
      }
    >
      <T tone="muted">This happens straight away and cannot be undone. A recovery code will not bring the account back.</T>
      <Section title="What is deleted"><List items={DELETED} icon={Trash} color={c.ball} /></Section>
      <Section title="What stays"><List items={KEPT} icon={Check} color={c.pitch} /></Section>
      <Field label="Type DELETE to confirm" value={text} onChangeText={setText} autoCapitalize="characters" autoCorrect={false} editable={!remove.isPending} />
    </Screen>
  );
}
