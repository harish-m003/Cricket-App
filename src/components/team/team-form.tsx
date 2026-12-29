import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/fields';
import { ImageField } from '@/components/ui/image-field';
import { Sheet } from '@/components/ui/sheet';
import { T } from '@/components/ui/text';
import { useAction } from '@/hooks/queries';
import { errorText } from '@/lib/errors';
import { newId } from '@/lib/id';
import { teamApi } from '@/services/api';
import { removeImage, resolveImage } from '@/services/media';
import type { Team } from '@/services/types';
import { useSession } from '@/store/session';

/** Create or edit a team. Mounted only while open, so it always starts from the current values. */
export function TeamFormSheet({ team, onClose, onSaved }: { team?: Team; onClose: () => void; onSaved?: (id: string) => void }) {
  const ownerId = useSession((s) => s.profile!.id);
  const [name, setName] = useState(team?.name ?? '');
  const [location, setLocation] = useState(team?.location ?? '');
  const [logo, setLogo] = useState(team?.logo_url ?? null);
  const [checked, setChecked] = useState(false);
  // Fixed for the life of the form, so tapping twice cannot create two teams.
  const [id] = useState(() => team?.id ?? newId());
  const save = useAction(
    async () => {
      const input = { name: name.trim(), location: location.trim() || null, logo_url: await resolveImage(logo, 'teams') };
      if (!team) return void (await teamApi.create(id, ownerId, input));
      await teamApi.update(id, input);
      if (input.logo_url !== team.logo_url) await removeImage(team.logo_url);
    },
    { success: team ? 'Team saved' : 'Team created', refresh: ['teams', 'team'], quiet: true, onDone: () => { onClose(); onSaved?.(id); } },
  );
  const nameError = checked && name.trim().length < 2 ? 'Enter a team name.' : null;
  return (
    <Sheet
      open onClose={onClose} title={team ? 'Edit team' : 'Create a team'}
      footer={
        <>
          {save.isError ? <T variant="small" tone="ball">{errorText(save.error)}</T> : null}
          <Button label={team ? 'Save changes' : 'Create team'} loading={save.isPending} onPress={() => { setChecked(true); if (name.trim().length >= 2) save.mutate(); }} />
        </>
      }
    >
      <ImageField label="team logo" square name={name} value={logo} onChange={setLogo} />
      <Field label="Team name" value={name} onChangeText={setName} maxLength={50} autoCapitalize="words" error={nameError} />
      <Field label="Location (optional)" value={location} onChangeText={setLocation} maxLength={80} autoCapitalize="words" />
    </Sheet>
  );
}
