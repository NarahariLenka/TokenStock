import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { SqliteStore, loadSqlite, MIGRATIONS } from '../src/storage/sqlite';
import { tempDir } from './helpers';

const sqlite = loadSqlite();

describe.skipIf(!sqlite)('SQLite schema migrations', () => {
  it('upgrades a v1 database to the latest schema without losing data', () => {
    const file = path.join(tempDir(), 'ledger.db');
    const v1 = new SqliteStore(file, sqlite, 1);
    expect(v1.schemaVersion).toBe(1);
    v1.upsertUsage([{ messageId: 'old', sessionId: 's', agentId: 'main', projectHash: 'h', projectName: 'p', model: 'm', ts: 1, day: '2024-01-01', input: 1, output: 2, cacheCreation: 3, cacheRead: 4, mode: 'unstock' }]);
    v1.close();

    const latest = new SqliteStore(file, sqlite);
    expect(latest.schemaVersion).toBe(MIGRATIONS.length);
    expect(latest.listUsage()[0].messageId).toBe('old');
    latest.addPerf({ ts: 1, event: 'Stop', ms: 5 }); // v2 table exists
    latest.touchWorkingSet({ projectHash: 'h', relPath: 'a', ts: 1 });
    expect(latest.perfStats()).toHaveLength(1);
    latest.close();
  });

  it('refuses to open a ledger written by a newer TokenStock', () => {
    const file = path.join(tempDir(), 'ledger.db');
    const db = new sqlite.DatabaseSync(file);
    db.exec(`PRAGMA user_version = ${MIGRATIONS.length + 5}`);
    db.close();
    expect(() => new SqliteStore(file, sqlite)).toThrow(/newer/);
  });

  it('is safe to open the same database repeatedly (idempotent migrations)', () => {
    const file = path.join(tempDir(), 'ledger.db');
    for (let i = 0; i < 3; i++) new SqliteStore(file, sqlite).close();
    const s = new SqliteStore(file, sqlite);
    expect(s.schemaVersion).toBe(MIGRATIONS.length);
    s.close();
  });
});
