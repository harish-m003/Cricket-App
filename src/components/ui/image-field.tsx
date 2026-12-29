import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { errorText } from '@/lib/errors';
import { useTheme } from '@/lib/theme';
import { pickSquareImage } from '@/services/media';
import { toast } from '@/store/ui';

import { Avatar } from './avatar';
import { Camera } from './icons';
import { T } from './text';

export function ImageField({ label, name, value, onChange, square }: { label: string; name: string; value: string | null; onChange: (uri: string | null) => void; square?: boolean }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    setBusy(true);
    try {
      const uri = await pickSquareImage();
      if (uri) onChange(uri);
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View className="flex-row items-center gap-4">
      <Pressable accessibilityRole="button" accessibilityLabel={value ? `Change ${label}` : `Add ${label}`} onPress={pick} disabled={busy} className="active:opacity-80">
        <Avatar name={name || '?'} uri={value} size={88} square={square} />
        <View className="absolute -bottom-1 -right-1 h-9 w-9 items-center justify-center rounded-full border-2 border-bg bg-pitch">
          {busy ? <ActivityIndicator size="small" color={c.onPitch} /> : <Camera size={17} color={c.onPitch} />}
        </View>
      </Pressable>
      <View className="min-w-0 flex-1 items-start gap-1">
        <T variant="strong" className="capitalize">{label}</T>
        <T variant="small" tone="muted">Optional. JPEG, PNG or WebP.</T>
        {value ? (
          <Pressable accessibilityRole="button" onPress={() => onChange(null)} className="min-h-[44px] justify-center pr-3 active:opacity-60">
            <T variant="label" tone="ball">Remove</T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
