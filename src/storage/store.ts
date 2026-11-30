import type { LedgerEvent, Mode, PerfSample, ReadCacheEntry, UsageRecord, WorkingSetEntry, EventKind } from '../core/types';

export interface PerfStat {
  event: string;
  count: number;
  avgMs: number;
  p95Ms: number;
}

/**
 * Persistence contract. Both backends implement identical semantics and are
 * exercised by the same test-suite (tests/storage.test.ts).
 *
 * Invariants:
 *  - `upsertUsage` is idempotent per messageId; token fields merge with MAX so
 *    re-ingesting a transcript (or its streamed duplicate lines) never double counts.
 *  - No method stores prompt text, response text or file contents.
 */
export interface Store {
  readonly backend: 'sqlite' | 'jsonl';
  readonly schemaVersion: number;

  upsertUsage(rows: UsageRecord[]): { inserted: number; updated: number };
  listUsage(opts?: { sinceTs?: number; sessionId?: string }): UsageRecord[];

  addEvent(e: LedgerEvent): void;
  listEvents(opts?: { sinceTs?: number; kinds?: EventKind[]; limit?: number }): LedgerEvent[];

  getCursor(file: string): { offset: number; size: number } | null;
  setCursor(file: string, offset: number, size: number): void;

  getReadCache(sessionId: string, agentId: string, key: string): ReadCacheEntry | null;
  putReadCache(e: ReadCacheEntry): void;
  clearReadCache(sessionId: string, agentId?: string): number;
  pruneReadCache(olderThanTs: number): number;

  touchWorkingSet(e: WorkingSetEntry): void;
  getWorkingSet(projectHash: string, limit: number): WorkingSetEntry[];

  addPerf(s: PerfSample): void;
  perfStats(sinceTs?: number): PerfStat[];

  addModeChange(ts: number, mode: Mode): void;
  modeHistory(): { ts: number; mode: Mode }[];

  getMeta(key: string): string | null;
  setMeta(key: string, value: string): void;

  /** Delete statistics (usage, events, meta, caches). Keeps transcript cursors and mode history; config untouched. */
  resetAll(): void;
  close(): void;
}

export function computePerfStats(samples: PerfSample[]): PerfStat[] {
  const by = new Map<string, number[]>();
  for (const s of samples) {
    const arr = by.get(s.event) ?? [];
    arr.push(s.ms);
    by.set(s.event, arr);
  }
  return [...by.entries()].map(([event, arr]) => {
    arr.sort((a, b) => a - b);
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    const p95 = arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.95))];
    return { event, count: arr.length, avgMs: Math.round(avg * 10) / 10, p95Ms: Math.round(p95 * 10) / 10 };
  }).sort((a, b) => b.count - a.count);
}
