import type { Summary } from '../ledger/types';
import type { UsageRecord, LedgerEvent, Totals } from '../core/types';
import { fmtTokens, fmtPct } from '../core/format';

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function usageToCsv(rows: UsageRecord[]): string {
  const head = ['timestamp', 'day', 'session_id', 'agent_id', 'project', 'project_hash', 'model', 'mode', 'input_tokens', 'output_tokens', 'cache_creation_tokens', 'cache_read_tokens', 'total_tokens'];
  const lines = [head.join(',')];
  for (const r of rows) {
    lines.push([new Date(r.ts).toISOString(), r.day, r.sessionId, r.agentId, r.projectName, r.projectHash, r.model, r.mode,
      r.input, r.output, r.cacheCreation, r.cacheRead, r.input + r.output + r.cacheCreation + r.cacheRead].map(csvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

export function exportJson(summary: Summary, rows: UsageRecord[], events: LedgerEvent[]): string {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    tool: 'TokenStock',
    version: summary.version,
    notes: [
      'usage[] = observed token counts recorded by Claude Code in local transcripts.',
      'events[].estSaved = ESTIMATED tokens (≈4 chars/token); not observed usage and not redeemable credit.',
      'No prompts, responses or file contents are included.',
    ],
    summary,
    usage: rows,
    events,
  }, null, 2);
}

const totalsRow = (label: string, t: Totals) => `| ${label} | ${fmtTokens(t.input)} | ${fmtTokens(t.output)} | ${fmtTokens(t.cacheCreation)} | ${fmtTokens(t.cacheRead)} | **${fmtTokens(t.total)}** | ${t.messages} |`;

export function markdownReport(s: Summary, period: 'today' | 'week' | 'month' | 'all'): string {
  const out: string[] = [];
  out.push(`# TokenStock usage report`);
  out.push('');
  out.push(`Generated ${s.generatedAt} · TokenStock ${s.version} · mode **${s.mode}** · period **${period}**`);
  out.push('');
  out.push('> Observed figures come from token counts Claude Code records locally. "Estimated" figures are approximations (≈4 chars/token) and are **not** spendable Claude credit. TokenStock is not affiliated with Anthropic.');
  out.push('');
  out.push('## Observed consumption');
  out.push('');
  out.push('| Period | Input | Output | Cache write | Cache read | Total | Requests |');
  out.push('|---|---:|---:|---:|---:|---:|---:|');
  out.push(totalsRow('Today', s.todayTotals));
  if (period !== 'today') out.push(totalsRow('This week', s.week), totalsRow('Previous week (same span)', s.prevWeek));
  if (period === 'month' || period === 'all') out.push(totalsRow('This month', s.month), totalsRow('Previous month (same span)', s.prevMonth));
  if (period === 'all') out.push(totalsRow('Lifetime', s.lifetime));
  out.push('');
  out.push('## Activity');
  out.push('');
  out.push(`- Tracking since: ${s.firstDay ?? '—'} (${s.activity.trackedDays} days)`);
  out.push(`- Active days: ${s.activity.activeDays} · Inactive days: ${s.activity.inactiveDays}`);
  out.push(`- Current streak: ${s.activity.currentStreak} · Longest streak: ${s.activity.longestStreak}`);
  out.push(`- Sessions: ${s.sessions}`);
  out.push('');
  out.push('## Estimated savings (TokenStock interventions)');
  out.push('');
  out.push(`- Duplicate reads blocked: ${s.savings.blockedReads} → ~${fmtTokens(s.savings.grossEstimated)} tokens kept out of context (estimate)`);
  out.push(`- Blocked reads retried anyway: ~${fmtTokens(s.savings.retried)} tokens`);
  out.push(`- TokenStock overhead (injected guidance/warnings): ~${fmtTokens(s.savings.overhead)} tokens`);
  out.push(`- **Net estimated: ${fmtTokens(s.savings.netEstimated)} tokens**`);
  out.push('');
  out.push('## Cache performance');
  out.push('');
  out.push(`- Cache hit ratio: ${fmtPct(s.cache.hitRatio, 1)} (cache reads ${fmtTokens(s.cache.reads)}, cache writes ${fmtTokens(s.cache.creations)})`);
  out.push('');
  const breakdownTable = (title: string, rows: Summary['byModel']) => {
    out.push(`## ${title}`, '', '| Name | Total | Share | Requests |', '|---|---:|---:|---:|');
    for (const b of rows.slice(0, 15)) out.push(`| ${b.label} | ${fmtTokens(b.total)} | ${fmtPct(b.share, 1)} | ${b.messages} |`);
    if (!rows.length) out.push('| — | — | — | — |');
    out.push('');
  };
  breakdownTable('By model', s.byModel);
  breakdownTable('By project', s.byProject);
  out.push('## By operating mode (observational, not causal)', '', '| Mode | Total | Requests | Avg output / request |', '|---|---:|---:|---:|');
  for (const b of s.byMode) out.push(`| ${b.label} | ${fmtTokens(b.total)} | ${b.messages} | ${fmtTokens(b.avgOutputPerMessage)} |`);
  out.push('');
  if (s.budgets.length) {
    out.push('## Budgets', '', `Metric: ${s.budgetMetric === 'total' ? 'all observed tokens' : 'all tokens except cache reads'}`, '', '| Period | Used | Limit | % | Projected |', '|---|---:|---:|---:|---:|');
    for (const b of s.budgets) out.push(`| ${b.period} | ${fmtTokens(b.used)} | ${fmtTokens(b.limit)} | ${fmtPct(b.pct)} | ${fmtTokens(b.projected)} |`);
    out.push('');
  }
  out.push('## Forecast', '', `- 7-day average: ${fmtTokens(s.forecast.avgDaily7)} / day`, `- Next 7 days (linear): ${fmtTokens(s.forecast.next7Days)}`, `- Month projection: ${fmtTokens(s.forecast.monthProjected)}`, '');
  out.push('## Efficiency score', '', `Score: **${s.efficiency.score ?? '—'}** / 100`, '', '| Component | Value | Weight | Definition |', '|---|---:|---:|---|');
  for (const c of s.efficiency.components) out.push(`| ${c.name} | ${c.available ? fmtPct(c.value) : 'n/a'} | ${fmtPct(c.weight)} | ${c.explanation} |`);
  out.push('');
  out.push('## Plugin overhead', '', '| Hook | Calls | Avg ms | p95 ms |', '|---|---:|---:|---:|');
  for (const h of s.overhead.hooks) out.push(`| ${h.event} | ${h.count} | ${h.avgMs} | ${h.p95Ms} |`);
  out.push('');
  out.push('## Data notes', '', ...s.dataNotes.map((n) => `- ${n}`), '');
  return out.join('\n');
}
