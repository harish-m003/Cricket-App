import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, View } from 'react-native';

import { formatDate, formatTime } from '@/lib/dates';
import { useTheme } from '@/lib/theme';

import { FieldShell } from './fields';
import { Calendar, Clock } from './icons';
import { T } from './text';

export interface DateFieldProps {
  label: string;
  mode: 'date' | 'time';
  value: Date;
  onChange: (d: Date) => void;
  min?: Date;
  error?: string | null;
}

export function DateField({ label, mode, value, onChange, min, error }: DateFieldProps) {
  const { c, dark } = useTheme();
  const IconView = mode === 'date' ? Calendar : Clock;
  if (Platform.OS === 'ios') {
    return (
      <FieldShell label={label} error={error}>
        <View className="min-h-[52px] flex-row items-center rounded-xl border border-line bg-surface px-2">
          <DateTimePicker
            value={value} mode={mode} display="compact" minimumDate={min} accentColor={c.pitch} themeVariant={dark ? 'dark' : 'light'}
            onValueChange={(_, d) => onChange(d)}
          />
        </View>
      </FieldShell>
    );
  }
  const text = mode === 'date' ? formatDate(value) : formatTime(value);
  return (
    <FieldShell label={label} error={error}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${text}`}
        onPress={() => DateTimePickerAndroid.open({ value, mode, minimumDate: min, onValueChange: (_, d) => onChange(d) })}
        className={`min-h-[52px] flex-row items-center gap-3 rounded-xl border bg-surface px-4 active:bg-raised ${error ? 'border-ball' : 'border-line'}`}
      >
        <IconView size={18} color={c.muted} />
        <T>{text}</T>
      </Pressable>
    </FieldShell>
  );
}
