import fs from 'node:fs';
import path from 'node:path';
import { paths, ensureHome } from '../core/paths';
import { loadSqlite, SqliteStore } from './sqlite';
import { JsonlStore } from './jsonl';
import type { Store } from './store';

export type { Store } from './store';

/**
 * Open the ledger. SQLite (built into Node >= 22.13) is preferred; older Node
 * versions transparently use the JSONL backend. Force with TOKENSTOCK_BACKEND.
 */
export function openStore(): Store {
  ensureHome();
  const forced = process.env.TOKENSTOCK_BACKEND;
  if (forced !== 'jsonl') {
    const sqlite = loadSqlite();
    if (sqlite) return new SqliteStore(paths.db, sqlite);
    if (forced === 'sqlite') throw new Error('TOKENSTOCK_BACKEND=sqlite but node:sqlite is unavailable in this Node version');
  }
  return new JsonlStore(paths.jsonlDir);
}

export function withStore<T>(fn: (s: Store) => T): T {
  const s = openStore();
  try {
    return fn(s);
  } finally {
    s.close();
  }
}

/** Create a timestamped backup of the ledger. Returns the backup path. */
export function backupLedger(store: Store, label = 'manual'): string {
  ensureHome();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (store instanceof SqliteStore) {
    const file = path.join(paths.backups, `ledger-${label}-${stamp}.db`);
    store.backupTo(file);
    return file;
  }
  const dir = path.join(paths.backups, `ledger-${label}-${stamp}`);
  fs.cpSync(paths.jsonlDir, dir, { recursive: true, filter: (src) => !src.endsWith('.lock') });
  return dir;
}
