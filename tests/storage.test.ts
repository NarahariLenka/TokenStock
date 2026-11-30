import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import { SqliteStore, loadSqlite } from '../src/storage/sqlite';
import { JsonlStore } from '../src/storage/jsonl';
import type { Store } from '../src/storage/store';
import type { UsageRecord } from '../src/core/types';
import { tempDir } from './helpers';

const sqlite = loadSqlite();
const backends: [string, () => Store][] = [
  ['jsonl', () => new JsonlStore(path.join(tempDir(), 'j'))],
];
if (sqlite) backends.unshift(['sqlite', () => new SqliteStore(path.join(tempDir(), 'l.db'), sqlite)]);

const rec = (id: string, over: Partial<UsageRecord> = {}): UsageRecord => ({
  messageId: id, sessionId: 's1', agentId: 'main', projectHash: 'h1', projectName: 'p', model: 'm',
  ts: 1_700_000_000_000, day: '2023-11-14', input: 1, output: 2, cacheCreation: 3, cacheRead: 4, mode: 'unstock', ...over,
});

describe.each(backends)('%s store', (_name, make) => {
  let s: Store;
  beforeEach(() => { s = make(); });

  it('upserts usage idempotently and merges with MAX (no double counting)', () => {
    expect(s.upsertUsage([rec('a'), rec('b')])).toEqual({ inserted: 2, updated: 0 });
    expect(s.upsertUsage([rec('a'), rec('b', { output: 50 })])).toEqual({ inserted: 0, updated: 2 });
    expect(s.upsertUsage([rec('b', { output: 10 })])).toEqual({ inserted: 0, updated: 1 });
    const rows = s.listUsage();
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.messageId === 'b')!.output).toBe(50);
  });

  it('filters usage by time and session', () => {
    s.upsertUsage([rec('a', { ts: 1000 }), rec('b', { ts: 2000, sessionId: 's2' })]);
    expect(s.listUsage({ sinceTs: 1500 }).map((r) => r.messageId)).toEqual(['b']);
    expect(s.listUsage({ sessionId: 's1' }).map((r) => r.messageId)).toEqual(['a']);
  });

  it('stores events with JSON detail and filters by kind', () => {
    s.addEvent({ ts: 1, day: 'd', sessionId: 's', kind: 'duplicate_read_blocked', mode: 'stock', estSaved: 100, overheadTokens: 5, detail: { tokens: 100 } });
    s.addEvent({ ts: 2, day: 'd', sessionId: 's', kind: 'compaction', mode: 'stock', estSaved: 0, overheadTokens: 0, detail: {} });
    expect(s.listEvents()).toHaveLength(2);
    const blocked = s.listEvents({ kinds: ['duplicate_read_blocked'] });
    expect(blocked).toHaveLength(1);
    expect(blocked[0].detail).toEqual({ tokens: 100 });
    expect(s.listEvents({ limit: 1 })[0].kind).toBe('compaction');
  });

  it('persists cursors, read cache, working set, perf, modes and meta', () => {
    s.setCursor('/f.jsonl', 10, 20);
    expect(s.getCursor('/f.jsonl')).toEqual({ offset: 10, size: 20 });
    s.putReadCache({ sessionId: 's', agentId: 'main', key: 'k', fp: 'f', deniedFp: null, estTokens: 7, ts: 5 });
    s.putReadCache({ sessionId: 's', agentId: 'sub', key: 'k', fp: 'f', deniedFp: null, estTokens: 7, ts: 5 });
    expect(s.getReadCache('s', 'main', 'k')!.estTokens).toBe(7);
    expect(s.clearReadCache('s', 'main')).toBe(1);
    expect(s.getReadCache('s', 'main', 'k')).toBeNull();
    expect(s.getReadCache('s', 'sub', 'k')).not.toBeNull();
    expect(s.pruneReadCache(10)).toBe(1);
    s.touchWorkingSet({ projectHash: 'p', relPath: 'a.ts', ts: 1 });
    s.touchWorkingSet({ projectHash: 'p', relPath: 'b.ts', ts: 2 });
    s.touchWorkingSet({ projectHash: 'p', relPath: 'a.ts', ts: 3 });
    expect(s.getWorkingSet('p', 10).map((w) => w.relPath)).toEqual(['a.ts', 'b.ts']);
    s.addPerf({ ts: 1, event: 'Stop', ms: 10 });
    s.addPerf({ ts: 2, event: 'Stop', ms: 30 });
    expect(s.perfStats()[0]).toMatchObject({ event: 'Stop', count: 2, avgMs: 20 });
    s.addModeChange(1, 'stock');
    s.addModeChange(2, 'auto');
    expect(s.modeHistory().map((m) => m.mode)).toEqual(['stock', 'auto']);
    s.setMeta('x', '1');
    expect(s.getMeta('x')).toBe('1');
  });

  it('resetAll clears all ledger data', () => {
    s.upsertUsage([rec('a')]);
    s.setMeta('x', '1');
    s.resetAll();
    expect(s.listUsage()).toHaveLength(0);
    expect(s.getMeta('x')).toBeNull();
  });
});

describe('persistence across reopen (simulated restart)', () => {
  it.each(backends)('%s keeps data after close/reopen', (name) => {
    const dir = tempDir();
    const open = (): Store => (name === 'sqlite' ? new SqliteStore(path.join(dir, 'l.db'), sqlite) : new JsonlStore(path.join(dir, 'j')));
    const a = open();
    a.upsertUsage([rec('persist')]);
    a.addModeChange(1, 'stock');
    a.close();
    const b = open();
    expect(b.listUsage().map((r) => r.messageId)).toEqual(['persist']);
    expect(b.modeHistory()[0].mode).toBe('stock');
    b.close();
  });
});
