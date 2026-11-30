import fs from 'node:fs';
import { paths, writeFileAtomic, logError } from './paths';
import { Mode, MODES } from './types';
import { ValidationError, oneOf, toNonNegInt } from '../security/validate';

export type BudgetPeriod = 'daily' | 'weekly' | 'monthly';
export const BUDGET_PERIODS: readonly BudgetPeriod[] = ['daily', 'weekly', 'monthly'];

export interface Config {
  schema: 1;
  mode: Mode;
  /** Personal token budgets (null = not set). Counted with `budgetMetric`. */
  budgets: Record<BudgetPeriod, number | null>;
  /** `total` counts every observed token; `excludeCacheRead` ignores cheap cache reads. */
  budgetMetric: 'total' | 'excludeCacheRead';
  verbosity: 'concise' | 'normal';
  /** Context window used for context-utilization warnings. */
  contextWindow: number;
  contextWarnPct: number;
  /** Block an identical re-read of an unchanged file once per session (stock/auto). */
  readGuard: boolean;
  /** Bash output size (chars) that triggers a large-output advisory. */
  largeOutputChars: number;
  /** Re-inject the last session's working set at session start (stock/auto). */
  workingSet: boolean;
  /** Show project folder names in reports; when false only short hashes are shown. */
  showProjectNames: boolean;
  dashboardPort: number;
  /** Hypothetical rollover simulator. Purely illustrative; never affects real limits. */
  simulator: { enabled: boolean; dailyAllowance: number; maxBank: number; expiryDays: number };
  onboarded: boolean;
}

export const DEFAULT_CONFIG: Config = {
  schema: 1,
  mode: 'unstock',
  budgets: { daily: null, weekly: null, monthly: null },
  budgetMetric: 'excludeCacheRead',
  verbosity: 'concise',
  contextWindow: 200_000,
  contextWarnPct: 70,
  readGuard: true,
  largeOutputChars: 20_000,
  workingSet: true,
  showProjectNames: true,
  dashboardPort: 4777,
  simulator: { enabled: false, dailyAllowance: 0, maxBank: 0, expiryDays: 30 },
  onboarded: false,
};

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

/** Merge an untrusted object onto defaults, dropping anything invalid. */
export function sanitizeConfig(raw: unknown): Config {
  const c = clone(DEFAULT_CONFIG);
  if (!raw || typeof raw !== 'object') return c;
  const r = raw as Record<string, any>;
  const tryset = (fn: () => void) => { try { fn(); } catch { /* keep default */ } };
  tryset(() => { c.mode = oneOf(r.mode, MODES, 'mode'); });
  if (r.budgets && typeof r.budgets === 'object') {
    for (const p of BUDGET_PERIODS) {
      tryset(() => { c.budgets[p] = r.budgets[p] === null ? null : toNonNegInt(r.budgets[p], p) || null; });
    }
  }
  tryset(() => { c.budgetMetric = oneOf(r.budgetMetric, ['total', 'excludeCacheRead'] as const, 'budgetMetric'); });
  tryset(() => { c.verbosity = oneOf(r.verbosity, ['concise', 'normal'] as const, 'verbosity'); });
  tryset(() => { c.contextWindow = Math.max(10_000, toNonNegInt(r.contextWindow, 'contextWindow', 10_000_000)); });
  tryset(() => { c.contextWarnPct = Math.min(99, Math.max(10, toNonNegInt(r.contextWarnPct, 'contextWarnPct', 100))); });
  if (typeof r.readGuard === 'boolean') c.readGuard = r.readGuard;
  if (typeof r.workingSet === 'boolean') c.workingSet = r.workingSet;
  if (typeof r.showProjectNames === 'boolean') c.showProjectNames = r.showProjectNames;
  if (typeof r.onboarded === 'boolean') c.onboarded = r.onboarded;
  tryset(() => { c.largeOutputChars = Math.max(1000, toNonNegInt(r.largeOutputChars, 'largeOutputChars', 10_000_000)); });
  tryset(() => { const p = toNonNegInt(r.dashboardPort, 'dashboardPort', 65535); if (p >= 1024) c.dashboardPort = p; });
  if (r.simulator && typeof r.simulator === 'object') {
    const s = r.simulator;
    if (typeof s.enabled === 'boolean') c.simulator.enabled = s.enabled;
    tryset(() => { c.simulator.dailyAllowance = toNonNegInt(s.dailyAllowance, 'dailyAllowance'); });
    tryset(() => { c.simulator.maxBank = toNonNegInt(s.maxBank, 'maxBank'); });
    tryset(() => { c.simulator.expiryDays = Math.max(1, toNonNegInt(s.expiryDays, 'expiryDays', 3650)); });
  }
  return c;
}

export function loadConfig(): Config {
  let text: string;
  try {
    text = fs.readFileSync(paths.config, 'utf8');
  } catch {
    return clone(DEFAULT_CONFIG);
  }
  try {
    return sanitizeConfig(JSON.parse(text));
  } catch (err) {
    // Corrupt config: keep a copy for recovery, fall back to defaults.
    logError('config', err);
    try { fs.copyFileSync(paths.config, `${paths.config}.corrupt-${Date.now()}`); } catch { /* ignore */ }
    return clone(DEFAULT_CONFIG);
  }
}

export function saveConfig(c: Config): void {
  writeFileAtomic(paths.config, JSON.stringify(sanitizeConfig(c), null, 2) + '\n');
}

export function updateConfig(mutator: (c: Config) => void): Config {
  const c = loadConfig();
  mutator(c);
  const clean = sanitizeConfig(c);
  saveConfig(clean);
  return clean;
}

/** Settable keys from the CLI / dashboard (`tokenstock config set <key> <value>`). */
export const SETTABLE_KEYS = [
  'budgetMetric', 'verbosity', 'contextWindow', 'contextWarnPct', 'readGuard', 'largeOutputChars',
  'workingSet', 'showProjectNames', 'dashboardPort',
  'simulator.enabled', 'simulator.dailyAllowance', 'simulator.maxBank', 'simulator.expiryDays',
] as const;
export type SettableKey = typeof SETTABLE_KEYS[number];

export function setConfigValue(c: Config, key: string, value: unknown): Config {
  const k = oneOf(key, SETTABLE_KEYS, 'key');
  const asBool = (v: unknown) => {
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === 'on' || v === '1') return true;
    if (v === 'false' || v === 'off' || v === '0') return false;
    throw new ValidationError(`${k} must be true or false`);
  };
  const next = clone(c) as any;
  switch (k) {
    case 'budgetMetric': next.budgetMetric = oneOf(value, ['total', 'excludeCacheRead'] as const, k); break;
    case 'verbosity': next.verbosity = oneOf(value, ['concise', 'normal'] as const, k); break;
    case 'readGuard': case 'workingSet': case 'showProjectNames': next[k] = asBool(value); break;
    case 'simulator.enabled': next.simulator.enabled = asBool(value); break;
    case 'simulator.dailyAllowance': next.simulator.dailyAllowance = toNonNegInt(value, k); break;
    case 'simulator.maxBank': next.simulator.maxBank = toNonNegInt(value, k); break;
    case 'simulator.expiryDays': next.simulator.expiryDays = toNonNegInt(value, k, 3650); break;
    default: next[k] = toNonNegInt(value, k, 10_000_000);
  }
  const clean = sanitizeConfig(next);
  if ((clean as any)[k] !== undefined && k.indexOf('.') < 0 && JSON.stringify((clean as any)[k]) !== JSON.stringify(next[k])) {
    throw new ValidationError(`${k}: value out of range`);
  }
  return clean;
}
