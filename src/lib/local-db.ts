import * as SQLite from 'expo-sqlite';

import type { MatchBundle, MatchOp } from '@/domain/types';

/** On-device copy of matches being scored, plus the queue of ops not yet on the server. */
let opening: Promise<SQLite.SQLiteDatabase> | null = null;
function db() {
  opening ??= (async () => {
    const d = await SQLite.openDatabaseAsync('scoring.db');
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY, bundle TEXT NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS outbox (n INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT UNIQUE NOT NULL, match_id TEXT NOT NULL, op TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS outbox_match ON outbox (match_id, n);
    `);
    return d;
  })();
  opening.catch(() => (opening = null));
  return opening;
}

const upsert = 'INSERT INTO matches (id, bundle, updated_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET bundle = excluded.bundle, updated_at = excluded.updated_at';

// One operation at a time. SQLite allows a single writer, and overlapping calls could
// otherwise fail with "database is locked" or slip inside each other's transaction.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(work: (d: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = async () => work(await db());
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

export const localDb = {
  /** Writes the new score and the queued op together, so a crash can never keep one without the other. */
  commit: (matchId: string, bundle: MatchBundle, op: MatchOp) =>
    serial((d) =>
      d.withTransactionAsync(async () => {
        await d.runAsync(upsert, matchId, JSON.stringify(bundle), Date.now());
        await d.runAsync('INSERT OR IGNORE INTO outbox (op_id, match_id, op) VALUES (?, ?, ?)', op.op_id, matchId, JSON.stringify(op));
      }),
    ),
  saveBundle: (matchId: string, bundle: MatchBundle) =>
    serial(async (d) => {
      await d.runAsync(upsert, matchId, JSON.stringify(bundle), Date.now());
      await d.runAsync('DELETE FROM matches WHERE updated_at < ? AND id NOT IN (SELECT match_id FROM outbox)', Date.now() - 30 * 86400000);
    }),
  loadBundle: (matchId: string) =>
    serial(async (d) => {
      const row = await d.getFirstAsync<{ bundle: string }>('SELECT bundle FROM matches WHERE id = ?', matchId);
      return row ? (JSON.parse(row.bundle) as MatchBundle) : null;
    }),
  pending: (matchId: string, limit = 100) =>
    serial(async (d) => {
      const rows = await d.getAllAsync<{ op: string }>('SELECT op FROM outbox WHERE match_id = ? ORDER BY n LIMIT ?', matchId, limit);
      return rows.map((r) => JSON.parse(r.op) as MatchOp);
    }),
  pendingCount: (matchId: string) =>
    serial(async (d) => (await d.getFirstAsync<{ c: number }>('SELECT count(*) AS c FROM outbox WHERE match_id = ?', matchId))?.c ?? 0),
  pendingMatches: () =>
    serial(async (d) => (await d.getAllAsync<{ match_id: string }>('SELECT DISTINCT match_id FROM outbox')).map((r) => r.match_id)),
  acknowledge: (ops: MatchOp[]) =>
    serial(async (d) => void (await d.runAsync(`DELETE FROM outbox WHERE op_id IN (${ops.map(() => '?').join(',')})`, ops.map((o) => o.op_id)))),
  discard: (matchId: string) => serial(async (d) => void (await d.runAsync('DELETE FROM outbox WHERE match_id = ?', matchId))),
  /** Drops the saved copy and anything still queued for a match. */
  forget: (matchId: string) =>
    serial((d) =>
      d.withTransactionAsync(async () => {
        await d.runAsync('DELETE FROM outbox WHERE match_id = ?', matchId);
        await d.runAsync('DELETE FROM matches WHERE id = ?', matchId);
      }),
    ),
  wipe: () => serial((d) => d.execAsync('DELETE FROM outbox; DELETE FROM matches;')),
};
