import { type ComponentProps, type ReactNode, useState } from 'react';
import { Pressable, ScrollView, Switch, TextInput, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { Check } from './icons';
import { T } from './text';

export function FieldShell({ label, error, hint, children }: { label: string; error?: string | null; hint?: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <T variant="label">{label}</T>
      {children}
      {error ? (
        <T variant="small" tone="ball" accessibilityLiveRegion="polite">{error}</T>
      ) : hint ? (
        <T variant="small" tone="muted">{hint}</T>
      ) : null}
    </View>
  );
}

interface FieldProps extends ComponentProps<typeof TextInput> {
  label: string;
  error?: string | null;
  hint?: string;
}

export function Field({ label, error, hint, multiline, ref, ...props }: FieldProps) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <FieldShell label={label} error={error} hint={hint}>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        selectionColor={c.pitch}
        multiline={multiline}
        maxFontSizeMultiplier={1.5}
        {...props}
        onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
        className={`min-h-[52px] rounded-xl border bg-surface px-4 py-3 font-sans text-[15px] text-ink ${error ? 'border-ball' : focused ? 'border-pitch' : 'border-line'}`}
        style={multiline ? { minHeight: 110, textAlignVertical: 'top' } : undefined}
      />
    </FieldShell>
  );
}

export interface Option<V> { value: V; label: string; disabled?: boolean }

/** Single choice shown as chips that wrap onto as many lines as they need. */
export function Choice<V extends string | number>({ label, options, value, onChange, error, hint }: {
  label?: string; options: readonly Option<V>[]; value: V | null; onChange: (v: V) => void; error?: string | null; hint?: string;
}) {
  const chips = (
    <View className="max-w-full shrink flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            aria-checked={on} aria-disabled={o.disabled}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            className={`min-h-[44px] min-w-[44px] max-w-full items-center justify-center rounded-xl border px-4 py-2 ${on ? 'border-pitch bg-pitch' : 'border-line bg-surface active:bg-raised'} ${o.disabled ? 'opacity-40' : ''}`}
          >
            <T variant="label" tone={on ? 'onPitch' : 'ink'} numberOfLines={2}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
  return label ? <FieldShell label={label} error={error} hint={hint}>{chips}</FieldShell> : chips;
}

/** In-page tabs. Scrolls sideways when the labels do not fit. */
export function Tabs<V extends string>({ options, value, onChange }: { options: readonly Option<V>[]; value: V; onChange: (v: V) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" className="shrink-0 grow-0 border-b border-line">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            aria-selected={on}
            onPress={() => onChange(o.value)}
            className={`min-h-[48px] justify-center border-b-2 px-4 ${on ? 'border-pitch' : 'border-transparent'}`}
          >
            <T variant="label" tone={on ? 'pitch' : 'muted'} numberOfLines={1}>{o.label}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Toggle({ label, hint, value, onChange, disabled, first }: {
  label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; first?: boolean;
}) {
  const { c } = useTheme();
  return (
    <View className={`min-h-[56px] flex-row items-center gap-4 py-2.5 ${first ? '' : 'border-t border-line'}`}>
      <View className="min-w-0 flex-1">
        <T variant="strong">{label}</T>
        {hint ? <T variant="small" tone="muted">{hint}</T> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: c.line, true: c.pitch }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={c.line}
      />
    </View>
  );
}

export function Checkbox({ on }: { on: boolean }) {
  const { c } = useTheme();
  return (
    <View className={`h-6 w-6 items-center justify-center rounded-md border-2 ${on ? 'border-pitch bg-pitch' : 'border-line bg-surface'}`}>
      {on ? <Check size={16} color={c.onPitch} strokeWidth={3} /> : null}
    </View>
  );
}
