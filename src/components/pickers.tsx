import { type ReactNode, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';

import { ROLE_LABEL } from '@/domain/cricket-format';
import type { Role } from '@/domain/types';
import { useSearch } from '@/hooks/queries';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/lib/theme';
import type { ManualPlayer, SearchHit, SearchKind } from '@/services/types';

import { Avatar } from './ui/avatar';
import { Button } from './ui/button';
import { Row } from './ui/card';
import { Choice, Field } from './ui/fields';
import { Search } from './ui/icons';
import { Sheet } from './ui/sheet';
import { Empty, ErrorState, SkeletonList } from './ui/states';
import { T } from './ui/text';

export const ROLE_OPTIONS = (Object.keys(ROLE_LABEL) as Role[]).map((value) => ({ value, label: ROLE_LABEL[value] }));

export const hitSubtitle = (h: SearchHit) =>
  h.kind === 'player'
    ? [h.role ? ROLE_LABEL[h.role] : null, h.jersey_number !== null ? `No. ${h.jersey_number}` : null, h.code].filter(Boolean).join(', ')
    : [h.code, h.subtitle].filter(Boolean).join(', ');

/** Search results with loading, empty, error and paging states. */
export function SearchResults({ text, kinds, renderRight, renderAction, onPick, height, idle }: {
  text: string; kinds: SearchKind[]; renderRight?: (h: SearchHit) => ReactNode; renderAction?: (h: SearchHit) => ReactNode; onPick: (h: SearchHit) => void; height?: number; idle: ReactNode;
}) {
  const s = useSearch(text, kinds);
  const { c } = useTheme();
  if (text.trim().length < 2) return <>{idle}</>;
  if (s.isError) return <ErrorState error={s.error} onRetry={() => void s.refetch()} />;
  if (s.settling) return <SkeletonList rows={3} height={60} />;
  return (
    <FlatList
      data={s.hits}
      keyExtractor={(h) => `${h.kind}${h.id}`}
      style={height ? { maxHeight: height } : { flex: 1 }}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item, index }) => (
        <Row
          first={index === 0}
          left={<Avatar name={item.name} uri={item.image_url} size={42} square={item.kind !== 'player'} />}
          title={item.name}
          subtitle={hitSubtitle(item)}
          right={renderRight?.(item)}
          action={renderAction?.(item)}
          onPress={() => onPick(item)}
        />
      )}
      ListEmptyComponent={<Empty icon={Search} title="No matches found" text={`Nothing matches "${text.trim()}". Check the spelling, or search by the exact ID.`} />}
      ListFooterComponent={s.isFetchingNextPage ? <ActivityIndicator color={c.pitch} style={{ margin: 16 }} /> : undefined}
      onEndReachedThreshold={0.4}
      onEndReached={() => s.hasNextPage && !s.isFetchingNextPage && void s.fetchNextPage()}
    />
  );
}

export type PickedPlayer = { player: SearchHit } | { manual: ManualPlayer };

