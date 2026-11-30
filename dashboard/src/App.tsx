import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, isDemo, type Payload, type ConfigView } from './api';
import { StackedBars, Legend, RankBars, SegmentBar, Meter, AreaLine, type Series } from './components/charts';
import { fmtTokens, fmtPct } from '../../src/core/format';
import type { Totals } from '../../src/core/types';

type Theme = 'dark' | 'light';
const RANGES = [7, 30, 90] as const;
const MODE_INFO: Record<ConfigView['mode'], { label: string; desc: string }> = {
  stock: { label: 'Stock', desc: 'Conservation on: guidance, duplicate-read guard, warnings' },
  auto: { label: 'Smart', desc: 'Adaptive: effort scales with task, budget and context' },
  unstock: { label: 'Unstock', desc: 'Standard Claude Code behaviour; tracking only' },
};
const EVENT_LABEL: Record<string, string> = {
  duplicate_read_blocked: 'Duplicate read blocked', duplicate_read_allowed: 'Blocked read retried', large_output: 'Large output advisory',
  repeat_command: 'Repeated command', context_warning: 'Context warning', budget_warning: 'Budget warning', compaction: 'Compaction',
  session_start: 'Session start', session_end: 'Session end', mode_change: 'Mode change', reset: 'Statistics reset', import: 'History import',
};

function delta(cur: number, prev: number): { text: string; up: boolean } | null {
  if (!prev) return null;
  const d = (cur - prev) / prev;
  return { text: `${d >= 0 ? '+' : ''}${(d * 100).toFixed(0)}% vs prior period`, up: d >= 0 };
}

