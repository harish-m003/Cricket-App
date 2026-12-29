import * as SecureStore from 'expo-secure-store';

/**
 * Keeps the Supabase session in the device keychain/keystore.
 * Values are split up because some keystores reject entries above about 2 KB.
 */
const CHUNK = 1800;
const safe = (key: string) => key.replace(/[^\w.-]/g, '_');

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const k = safe(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`));
    if (!count) return null;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`)));
    return parts.some((p) => p === null) ? null : parts.join('');
  },
  async setItem(key: string, value: string): Promise<void> {
    const k = safe(key);
    const before = Number(await SecureStore.getItemAsync(`${k}.n`)) || 0;
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${k}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    await SecureStore.setItemAsync(`${k}.n`, String(count));
    for (let i = count; i < before; i++) await SecureStore.deleteItemAsync(`${k}.${i}`);
  },
  async removeItem(key: string): Promise<void> {
    const k = safe(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`)) || 0;
    await SecureStore.deleteItemAsync(`${k}.n`);
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${k}.${i}`);
  },
};
