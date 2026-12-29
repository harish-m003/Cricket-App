import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ROLE_OPTIONS } from '@/components/pickers';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Row } from '@/components/ui/card';
import { Choice, Field, Toggle } from '@/components/ui/fields';
import { ArrowLeftRight, Repeat, Trash, User } from '@/components/ui/icons';
import { Sheet } from '@/components/ui/sheet';
import { T } from '@/components/ui/text';
import { ROLE_LABEL } from '@/domain/cricket-format';
import { useAction } from '@/hooks/queries';
import { errorText } from '@/lib/errors';
import { teamApi } from '@/services/api';
import type { TeamDetail, TeamPlayer } from '@/services/types';
import { confirm } from '@/store/ui';

/** Everything a team owner or manager can do with one player. */
export function TeamPlayerSheet({ team, player: p, onClose, onReplace }: { team: TeamDetail; player: TeamPlayer; onClose: () => void; onReplace: () => void }) {
  const [name, setName] = useState(p.name);
  const [jersey, setJersey] = useState(p.jersey_number?.toString() ?? '');
  const [role, setRole] = useState(p.role);
  const [swapping, setSwapping] = useState(false);
  const refresh = ['team', 'teams'];
  const update = useAction((a: { patch: Parameters<typeof teamApi.updatePlayer>[1]; swap?: string }) => teamApi.updatePlayer(p.id, a.patch, a.swap), { refresh, quiet: true });
  const remove = useAction(() => teamApi.removePlayer(p.id), { refresh, success: `${p.name} removed` });
  const others = team.players.filter((x) => x.squad !== p.squad);
  const xiFull = team.players.filter((x) => x.squad === 'xi').length >= 11;
  const changed = name.trim() !== p.name || jersey !== (p.jersey_number?.toString() ?? '') || role !== p.role;
  const save = () =>
    update.mutate({ patch: { display_name: name.trim(), jersey_number: jersey === '' ? null : Number(jersey), role } }, { onSuccess: onClose });
  const move = () => {
    if (p.squad === 'reserve' && xiFull) return setSwapping(true);
    update.mutate({ patch: { squad: p.squad === 'xi' ? 'reserve' : 'xi' } }, { onSuccess: onClose });
  };
  const askRemove = async () => {
    onClose();
    if (await confirm({ title: `Remove ${p.name}?`, message: 'They leave this team. Matches they have already played stay on record.', confirm: 'Remove', danger: true })) remove.mutate();
  };
  if (swapping) {
    return (
      <Sheet open onClose={onClose} title="Swap with">
        <T tone="muted">{p.squad === 'xi' ? 'Choose the reserve who comes in.' : `The playing XI is full. Choose who makes way for ${p.name}.`}</T>
        {update.isError ? <T variant="small" tone="ball">{errorText(update.error)}</T> : null}
        <View>
          {others.map((o, i) => (
            <Row key={o.id} first={i === 0} left={<Avatar name={o.name} uri={o.photo_url} size={40} />} title={o.name} subtitle={ROLE_LABEL[o.role]} onPress={() => update.mutate({ patch: {}, swap: o.id }, { onSuccess: onClose })} />
          ))}
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} title={p.name} footer={<Button label="Save details" loading={update.isPending} disabled={!changed || name.trim().length < 2} onPress={save} />}>
      {update.isError ? <T variant="small" tone="ball">{errorText(update.error)}</T> : null}
      <View>
        <Toggle first label="Captain" value={p.is_captain} disabled={update.isPending} onChange={(v) => update.mutate({ patch: { is_captain: v } })} />
        <Toggle label="Vice-captain" value={p.is_vice_captain} disabled={update.isPending} onChange={(v) => update.mutate({ patch: { is_vice_captain: v } })} />
        <Toggle label="Wicketkeeper" value={p.is_keeper} disabled={update.isPending} onChange={(v) => update.mutate({ patch: { is_keeper: v } })} />
        {team.is_owner && p.registered && !p.is_me ? (
          <Toggle label="Team manager" hint="Can edit this team and its players" value={p.is_manager} disabled={update.isPending} onChange={(v) => update.mutate({ patch: { is_manager: v } })} />
        ) : null}
      </View>
      <Field label="Name in this team" value={name} onChangeText={setName} maxLength={60} hint={p.registered ? 'Only changes how they appear in this team, not their own profile.' : undefined} />
      <Field label="Jersey number in this team" value={jersey} onChangeText={(t) => setJersey(t.replace(/\D/g, ''))} maxLength={3} keyboardType="number-pad" />
      <Choice label="Role in this team" options={ROLE_OPTIONS} value={role} onChange={setRole} />
      <View>
        <Row first icon={ArrowLeftRight} title={p.squad === 'xi' ? 'Move to reserves' : 'Move to playing XI'} onPress={move} />
        {others.length ? <Row icon={Repeat} title={p.squad === 'xi' ? 'Swap with a reserve' : 'Swap with someone in the XI'} onPress={() => setSwapping(true)} /> : null}
        <Row icon={Repeat} title="Replace with a different player" onPress={onReplace} />
        <Row icon={User} title="View career" onPress={() => { onClose(); router.push({ pathname: '/player/[id]', params: { id: p.player_id } }); }} />
        <Row icon={Trash} title="Remove from team" danger onPress={askRemove} />
      </View>
    </Sheet>
  );
}
