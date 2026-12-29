import { TextInput, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { IconButton } from './button';
import { Search, X } from './icons';

export function SearchBar({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (t: string) => void; placeholder: string; autoFocus?: boolean }) {
  const { c } = useTheme();
  return (
    <View className="min-h-[48px] flex-row items-center rounded-xl border border-line bg-surface pl-3">
      <Search size={18} color={c.muted} />
      <TextInput
        accessibilityLabel={placeholder} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.muted}
        autoCorrect={false} autoFocus={autoFocus} returnKeyType="search" maxFontSizeMultiplier={1.5}
        className="min-h-[48px] min-w-0 flex-1 px-3 font-sans text-[15px] text-ink"
      />
      {value ? <IconButton icon={X} label="Clear search" onPress={() => onChange('')} /> : null}
    </View>
  );
}
