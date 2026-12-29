import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WelcomeArt } from '@/components/shell/welcome-art';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/fields';
import { Sheet } from '@/components/ui/sheet';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/use-layout';
import { errorText } from '@/lib/errors';
import { accountApi } from '@/services/api';
import { useSession } from '@/store/session';

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { width, height, landscapePhone } = useLayout();
  const [recover, setRecover] = useState(false);
  const artHeight = landscapePhone ? height : Math.max(280, height * 0.62);
  const artWidth = landscapePhone ? width / 2 : width;
  return (
    <View className={`flex-1 bg-field ${landscapePhone ? 'flex-row' : ''}`}>
      <StatusBar style="light" />
      <WelcomeArt width={artWidth} height={artHeight} />
      <ScrollView className="flex-1" contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', gap: 20, padding: 24, paddingTop: landscapePhone ? insets.top + 24 : 24, paddingBottom: insets.bottom + 20 }}>
        <View className="w-full max-w-[480px] gap-2 self-center">
          <T variant="display" tone="cream">Score every ball. Keep every run.</T>
          <T tone="creamMuted">Run your teams, score matches live and build your cricket record. No password needed.</T>
        </View>
        <View className="w-full max-w-[480px] gap-2 self-center">
          <Button label="Get Started" onPress={() => router.push('/onboarding/setup')} kind="gold" />
          <Button kind="light" label="I have a recovery code" onPress={() => setRecover(true)} />
        </View>
      </ScrollView>
      <RecoverSheet open={recover} onClose={() => setRecover(false)} />
    </View>
  );
}

function RecoverSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await accountApi.startSession();
      await accountApi.recover(code);
      await useSession.getState().reload();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Recover your account" footer={<Button label="Recover account" loading={busy} disabled={code.replace(/[^a-z0-9]/gi, '').length < 20} onPress={submit} />}>
      <T tone="muted">Enter the code you saved from Settings on your other device. Your profile, teams and statistics move to this one.</T>
      <Field label="Recovery code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" error={error} />
    </Sheet>
  );
}
