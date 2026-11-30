import type { Totals, UsageRecord, LedgerEvent } from '../core/types';
import type { Config } from '../core/config';
import type { Store } from '../storage/store';
import type { Summary, Breakdown, DailyPoint, BudgetStatus, EfficiencyComponent } from './types';
import { localDay, addDays, weekStart, monthStart, daysInMonth, daysBetween, dayRange } from '../core/time';
import { HypotheticalSimulationProvider } from '../banking/simulation';
import { VERSION } from '../core/version';

export const zero = (): Totals => ({ input: 0, output: 0, cacheCreation: 0, cacheRead: 0, total: 0, messages: 0 });

export function addTo(t: Totals, r: UsageRecord): Totals {
  t.input += r.input;
  t.output += r.output;
  t.cacheCreation += r.cacheCreation;
  t.cacheRead += r.cacheRead;
  t.total += r.input + r.output + r.cacheCreation + r.cacheRead;
  t.messages += 1;
  return t;
}

export function sumRows(rows: UsageRecord[]): Totals {
  const t = zero();
  for (const r of rows) addTo(t, r);
  return t;
}

/** Tokens counted against budgets. */
export function budgetTokens(t: Totals, metric: Config['budgetMetric']): number {
  return metric === 'total' ? t.total : t.total - t.cacheRead;
}

function breakdown(rows: UsageRecord[], keyFn: (r: UsageRecord) => string, labelFn: (r: UsageRecord) => string): Breakdown[] {
  const m = new Map<string, Breakdown>();
  let all = 0;
  for (const r of rows) {
    const k = keyFn(r);
    let b = m.get(k);
    if (!b) { b = { key: k, label: labelFn(r), share: 0, ...zero() }; m.set(k, b); }
    addTo(b, r);
    all += r.input + r.output + r.cacheCreation + r.cacheRead;
  }
  const out = [...m.values()].sort((a, b) => b.total - a.total);
  for (const b of out) b.share = all ? b.total / all : 0;
  return out;
}

export function streaks(activeDays: Set<string>, today: string): { current: number; longest: number } {
  const sorted = [...activeDays].sort();
  let longest = 0, run = 0, prev: string | null = null;
  for (const d of sorted) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  let current = 0;
  let d = activeDays.has(today) ? today : addDays(today, -1); // today not over yet
  while (activeDays.has(d)) { current++; d = addDays(d, -1); }
  return { current, longest };
}

export interface SummaryOptions {
  now?: number;
  days?: number; // daily series length
}

