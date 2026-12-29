import { ProfileForm, toInput, useProfileDraft } from '@/components/profile-form';
import { Button } from '@/components/ui/button';
import { goBack, Screen } from '@/components/ui/screen';
import { useAction } from '@/hooks/queries';
import { accountApi } from '@/services/api';
import { removeImage, resolveImage } from '@/services/media';
import { useSession } from '@/store/session';

export default function EditProfile() {
  const profile = useSession((s) => s.profile)!;
  const form = useProfileDraft(profile);
  const save = useAction(
    async () => {
      const photo = await resolveImage(form.draft.photo_url, 'avatars');
      useSession.getState().setProfile(await accountApi.updateProfile(profile.id, toInput(form.draft, photo)));
      if (photo !== profile.photo_url) await removeImage(profile.photo_url);
    },
    { success: 'Profile saved', refresh: ['player', 'team'], onDone: goBack },
  );
  return (
    <Screen title="Edit profile" maxWidth={560} footer={<Button label="Save changes" loading={save.isPending} onPress={() => form.validate() && save.mutate()} />}>
      <ProfileForm form={form} styles />
    </Screen>
  );
}