function Card({ title, subtitle, action, children, className = '' }: { title?: string; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 fade-in ${className}`} aria-label={title}>
      {(title || action) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

function Tag({ kind, children }: { kind: 'observed' | 'estimate' | 'hypothetical'; children?: ReactNode }) {
  const styles = {
    observed: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
    estimate: { bg: 'rgba(251,179,21,.14)', fg: '#c98a00' },
    hypothetical: { bg: 'rgba(152,135,239,.16)', fg: 'var(--s4)' },
  }[kind];
  return <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider" style={{ background: styles.bg, color: styles.fg }}>{children ?? kind}</span>;
}

function Kpi({ label, value, sub, tag, accent }: { label: string; value: string; sub?: ReactNode; tag?: 'observed' | 'estimate'; accent?: boolean }) {
  return (
    <div className="card p-4 fade-in">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium muted">{label}</span>
        {tag && <Tag kind={tag} />}
      </div>
      <div className="num mt-2 text-2xl font-semibold tracking-tight" style={accent ? { color: 'var(--accent)' } : undefined}>{value}</div>
      {sub && <div className="mt-1 text-xs muted">{sub}</div>}
    </div>
  );
}

function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl p-1" style={{ background: 'var(--surface-2)' }}>
      {options.map((o) => (
        <button key={String(o.value)} role="radio" aria-checked={o.value === value} title={o.title} onClick={() => onChange(o.value)}
          className="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
          style={o.value === value ? { background: 'var(--surface)', color: 'var(--text-1)', boxShadow: '0 1px 3px rgba(0,0,0,.18)' } : { color: 'var(--text-2)' }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 64 64" aria-hidden>
      <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#34d399" /><stop offset="1" stopColor="#059669" /></linearGradient></defs>
      <rect width="64" height="64" rx="16" fill="#0b1426" />
      <rect x="14" y="36" width="9" height="14" rx="2.5" fill="url(#lg)" opacity=".55" />
      <rect x="27.5" y="27" width="9" height="23" rx="2.5" fill="url(#lg)" opacity=".8" />
      <rect x="41" y="16" width="9" height="34" rx="2.5" fill="url(#lg)" />
    </svg>
  );
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => (new URLSearchParams(location.search).get('theme') as Theme | null) || (localStorage.getItem('tokenstock-theme') as Theme) ||(matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [includeCacheRead, setIncludeCacheRead] = useState(false);
  const [tableView, setTableView] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const demo = isDemo();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('tokenstock-theme', theme);
  }, [theme]);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await api.summary(days));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); setToast(msg); await load(); } catch (e) { setToast(`⚠ ${(e as Error).message}`); }
    setTimeout(() => setToast(null), 3200);
  };

  const series: Series[] = useMemo(() => [
    { key: 'output', label: 'Output', color: 'var(--s1)' },
    { key: 'input', label: 'Input', color: 'var(--s2)' },
    { key: 'cacheCreation', label: 'Cache write', color: 'var(--s3)' },
    ...(includeCacheRead ? [{ key: 'cacheRead', label: 'Cache read', color: 'var(--s4)' }] : []),
  ], [includeCacheRead]);

  if (loading && !data) return <Shell theme={theme} setTheme={setTheme} demo={demo}><LoadingState /></Shell>;
  if (error && !data) return <Shell theme={theme} setTheme={setTheme} demo={demo}><ErrorState message={error} retry={load} /></Shell>;
  if (!data) return null;
  const { summary: s, config: c } = data;
  const tot = (t: Totals) => (includeCacheRead ? t.total : t.total - t.cacheRead);

  return (
    <Shell theme={theme} setTheme={setTheme} demo={demo}>
      {/* Hero: mode + controls */}
      <div className="mb-6 overflow-hidden rounded-2xl p-6 text-white fade-in" style={{ background: 'var(--hero)' }}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="text-xs font-medium uppercase tracking-[0.18em] text-emerald-300/90">Operating mode</div>
            <div className="mt-1 flex items-center gap-3">
              <span className="text-3xl font-semibold tracking-tight">{MODE_INFO[c.mode].label}</span>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.mode === 'unstock' ? '#94a3b8' : '#34d399', boxShadow: c.mode === 'unstock' ? 'none' : '0 0 12px #34d399' }} aria-hidden />
            </div>
            <p className="mt-1 max-w-md text-sm text-slate-300">{MODE_INFO[c.mode].desc}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div role="radiogroup" aria-label="Operating mode" className="inline-flex rounded-xl bg-white/10 p-1 backdrop-blur">
              {(['stock', 'auto', 'unstock'] as const).map((m) => (
                <button key={m} role="radio" aria-checked={c.mode === m} disabled={demo}
                  onClick={() => act(() => api.setMode(m), `Mode set to ${MODE_INFO[m].label}`)}
                  className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${c.mode === m ? 'bg-white text-slate-900' : 'text-slate-200 hover:bg-white/10'} disabled:cursor-not-allowed`}>
                  {MODE_INFO[m].label}
                </button>
              ))}
            </div>
            <div className="text-right text-xs text-slate-300">
              <div>Tracking since <span className="text-white">{s.firstDay ?? '—'}</span></div>
              <div>{s.sessions} sessions · storage {s.backend}</div>
            </div>
          </div>
        </div>
      </div>

      {!s.hasData ? <EmptyState /> : (
        <>
          {/* KPIs */}
          <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Lifetime observed" value={fmtTokens(s.lifetime.total)} sub={`${s.lifetime.messages.toLocaleString()} requests`} tag="observed" />
            <Kpi label="Today" value={fmtTokens(s.todayTotals.total)} sub={`${fmtTokens(s.todayTotals.output)} output`} tag="observed" />
            <Kpi label="This week" value={fmtTokens(s.week.total)} sub={delta(s.week.total, s.prevWeek.total)?.text ?? 'No prior week data'} />
            <Kpi label="This month" value={fmtTokens(s.month.total)} sub={delta(s.month.total, s.prevMonth.total)?.text ?? 'No prior month data'} />
            <Kpi label="Net est. savings" value={fmtTokens(s.savings.netEstimated)} sub={`${s.savings.blockedReads} duplicate reads blocked`} tag="estimate" accent />
            <Kpi label="Cache hit ratio" value={fmtPct(s.cache.hitRatio, 1)} sub={`${s.activity.activeDays} active · ${s.activity.inactiveDays} inactive days`} />
          </div>

          {/* Trend */}
          <Card className="mb-6" title="Usage trend" subtitle={`Observed tokens per day · last ${days} days`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Segmented label="Range" value={days} onChange={(v) => { setDays(v); setLoading(true); }} options={RANGES.map((r) => ({ value: r, label: `${r}d` }))} />
                <Segmented label="Cache reads" value={includeCacheRead ? 'all' : 'nocr'} onChange={(v) => setIncludeCacheRead(v === 'all')}
                  options={[{ value: 'nocr', label: 'Excl. cache reads', title: 'Cache reads are cheap re-sends of cached context and usually dominate totals' }, { value: 'all', label: 'All tokens' }]} />
                <button onClick={() => setTableView((v) => !v)} className="rounded-lg px-3 py-1.5 text-xs font-medium" style={{ background: 'var(--surface-2)' }} aria-pressed={tableView}>{tableView ? 'Chart view' : 'Table view'}</button>
              </div>
            }>
            {tableView ? <TrendTable rows={s.daily} /> : (
              <>
                <div className="mb-3"><Legend series={series} /></div>
                <StackedBars rows={s.daily as any} series={series} label={`Daily observed tokens for the last ${days} days`} />
              </>
            )}
          </Card>

          <div className="mb-6 grid gap-6 lg:grid-cols-3">
            <Card title="Token mix" subtitle="Lifetime, observed">
              <SegmentBar parts={[
                { label: 'Output', value: s.lifetime.output, color: 'var(--s1)' },
                { label: 'Input', value: s.lifetime.input, color: 'var(--s2)' },
                { label: 'Cache write', value: s.lifetime.cacheCreation, color: 'var(--s3)' },
                { label: 'Cache read', value: s.lifetime.cacheRead, color: 'var(--s4)' },
              ]} />
              <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl p-3" style={{ background: 'var(--surface-2)' }}>
                  <div className="text-xs muted">Cache hit ratio</div>
                  <div className="num text-lg font-semibold">{fmtPct(s.cache.hitRatio, 1)}</div>
                </div>
                <div className="rounded-xl p-3" style={{ background: 'var(--surface-2)' }}>
                  <div className="text-xs muted">Latest context</div>
                  <div className="num text-lg font-semibold">{s.contextLatest ? `${fmtTokens(s.contextLatest.tokens)}` : '—'}</div>
                  {s.contextLatest && <div className="text-xs faint">{fmtPct(s.contextLatest.pct)} of {fmtTokens(s.contextLatest.window)}</div>}
                </div>
              </div>
            </Card>
            <Card title="By model" subtitle="Lifetime observed tokens">
              <RankBars color="var(--s2)" empty="No model data" items={s.byModel.slice(0, 6).map((b) => ({ label: b.label, value: b.total, sub: fmtPct(b.share) }))} />
            </Card>
            <Card title="By project" subtitle={c.showProjectNames ? 'Folder names (local only)' : 'Anonymised project ids'}>
              <RankBars color="var(--s1)" empty="No project data" items={s.byProject.slice(0, 6).map((b) => ({ label: b.label, value: b.total, sub: fmtPct(b.share) }))} />
            </Card>
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-3">
            <Card title="Estimated savings ledger" subtitle={<>Approximations (≈4 chars/token). <b>Not</b> spendable Claude credit.</>} action={<Tag kind="estimate" />}>
              <dl className="space-y-2 text-sm">
                <Row k="Kept out of context (blocked duplicate reads)" v={`+${fmtTokens(s.savings.grossEstimated)}`} />
                <Row k="Blocked reads retried anyway" v={`−${fmtTokens(s.savings.retried)}`} />
                <Row k="TokenStock overhead (injected text)" v={`−${fmtTokens(s.savings.overhead)}`} />
                <div className="border-t pt-2" style={{ borderColor: 'var(--border)' }}><Row k={<b>Net estimated</b>} v={<b style={{ color: 'var(--accent)' }}>{fmtTokens(s.savings.netEstimated)}</b>} /></div>
              </dl>
              <h3 className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wider faint">By mode (observational, not causal)</h3>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs faint"><th className="font-medium">Mode</th><th className="text-right font-medium">Requests</th><th className="text-right font-medium">Avg output</th></tr></thead>
                <tbody>{s.byMode.map((b) => <tr key={b.key}><td className="py-1 capitalize">{b.key === 'auto' ? 'smart' : b.key}</td><td className="num text-right">{b.messages.toLocaleString()}</td><td className="num text-right">{fmtTokens(b.avgOutputPerMessage)}</td></tr>)}</tbody>
              </table>
            </Card>
            <Card title="Efficiency score" subtitle="Transparent, weighted components">
              <div className="flex items-end gap-2">
                <span className="num text-5xl font-semibold tracking-tight" style={{ color: 'var(--accent)' }}>{s.efficiency.score ?? '—'}</span>
                <span className="mb-1.5 text-sm muted">/ 100</span>
              </div>
              <ul className="mt-4 space-y-3">
                {s.efficiency.components.map((comp) => (
                  <li key={comp.name} className="text-sm">
                    <div className="flex justify-between"><span>{comp.name}</span><span className="num muted">{comp.available ? `${fmtPct(comp.value)} × ${fmtPct(comp.weight)}` : 'n/a (no data)'}</span></div>
                    <p className="text-xs faint">{comp.explanation}</p>
                  </li>
                ))}
              </ul>
            </Card>
            <BudgetCard s={s} c={c} demo={demo} act={act} />
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-3">
            <Card title="Optimization history" subtitle="Recent TokenStock events (no file contents or prompts are stored)" className="lg:col-span-2">
              {s.recentEvents.length === 0 ? <p className="py-6 text-center text-sm muted">No optimization events yet. Enable Stock or Smart mode to start.</p> : (
                <ul className="max-h-80 divide-y overflow-auto pr-1 text-sm" style={{ borderColor: 'var(--border)' }}>
                  {s.recentEvents.slice(0, 40).map((e, i) => (
                    <li key={`${e.ts}-${i}`} className="flex items-center justify-between gap-3 py-2" style={{ borderColor: 'var(--border)' }}>
                      <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full" style={{ background: e.kind.includes('warning') ? 'var(--warning)' : e.estSaved > 0 ? 'var(--accent)' : 'var(--text-3)' }} />{EVENT_LABEL[e.kind] ?? e.kind}<span className="faint text-xs">· {e.mode === 'auto' ? 'smart' : e.mode}</span></span>
                      <span className="flex items-center gap-4"><span className="num text-xs" style={{ color: e.estSaved > 0 ? 'var(--accent)' : 'var(--text-3)' }}>{e.estSaved ? `${e.estSaved > 0 ? '+' : ''}${fmtTokens(e.estSaved)} est.` : ''}</span><time className="num text-xs faint">{new Date(e.ts).toLocaleString()}</time></span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Activity & forecast">
              <dl className="space-y-2 text-sm">
                <Row k="Active days" v={s.activity.activeDays} />
                <Row k="Inactive days" v={s.activity.inactiveDays} />
                <Row k="Current streak" v={`${s.activity.currentStreak} d`} />
                <Row k="Longest streak" v={`${s.activity.longestStreak} d`} />
                <Row k="7-day average" v={`${fmtTokens(s.forecast.avgDaily7)} / day`} />
                <Row k="Next 7 days (linear)" v={fmtTokens(s.forecast.next7Days)} />
                <Row k="Month projection" v={fmtTokens(s.forecast.monthProjected)} />
              </dl>
              <h3 className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wider faint">Plugin overhead (measured)</h3>
              <table className="w-full text-xs">
                <tbody>{s.overhead.hooks.slice(0, 6).map((h) => <tr key={h.event}><td className="py-0.5">{h.event}</td><td className="num text-right muted">{h.count}×</td><td className="num text-right">{h.avgMs} ms avg</td></tr>)}</tbody>
              </table>
              {!s.overhead.hooks.length && <p className="text-xs muted">No hook timings yet.</p>}
            </Card>
          </div>

          <SimulatorCard s={s} c={c} demo={demo} act={act} />
          <SettingsCard c={c} demo={demo} act={act} />

          <Card className="mb-6" title="About this data">
            <ul className="list-disc space-y-1 pl-5 text-sm muted">{s.dataNotes.map((n) => <li key={n}>{n}</li>)}</ul>
          </Card>
        </>
      )}

      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2 text-sm shadow-2xl fade-in" style={{ background: 'var(--text-1)', color: 'var(--page)' }}>{toast}</div>}
      {error && data && <div role="alert" className="fixed bottom-6 right-6 rounded-xl px-4 py-2 text-sm" style={{ background: 'var(--critical)', color: 'white' }}>Refresh failed: {error}</div>}
    </Shell>
  );
}

function Row({ k, v }: { k: ReactNode; v: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-4"><dt className="muted">{k}</dt><dd className="num">{v}</dd></div>;
}

function TrendTable({ rows }: { rows: Payload['summary']['daily'] }) {
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0" style={{ background: 'var(--surface)' }}><tr className="text-left text-xs faint">{['Day', 'Input', 'Output', 'Cache write', 'Cache read', 'Total', 'Requests'].map((h, i) => <th key={h} className={`py-1 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{[...rows].reverse().map((r) => (
          <tr key={r.day} className={r.messages ? '' : 'faint'}>
            <td className="py-1">{r.day}</td>{[r.input, r.output, r.cacheCreation, r.cacheRead, r.total].map((v, i) => <td key={i} className="num text-right">{fmtTokens(v)}</td>)}<td className="num text-right">{r.messages || 'inactive'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

type Act = (fn: () => Promise<unknown>, msg: string) => Promise<void>;

function BudgetCard({ s, c, demo, act }: { s: Payload['summary']; c: ConfigView; demo: boolean; act: Act }) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [amount, setAmount] = useState('');
  return (
    <Card title="Personal budgets" subtitle={`For awareness only — cannot change Anthropic's limits. Metric: ${s.budgetMetric === 'total' ? 'all tokens' : 'excl. cache reads'}`}>
      <div className="space-y-4">
        {(['daily', 'weekly', 'monthly'] as const).map((p) => {
          const b = s.budgets.find((x) => x.period === p);
          return (
            <div key={p}>
              <div className="mb-1 flex justify-between text-sm"><span className="capitalize">{p}</span><span className="num muted">{b ? `${fmtTokens(b.used)} / ${fmtTokens(b.limit)}` : 'not set'}</span></div>
              {b ? <Meter pct={b.pct} label={`${p} budget used`} /> : <div className="h-2.5 rounded-full" style={{ background: 'var(--surface-2)' }} />}
              {b?.projected ? <div className="text-xs faint">Projected: {fmtTokens(b.projected)}</div> : null}
            </div>
          );
        })}
      </div>
      <form className="mt-5 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); act(() => api.setBudget(period, amount.trim() || null), amount.trim() ? `${period} budget saved` : `${period} budget cleared`); setAmount(''); }}>
        <label className="sr-only" htmlFor="bp">Period</label>
        <select id="bp" value={period} onChange={(e) => setPeriod(e.target.value as any)} className="px-2 py-1.5 text-sm" disabled={demo}>
          <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
        </select>
        <label className="sr-only" htmlFor="ba">Amount</label>
        <input id="ba" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={c.budgets[period] ? String(c.budgets[period]) : 'e.g. 2m'} className="w-28 px-2 py-1.5 text-sm" disabled={demo} />
        <button type="submit" disabled={demo} className="rounded-lg px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50" style={{ background: 'var(--accent)' }}>{amount ? 'Save' : 'Clear'}</button>
      </form>
    </Card>
  );
}

function SimulatorCard({ s, c, demo, act }: { s: Payload['summary']; c: ConfigView; demo: boolean; act: Act }) {
  const [allow, setAllow] = useState(String(c.simulator.dailyAllowance || ''));
  const [max, setMax] = useState(String(c.simulator.maxBank || ''));
  const [exp, setExp] = useState(String(c.simulator.expiryDays));
  const save = async () => {
    await api.setConfig('simulator.dailyAllowance', allow || '0');
    await api.setConfig('simulator.maxBank', max || '0');
    await api.setConfig('simulator.expiryDays', exp || '30');
    await api.setConfig('simulator.enabled', true);
  };
  return (
    <Card className="mb-6" title="Token banking simulator" action={<Tag kind="hypothetical" />}
      subtitle={<>Illustrates how an <i>official</i> rollover feature might work, replaying your observed usage against an allowance <b>you</b> choose. Anthropic offers no rollover today; nothing here is real or redeemable.</>}>
      <form className="mb-4 flex flex-wrap items-end gap-3 text-sm" onSubmit={(e) => { e.preventDefault(); act(save, 'Simulator updated'); }}>
        {[['Hypothetical daily allowance', allow, setAllow, 'e.g. 2m'], ['Bank cap (0 = none)', max, setMax, 'e.g. 10m'], ['Expiry (days)', exp, setExp, '30']].map(([l, v, set, ph]) => (
          <label key={l as string} className="flex flex-col gap-1"><span className="text-xs muted">{l as string}</span>
            <input value={v as string} onChange={(e) => (set as (x: string) => void)(e.target.value)} placeholder={ph as string} className="w-40 px-2 py-1.5" disabled={demo} /></label>
        ))}
        <button type="submit" disabled={demo} className="rounded-lg px-3 py-2 font-medium text-white disabled:opacity-50" style={{ background: 'var(--s4)' }}>Run simulation</button>
        {c.simulator.enabled && <button type="button" disabled={demo} onClick={() => act(() => api.setConfig('simulator.enabled', false), 'Simulator hidden')} className="rounded-lg px-3 py-2 text-xs muted" style={{ background: 'var(--surface-2)' }}>Disable</button>}
      </form>
      {s.simulator ? (
        <div className="grid gap-6 lg:grid-cols-4">
          <div className="lg:col-span-3"><AreaLine points={s.simulator.days.map((d) => ({ x: d.day, y: d.balance }))} color="var(--s4)" label="Hypothetical bank balance over time" valueLabel="Hypothetical balance" /></div>
          <dl className="space-y-2 text-sm">
            <Row k="Hypothetical balance" v={fmtTokens(s.simulator.final.balance)} />
            <Row k="Expired (simulated)" v={fmtTokens(s.simulator.final.expired)} />
            <Row k="Usage not covered" v={fmtTokens(s.simulator.uncovered)} />
            <Row k="Open lots" v={s.simulator.final.lots.length} />
          </dl>
        </div>
      ) : <p className="text-sm muted">Enter a hypothetical daily allowance to run the simulation.</p>}
    </Card>
  );
}

function SettingsCard({ c, demo, act }: { c: ConfigView; demo: boolean; act: Act }) {
  const toggle = (key: string, label: string, value: boolean, help: string) => (
    <label className="flex items-start justify-between gap-4 py-2">
      <span><span className="text-sm">{label}</span><span className="block text-xs faint">{help}</span></span>
      <input type="checkbox" checked={value} disabled={demo} onChange={(e) => act(() => api.setConfig(key, e.target.checked), `${label} ${e.target.checked ? 'on' : 'off'}`)} className="mt-1 h-4 w-4 accent-emerald-500" />
    </label>
  );
  return (
    <Card className="mb-6" title="Settings & export" subtitle="Stored locally in ~/.tokenstock/config.json"
      action={<div className="flex gap-2">
        <a href={api.exportUrl('csv')} className="rounded-lg px-3 py-1.5 text-xs font-medium" style={{ background: 'var(--surface-2)' }}>Export CSV</a>
        <a href={api.exportUrl('json')} className="rounded-lg px-3 py-1.5 text-xs font-medium" style={{ background: 'var(--surface-2)' }}>Export JSON</a>
      </div>}>
      <div className="grid gap-x-10 md:grid-cols-2">
        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
          {toggle('readGuard', 'Duplicate-read guard', c.readGuard, 'Block an identical re-read of an unchanged file once per conversation (Stock/Smart).')}
          {toggle('workingSet', 'Working-set checkpoint', c.workingSet, 'Mention recently used files at session start (paths only).')}
          {toggle('showProjectNames', 'Show project names', c.showProjectNames, 'Off = show anonymised project ids.')}
        </div>
        <div className="space-y-3 py-2 text-sm">
          <label className="flex items-center justify-between gap-4"><span>Response verbosity guidance</span>
            <select value={c.verbosity} disabled={demo} onChange={(e) => act(() => api.setConfig('verbosity', e.target.value), 'Verbosity saved')} className="px-2 py-1"><option value="concise">Concise</option><option value="normal">Normal</option></select></label>
          <label className="flex items-center justify-between gap-4"><span>Budget metric</span>
            <select value={c.budgetMetric} disabled={demo} onChange={(e) => act(() => api.setConfig('budgetMetric', e.target.value), 'Budget metric saved')} className="px-2 py-1"><option value="excludeCacheRead">Exclude cache reads</option><option value="total">All tokens</option></select></label>
          <label className="flex items-center justify-between gap-4"><span>Context window (tokens)</span>
            <select value={c.contextWindow} disabled={demo} onChange={(e) => act(() => api.setConfig('contextWindow', e.target.value), 'Context window saved')} className="px-2 py-1"><option value={200000}>200k</option><option value={1000000}>1M</option></select></label>
          <label className="flex items-center justify-between gap-4"><span>Context warning threshold</span>
            <select value={c.contextWarnPct} disabled={demo} onChange={(e) => act(() => api.setConfig('contextWarnPct', e.target.value), 'Threshold saved')} className="px-2 py-1">{[50, 60, 70, 80, 90].map((p) => <option key={p} value={p}>{p}%</option>)}</select></label>
        </div>
      </div>
    </Card>
  );
}

function Shell({ children, theme, setTheme, demo }: { children: ReactNode; theme: Theme; setTheme: (t: Theme) => void; demo: boolean }) {
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:px-3 focus:py-2" style={{ background: 'var(--surface)' }}>Skip to content</a>
      {demo && <div className="px-4 py-2 text-center text-xs font-medium" style={{ background: 'var(--s4)', color: 'white' }}>DEMO DATA — synthetic dataset for illustration (tokenstock dashboard --demo). Your real ledger is not shown.</div>}
      <header className="sticky top-0 z-20 border-b backdrop-blur" style={{ borderColor: 'var(--border)', background: 'color-mix(in srgb, var(--page) 82%, transparent)' }}>
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <div className="text-[15px] font-semibold tracking-tight">TokenStock</div>
              <div className="text-[11px] faint">Save Today. Build More Tomorrow.</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs faint sm:inline">Local only · 127.0.0.1</span>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} className="rounded-lg p-2" style={{ background: 'var(--surface-2)' }}>
              {theme === 'dark'
                ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
                : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
      <footer className="mx-auto max-w-7xl px-6 pb-10 text-xs faint">
        TokenStock is an independent open-source project and is not affiliated with or endorsed by Anthropic. Observed figures come from token counts Claude Code writes to local transcripts; estimates are labelled.
      </footer>
    </div>
  );
}

function LoadingState() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton mb-6 h-36" />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-24" />)}</div>
      <div className="skeleton h-72" />
    </div>
  );
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="card mx-auto mt-16 max-w-md p-8 text-center" role="alert">
      <div className="text-lg font-semibold">Couldn't load your ledger</div>
      <p className="mt-2 text-sm muted">{message}</p>
      <p className="mt-2 text-xs faint">If the dashboard was restarted, reload this page to get a fresh session token.</p>
      <div className="mt-5 flex justify-center gap-2">
        <button onClick={retry} className="rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ background: 'var(--accent)' }}>Retry</button>
        <button onClick={() => location.reload()} className="rounded-lg px-4 py-2 text-sm" style={{ background: 'var(--surface-2)' }}>Reload</button>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="card p-10 text-center fade-in">
      <div className="text-lg font-semibold">No usage recorded yet</div>
      <p className="mx-auto mt-2 max-w-lg text-sm muted">TokenStock records the token counts Claude Code writes after each turn. Use Claude Code with the plugin enabled and this page fills in automatically — nothing is estimated or invented in the meantime.</p>
      <pre className="mx-auto mt-5 inline-block rounded-xl px-4 py-3 text-left text-xs" style={{ background: 'var(--surface-2)' }}>{'# optional: backfill history from local transcripts\n/tokenstock:stock-help   →   tokenstock import'}</pre>
    </div>
  );
}