/** Build the full analytics summary from the ledger. Pure aggregation of recorded data — nothing is invented. */
export function buildSummary(store: Store, config: Config, opts: SummaryOptions = {}): Summary {
  const now = opts.now ?? Date.now();
  const today = localDay(now);
  const rows = store.listUsage();
  const events = store.listEvents();
  const notes: string[] = [];

  const lifetime = sumRows(rows);
  const days = new Map<string, Totals>();
  const sessions = new Set<string>();
  for (const r of rows) {
    sessions.add(r.sessionId);
    addTo(days.get(r.day) ?? (days.set(r.day, zero()), days.get(r.day)!), r);
  }
  const activeSet = new Set(days.keys());
  const sortedDays = [...activeSet].sort();
  const firstDay = sortedDays[0] ?? null;
  const lastDay = sortedDays[sortedDays.length - 1] ?? null;

  const inRange = (from: string, to: string) => {
    const t = zero();
    for (const [d, v] of days) if (d >= from && d <= to) {
      t.input += v.input; t.output += v.output; t.cacheCreation += v.cacheCreation; t.cacheRead += v.cacheRead; t.total += v.total; t.messages += v.messages;
    }
    return t;
  };
  const ws = weekStart(today), ms = monthStart(today);
  const prevWs = addDays(ws, -7);
  const prevMs = monthStart(addDays(ms, -1));
  const elapsedInMonth = daysBetween(ms, today) + 1;
  const prevMonthSameSpanEnd = addDays(prevMs, Math.min(elapsedInMonth, daysInMonth(prevMs)) - 1);

  const span = Math.max(1, opts.days ?? 30);
  const seriesFrom = addDays(today, -(span - 1));
  const daily: DailyPoint[] = dayRange(seriesFrom, today).map((d) => ({ day: d, ...(days.get(d) ?? zero()) }));

  const trackedDays = firstDay ? daysBetween(firstDay, today) + 1 : 0;
  const st = streaks(activeSet, today);

  // Breakdowns
  const byModel = breakdown(rows, (r) => r.model, (r) => r.model);
  const byProject = breakdown(rows, (r) => r.projectHash, (r) => (config.showProjectNames ? r.projectName : `project-${r.projectHash.slice(0, 6)}`));
  const byMode = breakdown(rows, (r) => r.mode, (r) => r.mode).map((b) => ({ ...b, avgOutputPerMessage: b.messages ? Math.round(b.output / b.messages) : 0 }));

  // Cache
  const inputSide = lifetime.input + lifetime.cacheCreation + lifetime.cacheRead;
  const hitRatio = inputSide ? lifetime.cacheRead / inputSide : null;

  // Savings (estimates only, from recorded events)
  let gross = 0, retried = 0, overhead = 0, blocked = 0;
  const eventCounts: Record<string, number> = {};
  for (const e of events) {
    eventCounts[e.kind] = (eventCounts[e.kind] ?? 0) + 1;
    overhead += e.overheadTokens;
    if (e.kind === 'duplicate_read_blocked') { gross += e.estSaved; blocked++; }
    if (e.kind === 'duplicate_read_allowed') retried += Math.abs(e.estSaved);
  }

  // Budgets
  const budgets: BudgetStatus[] = [];
  const metric = config.budgetMetric;
  const periodDefs = [
    { period: 'daily' as const, from: today, len: 1, elapsed: 1 },
    { period: 'weekly' as const, from: ws, len: 7, elapsed: daysBetween(ws, today) + 1 },
    { period: 'monthly' as const, from: ms, len: daysInMonth(today), elapsed: elapsedInMonth },
  ];
  for (const p of periodDefs) {
    const limit = config.budgets[p.period];
    if (!limit) continue;
    const used = budgetTokens(inRange(p.from, today), metric);
    const projected = p.period === 'daily' ? null : p.elapsed >= 2 ? Math.round((used / p.elapsed) * p.len) : null;
    budgets.push({ period: p.period, limit, used, pct: used / limit, projected });
  }

  // Forecast: 7-day moving average of observed days (inactive days count as 0).
  const last7 = dayRange(addDays(today, -6), today).map((d) => (days.get(d)?.total ?? 0));
  const haveWeek = firstDay !== null && daysBetween(firstDay, today) >= 6;
  const avgDaily7 = haveWeek ? Math.round(last7.reduce((a, b) => a + b, 0) / 7) : null;
  const monthSoFar = inRange(ms, today).total;
  const forecast = {
    avgDaily7,
    next7Days: avgDaily7 !== null ? avgDaily7 * 7 : null,
    monthProjected: elapsedInMonth >= 3 && firstDay !== null && firstDay <= addDays(today, -2) ? Math.round((monthSoFar / elapsedInMonth) * daysInMonth(today)) : null,
  };
  if (!haveWeek) notes.push('Forecasts need at least 7 days of history.');

  // Efficiency score — transparent, documented weights (docs/METHODOLOGY.md).
  const comps: EfficiencyComponent[] = [];
  comps.push({
    name: 'Cache reuse', value: hitRatio ?? 0, weight: 0.5, available: hitRatio !== null,
    explanation: 'cache_read ÷ (input + cache_creation + cache_read). Higher means more context was served from prompt cache.',
  });
  const readsTracked = (eventCounts['duplicate_read_blocked'] ?? 0) + (eventCounts['duplicate_read_allowed'] ?? 0);
  const blockedNotRetried = Math.max(0, blocked - (eventCounts['duplicate_read_allowed'] ?? 0));
  comps.push({
    name: 'Duplicate-read avoidance', value: blocked ? blockedNotRetried / blocked : 0, weight: 0.2, available: readsTracked > 0,
    explanation: 'Share of blocked duplicate reads that did not need to be retried.',
  });
  const budgetVals = budgets.map((b) => (b.pct <= 1 ? 1 : Math.max(0, 2 - b.pct)));
  comps.push({
    name: 'Budget adherence', value: budgetVals.length ? budgetVals.reduce((a, b) => a + b, 0) / budgetVals.length : 0, weight: 0.3, available: budgetVals.length > 0,
    explanation: '1.0 when every configured budget is within its limit; declines linearly to 0 at 200% of a limit.',
  });
  const availW = comps.filter((c) => c.available).reduce((a, c) => a + c.weight, 0);
  for (const c of comps) c.weight = c.available && availW ? c.weight / availW : 0;
  const score = availW ? Math.round(100 * comps.reduce((a, c) => a + (c.available ? c.value * c.weight : 0), 0)) : null;

  // Latest context size (main agent of the most recent session)
  let contextLatest: Summary['contextLatest'] = null;
  const lastMain = [...rows].reverse().find((r) => r.agentId === 'main');
  if (lastMain) {
    const tokens = lastMain.input + lastMain.cacheCreation + lastMain.cacheRead;
    contextLatest = { tokens, window: config.contextWindow, pct: tokens / config.contextWindow };
  }

  // Hypothetical simulator
  let simulator: Summary['simulator'] = null;
  if (config.simulator.enabled && config.simulator.dailyAllowance > 0 && firstDay) {
    const sim = new HypotheticalSimulationProvider(config.simulator);
    const used = new Map<string, number>();
    for (const [d, t] of days) used.set(d, budgetTokens(t, metric));
    const from = daysBetween(firstDay, today) > 365 ? addDays(today, -365) : firstDay;
    const r = sim.run(from, today, used);
    simulator = { params: { ...config.simulator }, days: r.days.slice(-90), final: r.final, uncovered: r.uncovered };
  }

  if (!rows.length) notes.push('No usage recorded yet. Usage is captured automatically after each Claude Code turn (or run `tokenstock import` to backfill local history).');
  notes.push('Observed usage comes from token counts Claude Code writes to local transcripts. Savings figures are estimates (≈4 characters per token).');

  const recentEvents: LedgerEvent[] = events.filter((e) => e.kind !== 'guidance_injected').slice(-50).reverse();

  return {
    generatedAt: new Date(now).toISOString(),
    version: VERSION,
    backend: store.backend,
    mode: config.mode,
    hasData: rows.length > 0,
    firstDay, lastDay, today,
    sessions: sessions.size,
    lifetime,
    todayTotals: inRange(today, today),
    week: inRange(ws, today),
    month: inRange(ms, today),
    prevWeek: inRange(prevWs, addDays(prevWs, daysBetween(ws, today))),
    prevMonth: inRange(prevMs, prevMonthSameSpanEnd),
    daily,
    activity: { activeDays: activeSet.size, inactiveDays: Math.max(0, trackedDays - activeSet.size), trackedDays, currentStreak: st.current, longestStreak: st.longest, lastActiveDay: lastDay },
    byModel, byProject, byMode,
    cache: { hitRatio, reads: lifetime.cacheRead, creations: lifetime.cacheCreation },
    savings: { grossEstimated: gross, retried, overhead, netEstimated: gross - retried - overhead, blockedReads: blocked, events: events.length },
    overhead: { injectedTokensEst: overhead, hooks: store.perfStats() },
    budgets, budgetMetric: metric,
    forecast,
    efficiency: { score, components: comps },
    contextLatest,
    recentEvents,
    eventCounts,
    simulator,
    dataNotes: notes,
  };
}
