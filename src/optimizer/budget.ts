import type { Config } from '../core/config';
import type { Store } from '../storage/store';
import type { BudgetStatus } from '../ledger/types';
import { localDay, weekStart, monthStart, dayToDate } from '../core/time';
import { sumRows, budgetTokens } from '../ledger/aggregate';

/** Fast budget check used by hooks (reads only the current month of usage). */
export function buildBudgetStatus(store: Store, config: Config, now = Date.now()): BudgetStatus[] {
  const periods = (['daily', 'weekly', 'monthly'] as const).filter((p) => config.budgets[p]);
  if (!periods.length) return [];
  const today = localDay(now);
  const ws = weekStart(today), ms = monthStart(today);
  const from = ws < ms ? ws : ms;
  const rows = store.listUsage({ sinceTs: dayToDate(from).getTime() });
  return periods.map((period) => {
    const start = period === 'daily' ? today : period === 'weekly' ? ws : ms;
    const used = budgetTokens(sumRows(rows.filter((r) => r.day >= start && r.day <= today)), config.budgetMetric);
    const limit = config.budgets[period]!;
    return { period, limit, used, pct: used / limit, projected: null };
  });
}
