import { beforeEach, expect, test, vi } from 'vitest';

const auth = vi.hoisted(() => ({ session: null as null | { user: { id: string } }, getUserError: null as null | { message: string; status?: number }, created: 0 }));
vi.mock('@/lib/supabase', () => ({
  endSession: async () => void (auth.session = null),
  supabase: { auth: {
    getSession: async () => ({ data: { session: auth.session } }),
    getUser: async () => ({ error: auth.getUserError }),
    signInAnonymously: async () => ((auth.session = { user: { id: `new-${++auth.created}` } }), { data: auth.session, error: null }),
  } },
}));
const { accountApi } = await import('@/services/api');

beforeEach(() => Object.assign(auth, { session: { user: { id: 'old' } }, getUserError: null, created: 0 }));

test('a valid session is reused', async () => {
  expect(await accountApi.startSession()).toBe('old');
  expect(auth.created).toBe(0);
});
test('a first launch creates one', async () => {
  auth.session = null;
  expect(await accountApi.startSession()).toBe('new-1');
});
test('a session for a deleted account is replaced', async () => {
  auth.getUserError = { message: 'User from sub claim in JWT does not exist', status: 403 };
  expect(await accountApi.startSession()).toBe('new-1');
});
test('being offline never throws a good session away', async () => {
  auth.getUserError = { message: 'Network request failed', status: 0 };
  await expect(accountApi.startSession()).rejects.toMatchObject({ kind: 'network' });
  expect(auth.session?.user.id).toBe('old');
});
