import { useState } from 'react';
import { View } from 'react-native';

import { ROLE_LABEL } from '@/domain/cricket-format';
import type { Role } from '@/domain/types';
import type { Profile, ProfileInput } from '@/services/types';

import { Choice, Field } from './ui/fields';
import { ImageField } from './ui/image-field';

const ROLES = (Object.keys(ROLE_LABEL) as Role[]).map((value) => ({ value, label: ROLE_LABEL[value] }));
const BOWLING = ['Right-arm fast', 'Right-arm medium', 'Off spin', 'Leg spin', 'Left-arm fast', 'Left-arm medium', 'Left-arm orthodox', 'Left-arm wrist spin', 'Does not bowl'];

export interface ProfileDraft {
  full_name: string; nickname: string; jersey: string; photo_url: string | null; role: Role | null;
  batting_style: 'right' | 'left' | null; bowling_style: string | null;
}
export const draftFrom = (p?: Profile | null): ProfileDraft => ({
  full_name: p?.full_name ?? '', nickname: p?.nickname ?? '', jersey: p?.jersey_number?.toString() ?? '', photo_url: p?.photo_url ?? null,
  role: p?.role ?? null, batting_style: p?.batting_style ?? null, bowling_style: p?.bowling_style ?? null,
});

export type ProfileErrors = Partial<Record<'full_name' | 'nickname' | 'jersey' | 'role', string>>;
export function checkProfile(d: ProfileDraft): ProfileErrors {
  const e: ProfileErrors = {};
  if (d.full_name.trim().length < 2) e.full_name = 'Enter your full name.';
  if (d.nickname.trim().length < 1) e.nickname = 'Enter the name your team calls you.';
  if (!/^\d{1,3}$/.test(d.jersey)) e.jersey = 'Enter a number from 0 to 999.';
  if (!d.role) e.role = 'Choose your role.';
  return e;
}
export const toInput = (d: ProfileDraft, photo: string | null): ProfileInput => ({
  full_name: d.full_name.trim(), nickname: d.nickname.trim(), jersey_number: Number(d.jersey), photo_url: photo, role: d.role!,
  batting_style: d.batting_style, bowling_style: d.bowling_style,
});

export function useProfileDraft(p?: Profile | null) {
  const [draft, setDraft] = useState(() => draftFrom(p));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const patch = (x: Partial<ProfileDraft>) => {
    setDraft((d) => ({ ...d, ...x }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in x))) as ProfileErrors);
  };
  const validate = () => {
    const e = checkProfile(draft);
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  return { draft, errors, patch, validate };
}

export function ProfileForm({ form, styles }: { form: ReturnType<typeof useProfileDraft>; styles?: boolean }) {
  const { draft: d, errors, patch } = form;
  return (
    <View className="gap-5">
      <ImageField label="profile photo" name={d.full_name} value={d.photo_url} onChange={(photo_url) => patch({ photo_url })} />
      <Field label="Full name" value={d.full_name} onChangeText={(full_name) => patch({ full_name })} error={errors.full_name} maxLength={60} autoCapitalize="words" autoComplete="name" textContentType="name" returnKeyType="next" />
      <Field label="Nickname" value={d.nickname} onChangeText={(nickname) => patch({ nickname })} error={errors.nickname} maxLength={30} autoCapitalize="words" returnKeyType="next" />
      <Field label="Jersey number" value={d.jersey} onChangeText={(t) => patch({ jersey: t.replace(/\D/g, '') })} error={errors.jersey} maxLength={3} keyboardType="number-pad" />
      <Choice label="Playing role" options={ROLES} value={d.role} onChange={(role) => patch({ role })} error={errors.role} hint="Your dashboard follows this. You can change it later without losing any statistics." />
      {styles ? (
        <>
          <Choice label="Batting style" options={[{ value: 'right', label: 'Right-hand bat' }, { value: 'left', label: 'Left-hand bat' }]} value={d.batting_style} onChange={(batting_style) => patch({ batting_style })} />
          <Choice label="Bowling style" options={BOWLING.map((value) => ({ value, label: value }))} value={d.bowling_style} onChange={(bowling_style) => patch({ bowling_style })} />
        </>
      ) : null}
    </View>
  );
}