/** Find a registered player by name or Player ID, or type in someone who is not on the app. */
export function PlayerPicker({ open, onClose, title, onPick, taken = [], busy, error }: {
  open: boolean; onClose: () => void; title: string; onPick: (p: PickedPlayer) => void; taken?: (string | null)[]; busy?: boolean; error?: string | null;
}) {
  const [mode, setMode] = useState<'search' | 'manual'>('search');
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [jersey, setJersey] = useState('');
  const [role, setRole] = useState<Role>('batter');
  const [selected, setSelected] = useState<SearchHit | null>(null);
  const { height } = useLayout();
  const reset = () => { setName(''); setJersey(''); setSelected(null); };
  const addManual = () => { onPick({ manual: { name: name.trim(), jersey_number: jersey ? Number(jersey) : null, role } }); reset(); };
  const footer = selected ? (
    <>
      <View className="flex-row items-center gap-3">
        <Avatar name={selected.name} uri={selected.image_url} size={48} />
        <View className="min-w-0 flex-1"><T variant="strong" numberOfLines={1}>{selected.name}</T><T variant="small" tone="muted">{hitSubtitle(selected)}</T></View>
      </View>
      <View className="flex-row gap-2">
        <Button compact kind="secondary" label="Back" onPress={() => setSelected(null)} />
        <Button compact label="Add this player" loading={busy} className="flex-1" onPress={() => { onPick({ player: selected }); reset(); }} />
      </View>
    </>
  ) : mode === 'manual' ? <Button label="Add player" loading={busy} disabled={name.trim().length < 2} onPress={addManual} /> : undefined;
  return (
    <Sheet open={open} onClose={() => { reset(); onClose(); }} title={title} scroll={mode === 'manual'} footer={footer}>
      <View className="gap-4">
        <Choice options={[{ value: 'search', label: 'Find a player' }, { value: 'manual', label: 'Add by hand' }]} value={mode} onChange={(m) => { setMode(m); setSelected(null); }} />
        {error ? <T variant="small" tone="ball" accessibilityLiveRegion="polite">{error}</T> : null}
        {mode === 'search' ? (
          <>
            <Field label="Player name or Player ID" value={text} onChangeText={(t) => { setText(t); setSelected(null); }} autoCorrect={false} placeholder="Name or PL-XXXXXX" returnKeyType="search" />
            <SearchResults
              text={text} kinds={['player']} height={height * 0.34} onPick={(h) => !taken.includes(h.id) && setSelected(h)}
              renderRight={(h) => (taken.includes(h.id) ? <T variant="small" tone="muted">Already added</T> : selected?.id === h.id ? <T variant="label" tone="pitch">Selected</T> : undefined)}
              idle={<T variant="small" tone="muted" className="py-4">Registered players keep their own career record, so their runs and wickets are linked automatically.</T>}
            />
          </>
        ) : (
          <>
            <Field label="Player name" value={name} onChangeText={setName} maxLength={60} autoCapitalize="words" hint="They get their own Player ID when saved." />
            <Field label="Jersey number (optional)" value={jersey} onChangeText={(t) => setJersey(t.replace(/\D/g, ''))} maxLength={3} keyboardType="number-pad" />
            <Choice label="Playing role" options={ROLE_OPTIONS} value={role} onChange={setRole} />
          </>
        )}
      </View>
    </Sheet>
  );
}

/** Find a team by name or Team ID, with an optional route for teams that are not on the app. */
export function TeamPicker({ open, onClose, title, onPick, onManual, exclude = [] }: {
  open: boolean; onClose: () => void; title: string; onPick: (h: SearchHit) => void; onManual?: (name: string) => void; exclude?: (string | null)[];
}) {
  const [text, setText] = useState('');
  const { height } = useLayout();
  const typed = text.trim();
  return (
    <Sheet
      open={open} onClose={onClose} title={title} scroll={false}
      footer={onManual ? <Button kind="outline" label={typed.length >= 2 ? `Use "${typed}" as an unregistered team` : 'Type a name to add an unregistered team'} disabled={typed.length < 2} onPress={() => { onManual(typed); setText(''); }} /> : undefined}
    >
      <View className="gap-4">
        <Field label="Team name or Team ID" value={text} onChangeText={setText} autoCorrect={false} maxLength={50} placeholder="Name or TM-XXXXXX" returnKeyType="search" />
        <SearchResults
          text={text} kinds={['team']} height={height * 0.4}
          onPick={(h) => { if (!exclude.includes(h.id)) { onPick(h); setText(''); } }}
          renderRight={(h) => (exclude.includes(h.id) ? <T variant="small" tone="muted">Already added</T> : undefined)}
          idle={<T variant="small" tone="muted" className="py-4">Type at least two letters.</T>}
        />
      </View>
    </Sheet>
  );
}
