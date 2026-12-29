import AsyncStorage from '@react-native-async-storage/async-storage';

import type { MatchBundle, MatchOp } from '@/domain/types';

/** Browser stand-in for the SQLite store (same interface as local-db.ts). */
const M = (id: string) => `scoring:match:${id}`;
const O = (id: string) => `scoring:outbox:${id}`;
const read = async <T>(key: string): Promise<T | null> => {
  const raw = await AsyncStorage.getItem(key);
  return raw ? (JSON.parse(raw) as T) : null;
};
const ops = async (id: string) => (await read<MatchOp[]>(O(id))) ?? [];

let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
};
const writeOps = (id: string, list: MatchOp[]) =>
  list.length ? AsyncStorage.setItem(O(id), JSON.stringify(list)) : AsyncStorage.removeItem(O(id));

export const localDb = {
  commit: (id: string, bundle: MatchBundle, op: MatchOp) =>
    serial(async () => {
      const list = await ops(id);
      await AsyncStorage.multiSet([[M(id), JSON.stringify(bundle)], [O(id), JSON.stringify([...list, op])]]);
    }),
  saveBundle: (id: string, bundle: MatchBundle) => serial(() => AsyncStorage.setItem(M(id), JSON.stringify(bundle))),
  loadBundle: (id: string) => read<MatchBundle>(M(id)),
  pending: (id: string, limit = 100) => serial(async () => (await ops(id)).slice(0, limit)),
  pendingCount: (id: string) => serial(async () => (await ops(id)).length),
  pendingMatches: async () => (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('scoring:outbox:')).map((k) => k.slice(15)),
  acknowledge: (done: MatchOp[]) =>
    serial(async () => {
      const ids = new Set(done.map((o) => o.op_id));
      for (const id of await localDb.pendingMatches()) await writeOps(id, (await ops(id)).filter((o) => !ids.has(o.op_id)));
    }),
  discard: (id: string) => serial(() => AsyncStorage.removeItem(O(id))),
  forget: (id: string) => serial(() => AsyncStorage.multiRemove([O(id), M(id)])),
  wipe: () => serial(async () => AsyncStorage.multiRemove((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('scoring:')))),
};
