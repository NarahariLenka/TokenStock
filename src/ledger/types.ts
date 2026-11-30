// Shared between the CLI, the dashboard server and the React dashboard (type-only).
import type { Mode, Totals, LedgerEvent } from '../core/types';
import type { PerfStat } from '../storage/store';
import type { SimulationDay } from '../banking/simulation';
import type { BankBalance } from '../banking/provider';

export interface DailyPoint extends Totals { day: string; }
export interface Breakdown extends Totals { key: string; label: string; share: number; }

export interface BudgetStatus {
  period: 'daily' | 'weekly' | 'monthly';
  limit: number;
  used: number;
  pct: number;
  /** Linear projection to the end of the period (null when too little data). */
  projected: number | null;
}

export interface EfficiencyComponent {
  name: string;
  value: number; // 0..1
  weight: number; // effective weight after excluding unavailable components
  available: boolean;
  explanation: string;
}

export interface Summary {
  generatedAt: string;
  version: string;
  backend: 'sqlite' | 'jsonl';
  mode: Mode;
  hasData: boolean;
  firstDay: string | null;
  lastDay: string | null;
  today: string;
  sessions: number;
  lifetime: Totals;
  todayTotals: Totals;
  week: Totals;
  month: Totals;
  /** Previous comparable periods, for historical comparison. */
  prevWeek: Totals;
  prevMonth: Totals;
  daily: DailyPoint[];
  activity: { activeDays: number; inactiveDays: number; trackedDays: number; currentStreak: number; longestStreak: number; lastActiveDay: string | null };
  byModel: Breakdown[];
  byProject: Breakdown[];
  byMode: (Breakdown & { avgOutputPerMessage: number })[];
  cache: { hitRatio: number | null; reads: number; creations: number };
  savings: {
    /** ESTIMATE. Tokens TokenStock prevented from entering context (gross). */
    grossEstimated: number;
    /** Estimated tokens of blocked reads that were retried anyway (not saved). */
    retried: number;
    /** Estimated tokens TokenStock injected (guidance, warnings, deny reasons). */
    overhead: number;
    /** gross − retried − overhead. Can be negative. */
    netEstimated: number;
    blockedReads: number;
    events: number;
  };
  overhead: { injectedTokensEst: number; hooks: PerfStat[] };
  budgets: BudgetStatus[];
  budgetMetric: 'total' | 'excludeCacheRead';
  forecast: { avgDaily7: number | null; next7Days: number | null; monthProjected: number | null };
  efficiency: { score: number | null; components: EfficiencyComponent[] };
  contextLatest: { tokens: number; window: number; pct: number } | null;
  recentEvents: LedgerEvent[];
  eventCounts: Record<string, number>;
  simulator: null | { params: { dailyAllowance: number; maxBank: number; expiryDays: number }; days: SimulationDay[]; final: BankBalance; uncovered: number };
  dataNotes: string[];
}
