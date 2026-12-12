import * as SQLite from 'expo-sqlite';

import { decryptWith, encryptWith, loadKey, type MirrorKey } from '@/sync/rowCipher';
import { createForecastStore, parseState, serializeState, type ForecastBackend } from './store';

const DATABASE_NAME = 'waves-forecast.db';
const AAD_SEP = '\x1f';
const forecastAad = (ownerId: string): string => ['forecast', ownerId].join(AAD_SEP);
const SCHEMA = `
PRAGMA busy_timeout = 5000;
PRAGMA secure_delete = ON;
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS forecast_state (
  owner_id TEXT PRIMARY KEY NOT NULL,
  sealed TEXT NOT NULL
);
`;

let database: SQLite.SQLiteDatabase | null = null;
let opening: Promise<SQLite.SQLiteDatabase> | null = null;
async function db(): Promise<SQLite.SQLiteDatabase> {
  if (database) return database;
  opening ??= (async () => {
    const opened = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await opened.execAsync(SCHEMA);
    database = opened;
    return opened;
  })();
  try {
    return await opening;
  } catch (error) {
    opening = null;
    throw error;
  }
}

let key: MirrorKey | null = null;
async function cipherKey(): Promise<MirrorKey> {
  key ??= await loadKey();
  return key;
}

const sqliteBackend: ForecastBackend = {
  async load(ownerId) {
    const sealingKey = await cipherKey();
    const connection = await db();
    const row = await connection.getFirstAsync<{ sealed: string }>(
      'SELECT sealed FROM forecast_state WHERE owner_id = ?',
      ownerId,
    );
    if (!row) return null;
    try {
      return parseState(decryptWith(sealingKey, row.sealed, forecastAad(ownerId)));
    } catch {
      await connection.runAsync('DELETE FROM forecast_state WHERE owner_id = ?', ownerId);
      return null;
    }
  },
  async save(ownerId, state) {
    const sealed = encryptWith(await cipherKey(), serializeState(state), forecastAad(ownerId));
    const connection = await db();
    await connection.runAsync(
      `INSERT INTO forecast_state (owner_id, sealed) VALUES (?, ?)
       ON CONFLICT (owner_id) DO UPDATE SET sealed = excluded.sealed`,
      ownerId,
      sealed,
    );
  },
  async forgetOwner(ownerId) {
    const connection = await db();
    await connection.runAsync('DELETE FROM forecast_state WHERE owner_id = ?', ownerId);
    await connection.execAsync('PRAGMA wal_checkpoint(TRUNCATE)');
    key = null;
  },
  async forgetEverything() {
    const connection = await db();
    await connection.execAsync('DROP TABLE IF EXISTS forecast_state;');
    await connection.execAsync(SCHEMA);
    await connection.execAsync('PRAGMA wal_checkpoint(TRUNCATE)');
    key = null;
  },
};

export const forecastStore = createForecastStore(sqliteBackend);
export function forgetForecastForOwner(ownerId: string): Promise<void> {
  return forecastStore.forgetOwner(ownerId);
}
