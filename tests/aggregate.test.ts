import { describe, it, expect, beforeEach } from 'vitest';
import { buildSummary, streaks } from '../src/ledger/aggregate';
import { openStore } from '../src/storage/index';
import { DEFAULT_CONFIG, Config } from '../src/core/config';
import { localDay, addDays, dayToDate } from '../src/core/time';
import type { UsageRecord } from '../src/core/types';
import type { Store } from '../src/storage/store';
import { useTempHome } from './helpers';

const NOW = new Date(2026, 10, 18, 15, 0, 0).getTime(); // Wed 18 Nov 2026 local
const TODAY = localDay(NOW);
const cfg = (over: Partial<Config> = {}): Config => ({ ...JSON.parse(JSON.stringify(DEFAULT_CONFIG)), ...over });
let n = 0;
const row = (day: string, over: Partial<UsageRecord> = {}): UsageRecord => {
  const ts = dayToDate(day).getTime() + 12 * 3600_000;
  return { messageId: `m${n++}`, sessionId: 's', agentId: 'main', projectHash: 'h', projectName: 'proj', model: 'claude-x', ts, day, input: 10, output: 20, cacheCreation: 30, cacheRead: 40, mode: 'unstock', ...over };
};

describe('buildSummary', () => {
  let s: Store;
  beforeEach(() => { useTempHome(); s = openStore(); });

  it('reports an honest empty state', () => {
    const m = buildSummary(s, cfg(), { now: NOW });
    expect(m.hasData).toBe(false);
    expect(m.lifetime.total).toBe(0);
    expect(m.efficiency.score).toBeNull();
    expect(m.forecast.avgDaily7).toBeNull();
    expect(m.dataNotes.join(' ')).toMatch(/No usage recorded yet/);
  });

  it('computes period totals, activity and inactivity without inventing usage', () => {
    s.upsertUsage([row(addDays(TODAY, -9)), row(addDays(TODAY, -2)), row(addDays(TODAY, -1)), row(TODAY), row(TODAY)]);
    const m = buildSummary(s, cfg(), { now: NOW, days: 10 });
    expect(m.lifetime).toMatchObject({ input: 50, output: 100, cacheCreation: 150, cacheRead: 200, total: 500, messages: 5 });
    expect(m.todayTotals.total).toBe(200);
    expect(m.activity).toMatchObject({ activeDays: 4, trackedDays: 10, inactiveDays: 6, currentStreak: 3, longestStreak: 3 });
    expect(m.daily).toHaveLength(10);
    expect(m.daily.filter((d) => d.total === 0)).toHaveLength(6); // inactive days stay at zero
    expect(m.cache.hitRatio).toBeCloseTo(200 / (50 + 150 + 200));
  });

  it('computes budgets with the configured metric', () => {
    s.upsertUsage([row(TODAY, { input: 100, output: 100, cacheCreation: 0, cacheRead: 800 })]);
    const ex = buildSummary(s, cfg({ budgets: { daily: 1000, weekly: null, monthly: null } }), { now: NOW });
    expect(ex.budgets[0]).toMatchObject({ period: 'daily', used: 200, pct: 0.2 });
    const tot = buildSummary(s, cfg({ budgetMetric: 'total', budgets: { daily: 1000, weekly: null, monthly: null } }), { now: NOW });
    expect(tot.budgets[0].used).toBe(1000);
  });

  it('nets estimated savings against retries and overhead', () => {
    const e = (kind: any, estSaved: number, overheadTokens: number) => s.addEvent({ ts: NOW, day: TODAY, sessionId: 's', kind, mode: 'stock', estSaved, overheadTokens, detail: {} });
    e('duplicate_read_blocked', 1000, 60);
    e('duplicate_read_blocked', 500, 60);
    e('duplicate_read_allowed', -500, 0);
    e('session_start', 0, 200);
    const m = buildSummary(s, cfg(), { now: NOW });
    expect(m.savings).toMatchObject({ grossEstimated: 1500, retried: 500, overhead: 320, netEstimated: 680, blockedReads: 2 });
  });

  it('re-normalises efficiency weights over available components', () => {
    s.upsertUsage([row(TODAY, { input: 0, cacheCreation: 50, cacheRead: 50 })]);
    const m = buildSummary(s, cfg(), { now: NOW });
    const avail = m.efficiency.components.filter((c) => c.available);
    expect(avail.map((c) => c.name)).toEqual(['Cache reuse']);
    expect(avail[0].weight).toBe(1);
    expect(m.efficiency.score).toBe(50);
  });

  it('groups by model, project (with optional anonymisation) and mode', () => {
    s.upsertUsage([row(TODAY, { model: 'a', mode: 'stock' }), row(TODAY, { model: 'b', projectHash: 'abcdef123', projectName: 'secret-client' })]);
    const m = buildSummary(s, cfg({ showProjectNames: false }), { now: NOW });
    expect(m.byModel.map((b) => b.key).sort()).toEqual(['a', 'b']);
    expect(m.byProject.map((b) => b.label).join(' ')).not.toMatch(/secret-client/);
    expect(m.byMode.map((b) => b.key).sort()).toEqual(['stock', 'unstock']);
  });

  it('only runs the simulator when explicitly enabled and marks it hypothetical', () => {
    s.upsertUsage([row(addDays(TODAY, -3)), row(TODAY)]);
    expect(buildSummary(s, cfg(), { now: NOW }).simulator).toBeNull();
    const m = buildSummary(s, cfg({ simulator: { enabled: true, dailyAllowance: 1000, maxBank: 0, expiryDays: 30 } }), { now: NOW });
    expect(m.simulator!.final.hypothetical).toBe(true);
    expect(m.simulator!.days).toHaveLength(4);
  });
});

describe('streaks', () => {
  it('counts the current streak ending today or yesterday', () => {
    const t = '2026-11-18';
    expect(streaks(new Set(['2026-11-16', '2026-11-17']), t)).toEqual({ current: 2, longest: 2 });
    expect(streaks(new Set(['2026-11-10', '2026-11-18']), t)).toEqual({ current: 1, longest: 1 });
    expect(streaks(new Set(), t)).toEqual({ current: 0, longest: 0 });
  });
});
