import { View } from 'react-native';

import { IconButton } from '@/components/ui/button';
import { Copy, Share } from '@/components/ui/icons';
import { T } from '@/components/ui/text';
import { copyText, shareText } from '@/lib/share';
import { CREAM, useTheme } from '@/lib/theme';

/** A shareable ID with copy and share buttons. */
export function IdChip({ kind, code, name, light }: { kind: 'Player' | 'Team' | 'Tournament' | 'Match'; code: string; name: string; light?: boolean }) {
  const { c } = useTheme();
  const color = light ? CREAM : c.ink;
  return (
    <View className={`flex-row items-center self-start rounded-xl pl-4 ${light ? 'bg-cream/10' : 'bg-raised'}`}>
      <View className="shrink py-1.5">
        <T variant="caption" tone={light ? 'creamMuted' : 'muted'}>{kind} ID</T>
        <T variant="strong" tone={light ? 'cream' : 'ink'} selectable>{code}</T>
      </View>
      <IconButton icon={Copy} label={`Copy ${kind} ID`} color={color} onPress={() => void copyText(code, `${kind} ID`)} />
      <IconButton icon={Share} label={`Share ${kind} ID`} color={color} onPress={() => void shareText(`${name}\n${kind} ID: ${code}\nSearch for this ID in CricketApp.`, `${kind} ID`)} />
    </View>
  );
}
