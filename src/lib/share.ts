import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

import { toast } from '@/store/ui';

export async function copyText(text: string, what: string) {
  try {
    await Clipboard.setStringAsync(text);
    toast(`${what} copied`);
  } catch {
    toast(`${what} could not be copied`, 'error');
  }
}

export async function shareText(message: string, title?: string) {
  try {
    if (Platform.OS === 'web' && !navigator.share) return await copyText(message, 'Text');
    await Share.share({ message, title });
  } catch (e) {
    // Closing the share panel is not an error worth showing.
    if ((e as Error).name !== 'AbortError') toast('Sharing is not available on this device', 'error');
  }
}
