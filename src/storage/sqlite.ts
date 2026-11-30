import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { Store, PerfStat } from './store';
import { computePerfStats } from './store';
import type { LedgerEvent, Mode, PerfSample, ReadCacheEntry, UsageRecord, WorkingSetEntry, EventKind } from '../core/types';

const require_ = createRequire(import.meta.url);

/** Load node:sqlite if this Node version has it (>= 22.13 / 23.4). Silences its ExperimentalWarning. */
export function loadSqlite(): any | null {
  const orig = process.emitWarning;
  try {
    (process as any).emitWarning = (w: any, ...rest: any[]) => {
      const text = typeof w === 'string' ? w : w?.message ?? '';
      if (/sqlite/i.test(text)) return;
      return (orig as any).call(process, w, ...rest);
    };
    return require_('node:sqlite');
  } catch {
    return null;
  } finally {
    process.emitWarning = orig;
  }
}

/** Ordered schema migrations. user_version = number of applied migrations. */
export const MIGRATIONS: string[] = [
  // v1 — base ledger
  `CREATE TABLE IF NOT EXISTS usage (
     message_id TEXT PRIMARY KEY,
     session_id TEXT NOT NULL,
     agent_id TEXT NOT NULL,
     project_hash TEXT NOT NULL,
     project_name TEXT NOT NULL,
     model TEXT NOT NULL,
     ts INTEGER NOT NULL,
     day TEXT NOT NULL,
     input INTEGER NOT NULL DEFAULT 0,
     output INTEGER NOT NULL DEFAULT 0,
     cache_creation INTEGER NOT NULL DEFAULT 0,
     cache_read INTEGER NOT NULL DEFAULT 0,
     mode TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS usage_ts ON usage(ts);
   CREATE INDEX IF NOT EXISTS usage_session ON usage(session_id);
   CREATE TABLE IF NOT EXISTS events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts INTEGER NOT NULL, day TEXT NOT NULL, session_id TEXT NOT NULL,
     kind TEXT NOT NULL, mode TEXT NOT NULL,
     est_saved INTEGER NOT NULL DEFAULT 0, overhead_tokens INTEGER NOT NULL DEFAULT 0,
     detail TEXT NOT NULL DEFAULT '{}'
   );
   CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
   CREATE TABLE IF NOT EXISTS cursors (path TEXT PRIMARY KEY, offset INTEGER NOT NULL, size INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS read_cache (
     session_id TEXT NOT NULL, agent_id TEXT NOT NULL, key TEXT NOT NULL,
     fp TEXT NOT NULL, denied_fp TEXT, est_tokens INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL,
     PRIMARY KEY (session_id, agent_id, key)
   );
   CREATE TABLE IF NOT EXISTS mode_history (ts INTEGER NOT NULL, mode TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  // v2 — plugin overhead measurements + project working-set checkpoints
  `CREATE TABLE IF NOT EXISTS hook_perf (ts INTEGER NOT NULL, event TEXT NOT NULL, ms REAL NOT NULL);
   CREATE INDEX IF NOT EXISTS hook_perf_ts ON hook_perf(ts);
   CREATE TABLE IF NOT EXISTS working_set (
     project_hash TEXT NOT NULL, rel_path TEXT NOT NULL, ts INTEGER NOT NULL,
     PRIMARY KEY (project_hash, rel_path)
   );`,
];

const rowToUsage = (r: any): UsageRecord => ({
  messageId: r.message_id, sessionId: r.session_id, agentId: r.agent_id,
  projectHash: r.project_hash, projectName: r.project_name, model: r.model,
  ts: Number(r.ts), day: r.day, input: Number(r.input), output: Number(r.output),
  cacheCreation: Number(r.cache_creation), cacheRead: Number(r.cache_read), mode: r.mode as Mode,
});

const rowToEvent = (r: any): LedgerEvent => {
  let detail: Record<string, unknown> = {};
  try { detail = JSON.parse(r.detail); } catch { /* ignore */ }
  return {
    id: Number(r.id), ts: Number(r.ts), day: r.day, sessionId: r.session_id, kind: r.kind,
    mode: r.mode, estSaved: Number(r.est_saved), overheadTokens: Number(r.overhead_tokens), detail,
  };
};

export class SqliteStore implements Store {
  readonly backend = 'sqlite' as const;
  private db: any;
  schemaVersion = 0;

  constructor(file: string, sqlite: any, targetVersion = MIGRATIONS.length) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const existed = file !== ':memory:' && fs.existsSync(file);
    this.db = new sqlite.DatabaseSync(file);
    if (file !== ':memory:' && !existed) {
      try { fs.chmodSync(file, 0o600); } catch { /* best effort (no-op on Windows) */ }
    }
    this.db.exec('PRAGMA busy_timeout = 8000;');
    if (file !== ':memory:') {
      try { this.db.exec('PRAGMA journal_mode = WAL;'); } catch { /* network drives may refuse WAL */ }
    }
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.migrate(targetVersion);
  }

  private migrate(target: number) {
    const current = Number(this.db.prepare('PRAGMA user_version').get().user_version);
    if (current > MIGRATIONS.length) {
      throw new Error(`Ledger schema v${current} is newer than this TokenStock (v${MIGRATIONS.length}). Update the plugin.`);
    }
    if (current < target) {
      this.tx(() => {
        // Re-check inside the write lock: another process may have migrated already.
        const now = Number(this.db.prepare('PRAGMA user_version').get().user_version);
        for (let v = now; v < target; v++) this.db.exec(MIGRATIONS[v]);
        if (now < target) this.db.exec(`PRAGMA user_version = ${target}`);
      });
    }
    this.schemaVersion = Number(this.db.prepare('PRAGMA user_version').get().user_version);
  }

  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    }
  }

  upsertUsage(rows: UsageRecord[]) {
    if (!rows.length) return { inserted: 0, updated: 0 };
    const exists = this.db.prepare('SELECT 1 AS x FROM usage WHERE message_id = ?');
    const stmt = this.db.prepare(`INSERT INTO usage
      (message_id, session_id, agent_id, project_hash, project_name, model, ts, day, input, output, cache_creation, cache_read, mode)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(message_id) DO UPDATE SET
        input = max(input, excluded.input),
        output = max(output, excluded.output),
        cache_creation = max(cache_creation, excluded.cache_creation),
        cache_read = max(cache_read, excluded.cache_read)`);
    let inserted = 0, updated = 0;
    this.tx(() => {
      for (const r of rows) {
        if (exists.get(r.messageId)) updated++; else inserted++;
        stmt.run(r.messageId, r.sessionId, r.agentId, r.projectHash, r.projectName, r.model, r.ts, r.day,
          r.input, r.output, r.cacheCreation, r.cacheRead, r.mode);
      }
    });
    return { inserted, updated };
  }

  listUsage(opts: { sinceTs?: number; sessionId?: string } = {}) {
    const where: string[] = [];
    const args: any[] = [];
    if (opts.sinceTs !== undefined) { where.push('ts >= ?'); args.push(opts.sinceTs); }
    if (opts.sessionId) { where.push('session_id = ?'); args.push(opts.sessionId); }
    const sql = `SELECT * FROM usage ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ts`;
    return this.db.prepare(sql).all(...args).map(rowToUsage);
  }

  addEvent(e: LedgerEvent) {
    this.db.prepare('INSERT INTO events (ts, day, session_id, kind, mode, est_saved, overhead_tokens, detail) VALUES (?,?,?,?,?,?,?,?)')
      .run(e.ts, e.day, e.sessionId, e.kind, e.mode, Math.round(e.estSaved), Math.round(e.overheadTokens), JSON.stringify(e.detail ?? {}));
  }

  listEvents(opts: { sinceTs?: number; kinds?: EventKind[]; limit?: number } = {}) {
    const where: string[] = [];
    const args: any[] = [];
    if (opts.sinceTs !== undefined) { where.push('ts >= ?'); args.push(opts.sinceTs); }
    if (opts.kinds?.length) { where.push(`kind IN (${opts.kinds.map(() => '?').join(',')})`); args.push(...opts.kinds); }
    let sql = `SELECT * FROM events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ts DESC, id DESC`;
    if (opts.limit) { sql += ' LIMIT ?'; args.push(opts.limit); }
    return this.db.prepare(sql).all(...args).map(rowToEvent).reverse();
  }

  getCursor(file: string) {
    const r = this.db.prepare('SELECT offset, size FROM cursors WHERE path = ?').get(file);
    return r ? { offset: Number(r.offset), size: Number(r.size) } : null;
  }

  setCursor(file: string, offset: number, size: number) {
    this.db.prepare(`INSERT INTO cursors (path, offset, size, updated_at) VALUES (?,?,?,?)
      ON CONFLICT(path) DO UPDATE SET offset = excluded.offset, size = excluded.size, updated_at = excluded.updated_at`)
      .run(file, offset, size, Date.now());
  }

  getReadCache(sessionId: string, agentId: string, key: string) {
    const r = this.db.prepare('SELECT * FROM read_cache WHERE session_id = ? AND agent_id = ? AND key = ?').get(sessionId, agentId, key);
    return r ? { sessionId: r.session_id, agentId: r.agent_id, key: r.key, fp: r.fp, deniedFp: r.denied_fp ?? null, estTokens: Number(r.est_tokens), ts: Number(r.ts) } : null;
  }

  putReadCache(e: ReadCacheEntry) {
    this.db.prepare(`INSERT INTO read_cache (session_id, agent_id, key, fp, denied_fp, est_tokens, ts) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(session_id, agent_id, key) DO UPDATE SET fp = excluded.fp, denied_fp = excluded.denied_fp, est_tokens = excluded.est_tokens, ts = excluded.ts`)
      .run(e.sessionId, e.agentId, e.key, e.fp, e.deniedFp, e.estTokens, e.ts);
  }

  clearReadCache(sessionId: string, agentId?: string) {
    const r = agentId
      ? this.db.prepare('DELETE FROM read_cache WHERE session_id = ? AND agent_id = ?').run(sessionId, agentId)
      : this.db.prepare('DELETE FROM read_cache WHERE session_id = ?').run(sessionId);
    return Number(r.changes);
  }

  pruneReadCache(olderThanTs: number) {
    return Number(this.db.prepare('DELETE FROM read_cache WHERE ts < ?').run(olderThanTs).changes);
  }

  touchWorkingSet(e: WorkingSetEntry) {
    this.db.prepare(`INSERT INTO working_set (project_hash, rel_path, ts) VALUES (?,?,?)
      ON CONFLICT(project_hash, rel_path) DO UPDATE SET ts = excluded.ts`).run(e.projectHash, e.relPath, e.ts);
  }

  getWorkingSet(projectHash: string, limit: number) {
    return this.db.prepare('SELECT * FROM working_set WHERE project_hash = ? ORDER BY ts DESC LIMIT ?').all(projectHash, limit)
      .map((r: any) => ({ projectHash: r.project_hash, relPath: r.rel_path, ts: Number(r.ts) }));
  }

  addPerf(s: PerfSample) {
    this.db.prepare('INSERT INTO hook_perf (ts, event, ms) VALUES (?,?,?)').run(s.ts, s.event, s.ms);
  }

  perfStats(sinceTs = 0): PerfStat[] {
    const rows = this.db.prepare('SELECT ts, event, ms FROM hook_perf WHERE ts >= ?').all(sinceTs)
      .map((r: any) => ({ ts: Number(r.ts), event: r.event, ms: Number(r.ms) }));
    return computePerfStats(rows);
  }

  addModeChange(ts: number, mode: Mode) {
    this.db.prepare('INSERT INTO mode_history (ts, mode) VALUES (?,?)').run(ts, mode);
  }

  modeHistory() {
    return this.db.prepare('SELECT ts, mode FROM mode_history ORDER BY ts').all().map((r: any) => ({ ts: Number(r.ts), mode: r.mode as Mode }));
  }

  getMeta(key: string) {
    const r = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
    return r ? String(r.value) : null;
  }

  setMeta(key: string, value: string) {
    this.db.prepare('INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  resetAll() {
    this.tx(() => {
      // Cursors and mode history are kept: cursors stop already-counted transcript lines from being
      // re-ingested after the reset, and mode history keeps future attribution correct.
      for (const t of ['usage', 'events', 'read_cache', 'meta', 'hook_perf', 'working_set']) {
        this.db.exec(`DELETE FROM ${t}`);
      }
    });
  }

  /** Consistent online backup into a new file (VACUUM INTO). */
  backupTo(file: string) {
    const escaped = file.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}'`);
  }

  close() {
    try { this.db.close(); } catch { /* ignore */ }
  }
}
