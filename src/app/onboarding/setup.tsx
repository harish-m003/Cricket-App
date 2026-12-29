import { useState } from 'react';

import { ProfileForm, toInput, useProfileDraft } from '@/components/profile-form';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { errorText, toAppError } from '@/lib/errors';
import { accountApi } from '@/services/api';
import { resolveImage } from '@/services/media';
import { useSession } from '@/store/session';
import { toast } from '@/store/ui';

export default function Setup() {
  const form = useProfileDraft();
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!form.validate()) return toast('Check the highlighted fields', 'error');
    setBusy(true);
    try {
      const uid = await accountApi.startSession();
      const photo = await resolveImage(form.draft.photo_url, 'avatars').catch((e) => {
        toast(`Photo not saved: ${errorText(e)}`, 'error');
        return null;
      });
      try {
        await accountApi.createProfile(uid, toInput(form.draft, photo));
      } catch (e) {
        // An earlier attempt may have gone through before the connection dropped.
        if (toAppError(e).hint !== 'DUPLICATE') throw e;
      }
      await useSession.getState().reload();
    } catch (e) {
      toast(errorText(e), 'error');
      setBusy(false);
    }
  };
  return (
    <Screen title="Your player profile" maxWidth={560} footer={<Button label="Create my profile" onPress={submit} loading={busy} />}>
      <T tone="muted">This is what teammates see on scorecards. You get a Player ID to share as soon as it is saved.</T>
      <ProfileForm form={form} />
    </Screen>
  );
}
