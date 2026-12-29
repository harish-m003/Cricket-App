import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { T } from './text';

const initials = (name: string) => {
  const words = name.trim().split(/\s+/);
  return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
};

/** A person (round) or a team/tournament crest (square). Falls back to initials. */
export function Avatar({ name, uri, size = 44, square }: { name: string; uri?: string | null; size?: number; square?: boolean }) {
  // A photo can be deleted while an older screen still points to it.
  const [broken, setBroken] = useState<string | null>(null);
  const radius = square ? size * 0.26 : size / 2;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="items-center justify-center overflow-hidden"
      // A mid green that stands out on cards and on the dark green panels
      style={{ backgroundColor: '#15603F', width: size, height: size, borderRadius: radius }}
    >
      {uri && uri !== broken ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" cachePolicy="memory-disk" transition={150} recyclingKey={uri} onError={() => setBroken(uri)} />
      ) : (
        <T variant="heading" tone="cream" maxFontSizeMultiplier={1} style={{ fontSize: size * 0.38, lineHeight: size * 0.5 }}>
          {initials(name)}
        </T>
      )}
    </View>
  );
}
