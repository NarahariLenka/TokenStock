import fs from 'node:fs';
import path from 'node:path';
import type { Store, PerfStat } from './store';
import { computePerfStats } from './store';
import { withLock } from './lock';
import { writeFileAtomic, logError } from '../core/paths';
import type { LedgerEvent, Mode, PerfSample, ReadCacheEntry, UsageRecord, WorkingSetEntry, EventKind } from '../core/types';

interface State {
  schema: number;
  cursors: Record<string, { offset: number; size: number }>;
  readCache: Record<string, ReadCacheEntry>;
  modeHistory: { ts: number; mode: Mode }[];
  meta: Record<string, string>;
  workingSet: Record<string, WorkingSetEntry>;
  nextEventId: number;
}

const emptyState = (): State => ({ schema: 2, cursors: {}, readCache: {}, modeHistory: [], meta: {}, workingSet: {}, nextEventId: 1 });

function readLines<T>(file: string): T[] {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const out: T[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip torn line */ }
  }
  return out;
}

/**
 * Fallback backend for Node versions without `node:sqlite`.
 * Append-only JSONL for usage/events/perf, a small JSON state file for mutable
 * data. All writes happen under a cross-process lock.
 */
export class JsonlStore implements Store {
  readonly backend = 'jsonl' as const;
  readonly schemaVersion = 2;
  private lockDir: string;

