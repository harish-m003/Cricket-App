import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { PlayerPicker } from '@/components/pickers';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/fields';
import { UserPlus, X } from '@/components/ui/icons';
import { T } from '@/components/ui/text';
import { ROLE_LABEL } from '@/domain/cricket-format';
import { useTheme } from '@/lib/theme';
import type { SquadPlayer, TeamDetail } from '@/services/types';
import { toast } from '@/store/ui';

/** A team's saved XI and reserves as a match squad. */
export const squadFromTeam = (t: TeamDetail, size: number): SquadPlayer[] =>
  t.players.map((p, i) => ({
    player_id: p.player_id, name: p.name, jersey_number: p.jersey_number, role: p.role, photo_url: p.photo_url,
    is_captain: p.is_captain, is_vice_captain: p.is_vice_captain, is_keeper: p.is_keeper, is_playing: p.squad === 'xi' && i < size,
  }));

/** Someone has to keep wicket: use the first specialist when nobody has been named. */
export function withKeeper(players: SquadPlayer[]): SquadPlayer[] {
  if (players.some((p) => p.is_keeper && p.is_playing)) return players;
  const at = players.findIndex((p) => p.is_playing && p.role === 'wicketkeeper');
  return at < 0 ? players : players.map((p, i) => ({ ...p, is_keeper: i === at }));
}

export const playingCount = (players: SquadPlayer[]) => players.filter((p) => p.is_playing).length;

export function SquadEditor({ team, players, onChange, size, taken = [] }: {
  team: string; players: SquadPlayer[]; onChange: (p: SquadPlayer[]) => void; size: number;
  /** Player ids already on the other side. */
  taken?: (string | null)[];
}) {
  const { c } = useTheme();
  const [adding, setAdding] = useState(false);
  const count = playingCount(players);
  const add = (p: Omit<SquadPlayer, 'is_playing'>) => {
    onChange([...players, { ...p, is_playing: count < size }]);
    toast(`${p.name} added`);
  };
  const toggle = (i: number) => {
    if (!players[i].is_playing && count >= size) return toast(`Only ${size} can play. Untick someone first.`, 'info');
    onChange(players.map((p, k) => (k === i ? { ...p, is_playing: !p.is_playing } : p)));
  };
  const fill = () => {
    const used = new Set(players.map((p) => p.name));
    const extra: SquadPlayer[] = [];
    for (let n = 1; count + extra.length < size; n++) {
      const name = `${team.slice(0, 40)} ${n}`;
      if (!used.has(name)) extra.push({ player_id: null, name, jersey_number: null, role: 'batter', is_playing: true });
    }
    onChange([...players, ...extra]);
  };
  return (
    <Card className="gap-2">
      <View className="flex-row items-center justify-between gap-3">
        <T variant="heading" className="shrink" numberOfLines={2}>{team}</T>
        <T variant="label" tone={count === size ? 'pitch' : 'ball'}>{count}/{size} playing</T>
      </View>
      {players.map((p, i) => (
        <View key={p.player_id ?? `${p.name}${i}`} className={`flex-row items-center ${i ? 'border-t border-line' : ''}`}>
          <Pressable
            accessibilityRole="checkbox" aria-checked={!!p.is_playing} accessibilityLabel={`${p.name}, playing`}
            onPress={() => toggle(i)} className="min-h-[56px] min-w-0 flex-1 flex-row items-center gap-3 active:opacity-60"
          >
            <Checkbox on={!!p.is_playing} />
            <Avatar name={p.name} uri={p.photo_url} size={36} />
            <View className="min-w-0 flex-1">
              <T variant="strong" numberOfLines={1}>{p.name}</T>
              <T variant="small" tone="muted" numberOfLines={1}>
                {[ROLE_LABEL[p.role], p.jersey_number !== null ? `No. ${p.jersey_number}` : null, p.is_captain ? 'Captain' : null, p.is_keeper ? 'Keeper' : null].filter(Boolean).join(', ')}
              </T>
            </View>
          </Pressable>
          <IconButton icon={X} label={`Remove ${p.name} from this match`} color={c.muted} onPress={() => onChange(players.filter((_, k) => k !== i))} />
        </View>
      ))}
      <View className="flex-row flex-wrap gap-2 pt-1">
        <Button compact kind="secondary" icon={UserPlus} label="Add player" onPress={() => setAdding(true)} className="min-w-[130px] flex-1" />
        {count < size ? <Button compact kind="outline" label={`Fill ${size - count} with placeholders`} onPress={fill} className="min-w-[130px] flex-1" /> : null}
      </View>
      <PlayerPicker
        open={adding} onClose={() => setAdding(false)} title={`Add to ${team}`} taken={[...taken, ...players.map((p) => p.player_id)]}
        onPick={(p) => ('player' in p
          ? add({ player_id: p.player.id, name: p.player.name, jersey_number: p.player.jersey_number, role: p.player.role ?? 'batter', photo_url: p.player.image_url })
          : add({ player_id: null, ...p.manual }))}
      />
    </Card>
  );
}
