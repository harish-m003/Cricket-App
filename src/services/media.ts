import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { AppError, toAppError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { supabase } from '@/lib/supabase';

import { accountApi } from './api';

const MAX_BYTES = 2 * 1024 * 1024; // the storage bucket enforces the same limit

/** Opens the photo library and returns a small square JPEG, or null if cancelled. */
export async function pickSquareImage(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (picked.canceled) return null;
  const { uri, width, height } = picked.assets[0];
  const side = Math.min(width, height);
  const context = ImageManipulator.manipulate(uri);
  if (width !== height) context.crop({ originX: (width - side) / 2, originY: (height - side) / 2, width: side, height: side });
  if (side > 512) context.resize({ width: 512 });
  const image = await context.renderAsync();
  return (await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG })).uri;
}

/** Uploads a local image to the user's own folder and returns its public URL. */
export async function uploadImage(uri: string, folder: 'avatars' | 'teams' | 'tournaments'): Promise<string> {
  try {
    const uid = await accountApi.ensureSession();
    const body = Platform.OS === 'web' ? await (await fetch(uri)).arrayBuffer() : await new File(uri).arrayBuffer();
    if (body.byteLength > MAX_BYTES) throw new AppError('That image is too large. Choose one under 2 MB.', 'rejected');
    const path = `${uid}/${folder}/${newId()}.jpg`;
    const { error } = await supabase.storage.from('media').upload(path, body, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    return supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
  } catch (e) {
    throw toAppError(e);
  }
}

const PUBLIC = '/object/public/media/';

/** Deletes an uploaded image. Best effort: a leftover file must not stop what the user was doing. */
export async function removeImage(url: string | null | undefined) {
  const at = url?.indexOf(PUBLIC) ?? -1;
  if (!url || at < 0) return;
  const { error } = await supabase.storage.from('media').remove([decodeURIComponent(url.slice(at + PUBLIC.length))]);
  if (error) console.warn('Old image not removed:', error.message);
}

/** Deletes every photo this person has uploaded, from this device and any they moved from. */
export async function removeAllImages() {
  try {
    for (const folder of await accountApi.mediaFolders()) {
      for (const kind of ['avatars', 'teams', 'tournaments']) {
        for (;;) {
          const { data, error } = await supabase.storage.from('media').list(`${folder}/${kind}`, { limit: 100 });
          if (error) throw error;
          if (!data.length) break;
          const removed = await supabase.storage.from('media').remove(data.map((f) => `${folder}/${kind}/${f.name}`));
          if (removed.error) throw removed.error;
          if (!removed.data.length) break; // nothing more we are allowed to delete
        }
      }
    }
  } catch (e) {
    throw toAppError(e);
  }
}

/** Uploads only if the value is a newly picked local file. */
export const resolveImage = (uri: string | null, folder: Parameters<typeof uploadImage>[1]) =>
  uri && !/^https?:/.test(uri) ? uploadImage(uri, folder) : Promise.resolve(uri);