  constructor(private dir: string) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.lockDir = path.join(dir, '.lock');
  }

  private f(name: string) { return path.join(this.dir, name); }
  private locked<T>(fn: () => T): T { return withLock(this.lockDir, fn); }

  private loadState(): State {
    let text: string;
    try { text = fs.readFileSync(this.f('state.json'), 'utf8'); } catch { return emptyState(); }
    try {
      const s = JSON.parse(text);
      return { ...emptyState(), ...s };
    } catch (err) {
      // Torn/corrupt state: preserve a copy for recovery before anything overwrites it.
      const bak = this.f(`state.json.corrupt-${Date.now()}`);
      try { fs.copyFileSync(this.f('state.json'), bak); } catch { /* ignore */ }
      logError('jsonl-state', err);
      return emptyState();
    }
  }
  private saveState(s: State) { writeFileAtomic(this.f('state.json'), JSON.stringify(s)); }
  private mutate<T>(fn: (s: State) => T): T {
    return this.locked(() => {
      const s = this.loadState();
      const r = fn(s);
      this.saveState(s);
      return r;
    });
  }

  private mergedUsage(): Map<string, UsageRecord> {
    const m = new Map<string, UsageRecord>();
    for (const r of readLines<UsageRecord>(this.f('usage.jsonl'))) {
      const prev = m.get(r.messageId);
      if (!prev) { m.set(r.messageId, r); continue; }
      prev.input = Math.max(prev.input, r.input);
      prev.output = Math.max(prev.output, r.output);
      prev.cacheCreation = Math.max(prev.cacheCreation, r.cacheCreation);
      prev.cacheRead = Math.max(prev.cacheRead, r.cacheRead);
    }
    return m;
  }

  upsertUsage(rows: UsageRecord[]) {
    if (!rows.length) return { inserted: 0, updated: 0 };
    return this.locked(() => {
      const existing = this.mergedUsage();
      let inserted = 0, updated = 0;
      const lines: string[] = [];
      for (const r of rows) {
        const prev = existing.get(r.messageId);
        if (!prev) {
          inserted++;
          existing.set(r.messageId, { ...r });
          lines.push(JSON.stringify(r));
        } else {
          updated++;
          if (r.input > prev.input || r.output > prev.output || r.cacheCreation > prev.cacheCreation || r.cacheRead > prev.cacheRead) {
            const merged = { ...prev, input: Math.max(prev.input, r.input), output: Math.max(prev.output, r.output),
              cacheCreation: Math.max(prev.cacheCreation, r.cacheCreation), cacheRead: Math.max(prev.cacheRead, r.cacheRead) };
            existing.set(r.messageId, merged);
            lines.push(JSON.stringify(merged));
          }
        }
      }
      if (lines.length) fs.appendFileSync(this.f('usage.jsonl'), lines.join('\n') + '\n', { mode: 0o600 });
      return { inserted, updated };
    });
  }

  listUsage(opts: { sinceTs?: number; sessionId?: string } = {}) {
    return [...this.mergedUsage().values()]
      .filter((r) => (opts.sinceTs === undefined || r.ts >= opts.sinceTs) && (!opts.sessionId || r.sessionId === opts.sessionId))
      .sort((a, b) => a.ts - b.ts);
  }

  addEvent(e: LedgerEvent) {
    this.mutate((s) => {
      const id = s.nextEventId++;
      fs.appendFileSync(this.f('events.jsonl'), JSON.stringify({ ...e, id }) + '\n', { mode: 0o600 });
    });
  }

  listEvents(opts: { sinceTs?: number; kinds?: EventKind[]; limit?: number } = {}) {
    let ev = readLines<LedgerEvent>(this.f('events.jsonl'))
      .filter((e) => (opts.sinceTs === undefined || e.ts >= opts.sinceTs) && (!opts.kinds?.length || opts.kinds.includes(e.kind)))
      .sort((a, b) => a.ts - b.ts || (a.id ?? 0) - (b.id ?? 0));
    if (opts.limit) ev = ev.slice(-opts.limit);
    return ev;
  }

  getCursor(file: string) { return this.loadState().cursors[file] ?? null; }
  setCursor(file: string, offset: number, size: number) { this.mutate((s) => { s.cursors[file] = { offset, size }; }); }

  private rk(sessionId: string, agentId: string, key: string) { return `${sessionId}\u0000${agentId}\u0000${key}`; }
  getReadCache(sessionId: string, agentId: string, key: string) {
    return this.loadState().readCache[this.rk(sessionId, agentId, key)] ?? null;
  }
  putReadCache(e: ReadCacheEntry) { this.mutate((s) => { s.readCache[this.rk(e.sessionId, e.agentId, e.key)] = e; }); }
  clearReadCache(sessionId: string, agentId?: string) {
    return this.mutate((s) => {
      let n = 0;
      for (const [k, v] of Object.entries(s.readCache)) {
        if (v.sessionId === sessionId && (!agentId || v.agentId === agentId)) { delete s.readCache[k]; n++; }
      }
      return n;
    });
  }
  pruneReadCache(olderThanTs: number) {
    return this.mutate((s) => {
      let n = 0;
      for (const [k, v] of Object.entries(s.readCache)) if (v.ts < olderThanTs) { delete s.readCache[k]; n++; }
      return n;
    });
  }

  touchWorkingSet(e: WorkingSetEntry) { this.mutate((s) => { s.workingSet[`${e.projectHash}\u0000${e.relPath}`] = e; }); }
  getWorkingSet(projectHash: string, limit: number) {
    return Object.values(this.loadState().workingSet).filter((w) => w.projectHash === projectHash).sort((a, b) => b.ts - a.ts).slice(0, limit);
  }

  addPerf(sample: PerfSample) {
    this.locked(() => fs.appendFileSync(this.f('perf.jsonl'), JSON.stringify(sample) + '\n', { mode: 0o600 }));
  }
  perfStats(sinceTs = 0): PerfStat[] {
    return computePerfStats(readLines<PerfSample>(this.f('perf.jsonl')).filter((p) => p.ts >= sinceTs));
  }

  addModeChange(ts: number, mode: Mode) { this.mutate((s) => { s.modeHistory.push({ ts, mode }); }); }
  modeHistory() { return [...this.loadState().modeHistory].sort((a, b) => a.ts - b.ts); }

  getMeta(key: string) { return this.loadState().meta[key] ?? null; }
  setMeta(key: string, value: string) { this.mutate((s) => { s.meta[key] = value; }); }

  resetAll() {
    this.locked(() => {
      for (const n of ['usage.jsonl', 'events.jsonl', 'perf.jsonl']) { try { fs.unlinkSync(this.f(n)); } catch { /* ignore */ } }
      // Keep transcript cursors (so already-counted usage is not re-ingested) and mode history.
      const prev = this.loadState();
      this.saveState({ ...emptyState(), cursors: prev.cursors, modeHistory: prev.modeHistory, nextEventId: prev.nextEventId });
    });
  }

  close() { /* nothing to release */ }
}
