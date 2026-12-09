import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { restoreDatabaseFromR2, scheduleR2Backup, backupDatabaseToR2 } from '../utils/r2.js';
import { initSchema } from './schema.js';

const dbDir = path.dirname(config.dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// On Render ephemeral storage, automatically restore latest SQLite snapshot from Cloudflare R2
await restoreDatabaseFromR2(config.dbPath);

export const db = new DatabaseSync(config.dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

initSchema(db);

export function createSqliteSnapshot(targetPath: string): void {
  const escaped = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
}

export function triggerDebouncedR2Backup(): void {
  scheduleR2Backup(createSqliteSnapshot);
}

export async function runImmediateR2Backup(): Promise<{ ok: boolean; bytes?: number }> {
  return backupDatabaseToR2(createSqliteSnapshot);
}
