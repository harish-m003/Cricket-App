export class AppError extends Error {
  constructor(message: string, readonly kind: 'network' | 'conflict' | 'rejected' | 'unknown', readonly hint?: string) {
    super(message);
  }
}

interface ErrorLike { message?: string; code?: string; hint?: string | null; status?: number }

/** Turns any thrown value into something a person can act on. */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const err = (e ?? {}) as ErrorLike;
  const message = err.message ?? '';
  if (/network|failed to fetch|fetch failed|timed? ?out|abort|connection/i.test(message) || err.status === 0 || (err.status ?? 0) >= 502) {
    return new AppError('You appear to be offline. Check your connection and try again.', 'network');
  }
  if (/anonymous sign-ins are disabled/i.test(message)) {
    return new AppError('Anonymous sign-in is turned off for this Supabase project. Turn it on under Authentication > Sign In / Providers.', 'rejected');
  }
  if (err.code === 'PGRST205' || err.code === 'PGRST202' || err.code === '42P01') {
    return new AppError('The database is missing something this version needs. Run the latest SQL from the supabase folder in the Supabase SQL Editor.', 'rejected');
  }
  if (message === 'Match not found.') return new AppError('This match has been deleted.', 'rejected', 'GONE');
  if (err.hint === 'SYNC_CONFLICT') return new AppError(message, 'conflict', 'SYNC_CONFLICT');
  // P0001 and 42501 messages are written for users in our own SQL functions.
  if (err.code === 'P0001') return new AppError(message, 'rejected', err.hint ?? undefined);
  if (err.code === '42501') {
    return new AppError(/policy|permission denied/i.test(message) ? 'You do not have permission to do that.' : message, 'rejected');
  }
  if (err.code === '23514' || err.code === '22P02') return new AppError('Some of those details are not valid. Check them and try again.', 'rejected');
  if (err.code === '23505') return new AppError('That already exists.', 'rejected', 'DUPLICATE');
  return new AppError(message || 'Something went wrong. Please try again.', 'unknown');
}

export const errorText = (e: unknown) => toAppError(e).message;
