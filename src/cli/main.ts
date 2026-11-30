import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { paths, ensureHome, writeFileAtomic, homeDir } from '../core/paths';
import { loadConfig, updateConfig, setConfigValue, saveConfig, SETTABLE_KEYS, BUDGET_PERIODS, BudgetPeriod } from '../core/config';
import { MODES, Mode } from '../core/types';
import { VERSION } from '../core/version';
import { fmtTokens, fmtPct, bar, table } from '../core/format';
import { weekStart, monthStart, localDay } from '../core/time';
import { withStore, backupLedger } from '../storage/index';
import { buildSummary, zero } from '../ledger/aggregate';
import { markdownReport, usageToCsv, exportJson } from '../analytics/report';
import { MODE_DESCRIPTIONS } from '../optimizer/policies';
import { importAllTranscripts, claudeProjectsDir } from '../tracker/transcript';
import { ValidationError, oneOf, toNonNegInt, resolveOutputPath, parsePort } from '../security/validate';
import { setMode } from './modes';
import { installAliases, removeAliases, aliasesStatus, installShim, shimPath, recordPluginRoot } from './shim';
import { generateDemo, demoHome } from './demo';
import { loadSqlite } from '../storage/sqlite';

const DIST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(DIST_DIR, '..');

// ------------------------------------------------------------------ args
interface Parsed { cmd: string; pos: string[]; flags: Record<string, string | true>; }

export function parseArgs(argv: string[]): Parsed {
  const [cmd = 'help', ...rest] = argv;
  const pos: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = (eq > 0 ? a.slice(2, eq) : a.slice(2)).toLowerCase();
      if (!/^[a-z][a-z-]*$/.test(name)) throw new ValidationError(`Invalid option ${a}`);
      if (eq > 0) flags[name] = a.slice(eq + 1);
      else if (rest[i + 1] !== undefined && !rest[i + 1].startsWith('--')) flags[name] = rest[++i];
      else flags[name] = true;
    } else pos.push(a);
  }
  return { cmd: cmd.toLowerCase(), pos, flags };
}

function allowFlags(p: Parsed, allowed: string[]) {
  for (const f of Object.keys(p.flags)) if (!allowed.includes(f)) throw new ValidationError(`Unknown option --${f} for "${p.cmd}". Allowed: ${allowed.map((x) => '--' + x).join(' ') || '(none)'}`);
}
const flagStr = (p: Parsed, k: string): string | undefined => (typeof p.flags[k] === 'string' ? (p.flags[k] as string) : undefined);

const DISCLAIMER = 'Observed = token counts Claude Code recorded locally. Estimated = approximation (≈4 chars/token), not spendable credit.';

// ------------------------------------------------------------------ commands
function cmdMode(mode: Mode) {
  const { previous } = setMode(mode);
  const label = mode === 'stock' ? 'Stock mode ON' : mode === 'auto' ? 'Smart (auto) mode ON' : 'Unstock — standard behaviour restored';
  return [
    `TokenStock: ${label}${previous === mode ? ' (unchanged)' : ` (was ${previous})`}.`,
    MODE_DESCRIPTIONS[mode],
    mode === 'unstock'
      ? 'Statistics are preserved. Tracking continues; nothing is blocked or injected.'
      : 'Session guidance applies from the next session or after /compact; read-guard and warnings apply immediately.',
  ].join('\n');
}

function cmdStatus() {
  const c = loadConfig();
  return withStore((s) => {
    const sum = buildSummary(s, c, { days: 7 });
    const lastHooks = ['Stop', 'UserPromptSubmit', 'PreToolUse'].map((e) => {
      const v = s.getMeta(`lastHook:${e}`);
      return `${e}: ${v ? new Date(Number(v)).toLocaleString() : 'never'}`;
    });
    return [
      `TokenStock ${VERSION} — mode: ${c.mode.toUpperCase()}`,
      MODE_DESCRIPTIONS[c.mode],
      '',
      `Read-guard: ${c.readGuard ? 'on' : 'off'} · Verbosity: ${c.verbosity} · Context warning at ${c.contextWarnPct}% of ${fmtTokens(c.contextWindow)}`,
      `Budgets: ${BUDGET_PERIODS.map((p) => `${p} ${c.budgets[p] ? fmtTokens(c.budgets[p]) : 'off'}`).join(' · ')}`,
      `Today: ${fmtTokens(sum.todayTotals.total)} observed tokens in ${sum.todayTotals.messages} requests`,
      `Storage: ${s.backend} (schema v${s.schemaVersion}) at ${homeDir()}`,
      `Last hook activity — ${lastHooks.join(' · ')}`,
    ].join('\n');
  });
}

function cmdBalance() {
  const c = loadConfig();
  return withStore((s) => {
    const m = buildSummary(s, c, { days: 7 });
    if (!m.hasData) {
      return ['TokenStock balance — no usage recorded yet.', '', 'Usage is captured automatically after each Claude Code turn.', 'To backfill history from local transcripts: tokenstock import', '', DISCLAIMER].join('\n');
    }
    const t = (label: string, x: typeof m.lifetime) => [label, fmtTokens(x.input), fmtTokens(x.output), fmtTokens(x.cacheCreation), fmtTokens(x.cacheRead), fmtTokens(x.total), String(x.messages)];
    const lines = [
      `TokenStock balance · mode ${m.mode.toUpperCase()} · tracking since ${m.firstDay}`,
      '',
      'OBSERVED USAGE',
      table(['Period', 'Input', 'Output', 'Cache write', 'Cache read', 'Total', 'Requests'], [t('Today', m.todayTotals), t('This week', m.week), t('This month', m.month), t('Lifetime', m.lifetime)]),
      '',
      `Cache hit ratio: ${fmtPct(m.cache.hitRatio, 1)} · Active days: ${m.activity.activeDays} · Inactive days: ${m.activity.inactiveDays} · Streak: ${m.activity.currentStreak}`,
      '',
      'ESTIMATED SAVINGS (not spendable credit)',
      `  Duplicate reads blocked: ${m.savings.blockedReads} (~${fmtTokens(m.savings.grossEstimated)} tokens)  −retried ~${fmtTokens(m.savings.retried)}  −overhead ~${fmtTokens(m.savings.overhead)}`,
      `  Net estimated: ${fmtTokens(m.savings.netEstimated)} tokens`,
    ];
    if (m.budgets.length) {
      lines.push('', `BUDGETS (${m.budgetMetric === 'total' ? 'all tokens' : 'excluding cache reads'})`);
      for (const b of m.budgets) lines.push(`  ${b.period.padEnd(8)} ${bar(b.pct)} ${fmtPct(b.pct).padStart(5)}  ${fmtTokens(b.used)} / ${fmtTokens(b.limit)}`);
    }
    lines.push('', `Efficiency score: ${m.efficiency.score ?? '—'}/100 (methodology: tokenstock report)`, DISCLAIMER);
    return lines.join('\n');
  });
}

function cmdHistory(p: Parsed) {
  allowFlags(p, ['days', 'by']);
  const days = Math.min(365, Math.max(1, toNonNegInt(flagStr(p, 'days') ?? '14', 'days', 365)));
  const by = oneOf(flagStr(p, 'by') ?? 'day', ['day', 'week', 'month'] as const, 'by');
  const c = loadConfig();
  return withStore((s) => {
    const m = buildSummary(s, c, { days });
    if (!m.hasData) return 'No usage recorded yet.';
    const groups = new Map<string, ReturnType<typeof zero>>();
    for (const d of m.daily) {
      const k = by === 'day' ? d.day : by === 'week' ? weekStart(d.day) : monthStart(d.day).slice(0, 7);
      const g = groups.get(k) ?? zero();
      g.input += d.input; g.output += d.output; g.cacheCreation += d.cacheCreation; g.cacheRead += d.cacheRead; g.total += d.total; g.messages += d.messages;
      groups.set(k, g);
    }
    const max = Math.max(1, ...[...groups.values()].map((g) => g.total));
    const rows = [...groups.entries()].map(([k, g]) => [by === 'week' ? `wk ${k}` : k, fmtTokens(g.input), fmtTokens(g.output), fmtTokens(g.cacheCreation + g.cacheRead), fmtTokens(g.total), String(g.messages), g.total ? bar(g.total / max, 16) : '(inactive)']);
    return [`TokenStock history — last ${days} day(s) by ${by} (observed)`, '', table([by, 'Input', 'Output', 'Cache', 'Total', 'Requests', ''], rows),
      '', `Active days in range: ${m.daily.filter((d) => d.messages > 0).length} of ${m.daily.length}`].join('\n');
  });
}

function cmdReport(p: Parsed) {
  allowFlags(p, ['period', 'format', 'out', 'stdout']);
  const period = oneOf(flagStr(p, 'period') ?? 'month', ['today', 'week', 'month', 'all'] as const, 'period');
  const format = oneOf(flagStr(p, 'format') ?? 'md', ['md', 'json'] as const, 'format');
  const c = loadConfig();
  const text = withStore((s) => {
    const m = buildSummary(s, c, { days: period === 'all' ? 365 : 31 });
    return format === 'md' ? markdownReport(m, period) : JSON.stringify(m, null, 2);
  });
  if (p.flags.stdout) return text;
  ensureHome();
  const file = resolveOutputPath(paths.exports, flagStr(p, 'out'), `report-${period}-${localDay(Date.now())}.${format}`);
  writeFileAtomic(file, text);
  const head = text.split('\n').slice(0, 12).join('\n');
  return `${head}\n…\n\nFull report written to: ${file}`;
}

function cmdBudget(p: Parsed) {
  allowFlags(p, []);
  const [sub = 'show', a, b] = p.pos;
  if (sub === 'set') {
    const period = oneOf(a, BUDGET_PERIODS, 'period');
    const amount = toNonNegInt(b, 'amount');
    if (amount === 0) throw new ValidationError('amount must be greater than 0 (use "budget clear <period>" to remove)');
    updateConfig((c) => { c.budgets[period] = amount; });
  } else if (sub === 'clear') {
    const which = a === 'all' ? [...BUDGET_PERIODS] : [oneOf(a, BUDGET_PERIODS, 'period')];
    updateConfig((c) => { for (const w of which) c.budgets[w as BudgetPeriod] = null; });
  } else if (sub === 'metric') {
    const metric = oneOf(a, ['total', 'excludeCacheRead'] as const, 'metric');
    updateConfig((c) => { c.budgetMetric = metric; });
  } else if (sub !== 'show') {
    throw new ValidationError('Usage: budget [show] | set <daily|weekly|monthly> <tokens> | clear <period|all> | metric <total|excludeCacheRead>');
  }
  const c = loadConfig();
  return withStore((s) => {
    const m = buildSummary(s, c, { days: 7 });
    const lines = [`TokenStock budgets — personal limits for awareness only (they cannot change Anthropic's real limits).`,
      `Metric: ${c.budgetMetric === 'total' ? 'all observed tokens' : 'all tokens except cache reads'}`, ''];
    for (const period of BUDGET_PERIODS) {
      const st = m.budgets.find((x) => x.period === period);
      lines.push(st ? `  ${period.padEnd(8)} ${bar(st.pct)} ${fmtPct(st.pct).padStart(5)}  ${fmtTokens(st.used)} / ${fmtTokens(st.limit)}${st.projected ? `  (projected ${fmtTokens(st.projected)})` : ''}` : `  ${period.padEnd(8)} not set`);
    }
    lines.push('', 'Warnings appear at 80% and 100%. Example: budget set daily 2m');
    return lines.join('\n');
  });
}

function cmdExport(p: Parsed) {
  allowFlags(p, ['format', 'out']);
  const format = oneOf(flagStr(p, 'format') ?? 'json', ['json', 'csv'] as const, 'format');
  const c = loadConfig();
  ensureHome();
  const file = resolveOutputPath(paths.exports, flagStr(p, 'out'), `tokenstock-export-${localDay(Date.now())}.${format}`);
  const { body, n } = withStore((s) => {
    const rows = s.listUsage();
    return { body: format === 'csv' ? usageToCsv(rows) : exportJson(buildSummary(s, c), rows, s.listEvents()), n: rows.length };
  });
  writeFileAtomic(file, body);
  return `Exported ${n} usage records (${format.toUpperCase()}) to: ${file}\nContains token counts and metadata only — no prompts, responses or file contents.`;
}

function cmdReset(p: Parsed) {
  allowFlags(p, ['confirm', 'keep-config']);
  return withStore((s) => {
    const n = s.listUsage().length;
    const e = s.listEvents().length;
    if (!p.flags.confirm) {
      return [`TokenStock reset preview: this would delete ${n} usage records and ${e} events from the local ledger.`,
        'A backup is created automatically first. Your mode, budgets and settings are kept; usage already in current transcripts is not re-counted.',
        'To proceed, run: tokenstock reset --confirm'].join('\n');
    }
    const backup = backupLedger(s, 'pre-reset');
    s.resetAll();
    const now = Date.now();
    s.addEvent({ ts: now, day: localDay(now), sessionId: 'cli', kind: 'reset', mode: loadConfig().mode, estSaved: 0, overheadTokens: 0, detail: { usage: n, events: e } });
    return `TokenStock statistics reset (${n} usage records, ${e} events removed).\nBackup saved to: ${backup}`;
  });
}

function cmdImport(p: Parsed) {
  allowFlags(p, ['dir']);
  const dir = flagStr(p, 'dir') ?? claudeProjectsDir();
  if (!path.isAbsolute(dir)) throw new ValidationError('--dir must be an absolute path');
  if (!fs.existsSync(dir)) return `No Claude Code transcripts found at ${dir}.`;
  const r = withStore((s) => {
    const res = importAllTranscripts(s, dir);
    const now = Date.now();
    s.addEvent({ ts: now, day: localDay(now), sessionId: 'cli', kind: 'import', mode: loadConfig().mode, estSaved: 0, overheadTokens: 0, detail: { files: res.files, inserted: res.inserted } });
    return res;
  });
  return `Imported usage from ${r.files} transcript file(s): ${r.inserted} new requests, ${r.updated} already known (deduplicated).\nOnly token counts, model ids, timestamps and project folders were read.`;
}

function cmdConfig(p: Parsed) {
  allowFlags(p, []);
  const [sub = 'list', key, value] = p.pos;
  if (sub === 'set') {
    if (value === undefined) throw new ValidationError('Usage: config set <key> <value>');
    saveConfig(setConfigValue(loadConfig(), key, value));
  } else if (sub !== 'list' && sub !== 'get') {
    throw new ValidationError('Usage: config [list] | set <key> <value>');
  }
  const c = loadConfig();
  return `TokenStock config (${paths.config}):\n${JSON.stringify(c, null, 2)}\n\nSettable keys: ${SETTABLE_KEYS.join(', ')}`;
}

function cmdSimulate(p: Parsed) {
  allowFlags(p, ['allowance', 'max', 'expiry', 'enable', 'disable']);
  if (p.flags.allowance || p.flags.max || p.flags.expiry || p.flags.enable || p.flags.disable) {
    updateConfig((c) => {
      if (flagStr(p, 'allowance')) c.simulator.dailyAllowance = toNonNegInt(flagStr(p, 'allowance'), 'allowance');
      if (flagStr(p, 'max')) c.simulator.maxBank = toNonNegInt(flagStr(p, 'max'), 'max');
      if (flagStr(p, 'expiry')) c.simulator.expiryDays = toNonNegInt(flagStr(p, 'expiry'), 'expiry', 3650);
      if (p.flags.enable) c.simulator.enabled = true;
      if (p.flags.disable) c.simulator.enabled = false;
    });
  }
  const c = loadConfig();
  if (!c.simulator.dailyAllowance) {
    return 'HYPOTHETICAL rollover simulator — not configured.\nExample: tokenstock simulate --allowance 2m --max 10m --expiry 30 --enable\nThe allowance is a number YOU choose; Anthropic does not publish per-day token allowances and does not offer rollover.';
  }
  return withStore((s) => {
    const m = buildSummary(s, { ...c, simulator: { ...c.simulator, enabled: true } }, { days: 30 });
    if (!m.simulator) return 'HYPOTHETICAL simulator: no usage history to replay yet.';
    const last = m.simulator.days.slice(-10).map((d) => [d.day, fmtTokens(d.allowance), fmtTokens(d.used), fmtTokens(d.deposited), fmtTokens(d.withdrawn), fmtTokens(d.expired), fmtTokens(d.balance)]);
    return [
      '⚠ HYPOTHETICAL SIMULATION — not real tokens, not redeemable, does not affect your Claude limits.',
      `Assumed allowance ${fmtTokens(c.simulator.dailyAllowance)}/day · cap ${c.simulator.maxBank ? fmtTokens(c.simulator.maxBank) : 'none'} · lots expire after ${c.simulator.expiryDays} days`,
      '',
      table(['Day', 'Allowance', 'Used', 'Deposit', 'Withdraw', 'Expired', 'Balance'], last),
      '',
      `Hypothetical bank balance: ${fmtTokens(m.simulator.final.balance)} · usage beyond allowance not covered by bank: ${fmtTokens(m.simulator.uncovered)}`,
      `Dashboard display: ${c.simulator.enabled ? 'enabled' : 'disabled (add --enable)'}`,
    ].join('\n');
  });
}

function cmdBackup() {
  return withStore((s) => `Ledger backup written to: ${backupLedger(s, 'manual')}`);
}

function cmdAliases(p: Parsed) {
  allowFlags(p, []);
  const sub = p.pos[0] ?? 'status';
  if (sub === 'install') {
    const r = installAliases();
    return `Short aliases installed as personal skills: ${r.installed.map((x) => '/' + x).join(' ') || '(none)'}${r.skipped.length ? `\nSkipped (a skill with that name already exists and was not created by TokenStock): ${r.skipped.join(', ')}` : ''}\nRun /reload-plugins or restart Claude Code to pick them up. Remove with: tokenstock aliases remove`;
  }
  if (sub === 'remove') {
    const r = removeAliases();
    return `Removed TokenStock aliases: ${r.join(', ') || '(none installed)'}`;
  }
  return aliasesStatus().map((a) => `/${a.name}: ${a.state}`).join('\n');
}

// ------------------------------------------------------------------ dashboard
function httpGetJson(port: number, pathName: string, timeoutMs = 800): Promise<any> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathName, timeout: timeoutMs, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

function openBrowser(url: string) {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args as string[], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* user can open manually */ }
}

async function cmdDashboard(p: Parsed): Promise<string> {
  allowFlags(p, ['port', 'no-open', 'foreground', 'stop', 'demo']);
  const demo = !!p.flags.demo;
  if (demo && !p.flags.foreground && !p.flags.stop) generateDemo();
  if (demo) process.env.TOKENSTOCK_HOME = demoHome();
  const c = loadConfig();
  const port = flagStr(p, 'port') ? parsePort(flagStr(p, 'port')) : demo ? c.dashboardPort + 1 : c.dashboardPort;
  const url = `http://127.0.0.1:${port}/`;
  const staticDir = path.join(DIST_DIR, 'dashboard');

  if (p.flags.stop) {
    const h = await httpGetJson(port, '/api/health');
    if (!h || h.app !== 'tokenstock') return `No TokenStock dashboard running on port ${port}.`;
    let rec: any = null;
    try { rec = JSON.parse(fs.readFileSync(paths.dashboardPid, 'utf8')); } catch { /* none */ }
    if (!rec || Number(rec.pid) !== Number(h.pid) || Number(rec.port) !== port) return `Refusing to stop pid ${h.pid}: it does not match TokenStock's own dashboard record (${paths.dashboardPid}).`;
    try { process.kill(Number(h.pid)); } catch { return `Could not stop dashboard (pid ${h.pid}).`; }
    return `Stopped TokenStock dashboard (pid ${h.pid}).`;
  }

  if (p.flags.foreground) {
    const { createDashboardServer } = await import('../server/server');
    const { server } = createDashboardServer({ port, staticDir, demo });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => resolve());
    });
    ensureHome();
    writeFileAtomic(paths.dashboardPid, JSON.stringify({ pid: process.pid, port, demo, startedAt: new Date().toISOString() }));
    const cleanup = () => { try { fs.unlinkSync(paths.dashboardPid); } catch { /* ignore */ } process.exit(0); };
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    console.log(`TokenStock dashboard${demo ? ' (DEMO DATA)' : ''} listening on ${url} (localhost only). Ctrl+C to stop.`);
    return new Promise<string>(() => { /* run until killed */ });
  }

  if (!fs.existsSync(path.join(staticDir, 'index.html'))) {
    return `Dashboard assets not found in ${staticDir}. If you are developing TokenStock, run: npm run build:dashboard`;
  }
  const existing = await httpGetJson(port, '/api/health');
  if (existing?.app === 'tokenstock' && !!existing.demo === demo) {
    if (!p.flags['no-open']) openBrowser(url);
    return `TokenStock dashboard already running: ${url}`;
  }
  if (existing) return `Port ${port} is in use by another program. Choose another: tokenstock dashboard --port 4800`;
  const args = [fileURLToPath(import.meta.url), 'dashboard', '--foreground', '--port', String(port)];
  if (demo) args.push('--demo');
  const child = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env } });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 125));
    const h = await httpGetJson(port, '/api/health', 300);
    if (h?.app === 'tokenstock') {
      if (!p.flags['no-open']) openBrowser(url);
      return `TokenStock dashboard${demo ? ' (synthetic DEMO data)' : ''} running at ${url} (bound to 127.0.0.1 only, pid ${h.pid}).\nStop it with: tokenstock dashboard --stop${demo ? ' --demo' : ''}`;
    }
  }
  return `Dashboard did not start within 5 s. Try in the foreground to see errors: tokenstock dashboard --foreground`;
}

// ------------------------------------------------------------------ doctor
function cmdDoctor() {
  const checks: [string, 'ok' | 'warn' | 'fail', string][] = [];
  const major = Number(process.versions.node.split('.')[0]);
  checks.push(['Node.js', major >= 18 ? 'ok' : 'fail', `v${process.versions.node}${major < 18 ? ' (TokenStock needs Node 18.18+)' : ''}`]);
  const sqlite = loadSqlite();
  checks.push(['Storage backend', 'ok', sqlite ? 'SQLite (node:sqlite)' : 'JSONL fallback (Node < 22.13 has no built-in SQLite; fully supported)']);
  try {
    ensureHome();
    const probe = path.join(homeDir(), `.probe-${process.pid}`);
    fs.writeFileSync(probe, 'x');
    fs.unlinkSync(probe);
    checks.push(['Data directory', 'ok', `${homeDir()} (writable)`]);
  } catch (e) {
    checks.push(['Data directory', 'fail', `${homeDir()} not writable: ${(e as Error).message}`]);
  }
  try {
    const raw = fs.existsSync(paths.config) ? JSON.parse(fs.readFileSync(paths.config, 'utf8')) : null;
    checks.push(['Config', 'ok', raw ? `valid (mode ${loadConfig().mode})` : 'defaults (no config file yet)']);
  } catch {
    checks.push(['Config', 'warn', 'config.json is not valid JSON — defaults are used; fix or delete it']);
  }
  try {
    withStore((s) => {
      checks.push(['Ledger', 'ok', `${s.backend} schema v${s.schemaVersion}, ${s.listUsage().length} usage records`]);
      const hooks = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop'];
      const seen = hooks.filter((h) => s.getMeta(`lastHook:${h}`));
      checks.push(['Hooks firing', seen.length ? 'ok' : 'warn', seen.length ? `seen: ${seen.join(', ')}` : 'no hook activity recorded yet — start a new Claude Code session with the plugin enabled']);
      const perf = s.perfStats(Date.now() - 7 * 86400_000);
      if (perf.length) checks.push(['Hook overhead (7d)', 'ok', perf.map((x) => `${x.event} avg ${x.avgMs}ms`).join(', ')]);
    });
  } catch (e) {
    checks.push(['Ledger', 'fail', (e as Error).message]);
  }
  const need = ['cli.mjs', 'hook.mjs'].filter((f) => !fs.existsSync(path.join(DIST_DIR, f)));
  checks.push(['Plugin files', need.length ? 'fail' : 'ok', need.length ? `missing: ${need.join(', ')}` : `${PLUGIN_ROOT}`]);
  checks.push(['Plugin manifest', fs.existsSync(path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json')) ? 'ok' : 'warn', path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json')]);
  checks.push(['Dashboard assets', fs.existsSync(path.join(DIST_DIR, 'dashboard', 'index.html')) ? 'ok' : 'warn', fs.existsSync(path.join(DIST_DIR, 'dashboard', 'index.html')) ? 'present' : 'missing (CLI still works)']);
  const tdir = claudeProjectsDir();
  checks.push(['Claude transcripts', fs.existsSync(tdir) ? 'ok' : 'warn', fs.existsSync(tdir) ? tdir : `${tdir} not found — usage cannot be observed until Claude Code writes transcripts`]);
  let rootRec = '';
  try { rootRec = JSON.parse(fs.readFileSync(paths.pluginRoot, 'utf8')).root; } catch { /* none */ }
  checks.push(['Launcher', rootRec ? 'ok' : 'warn', rootRec ? `${shimPath()} → ${rootRec}` : 'not set up yet (created on the first Claude Code session)']);
  const al = aliasesStatus();
  const inst = al.filter((a) => a.state === 'installed').length;
  checks.push(['Short aliases', 'ok', inst ? `${inst}/${al.length} installed` : 'not installed (optional: tokenstock aliases install)']);
  const icon = { ok: '✔', warn: '!', fail: '✘' } as const;
  const failed = checks.filter((c) => c[1] === 'fail').length;
  return [`TokenStock doctor — ${VERSION}`, '', ...checks.map(([n, st, d]) => `${icon[st]} ${n.padEnd(20)} ${d}`), '',
    failed ? `${failed} problem(s) found.` : 'No blocking problems found.'].join('\n');
}

export const HELP = `TokenStock ${VERSION} — token conservation & usage analytics for Claude Code
Save Today. Build More Tomorrow.   (independent project, not affiliated with Anthropic)

Slash commands (plugin):              CLI equivalent (node <plugin>/dist/cli.mjs …)
  /tokenstock:stock                   stock              Activate conservation mode
  /tokenstock:unstock                 unstock            Restore standard behaviour
  /tokenstock:balance                 balance            Usage statistics & estimated savings
  /tokenstock:stock-status            status             Current operating mode
  /tokenstock:stock-auto              auto               Adaptive (smart) optimization
  /tokenstock:stock-history [opts]    history [--days N] [--by day|week|month]
  /tokenstock:stock-report [opts]     report [--period today|week|month|all] [--format md|json] [--out FILE] [--stdout]
  /tokenstock:stock-budget [opts]     budget [show | set <daily|weekly|monthly> <tokens> | clear <period|all> | metric <total|excludeCacheRead>]
  /tokenstock:stock-dashboard         dashboard [--port N] [--no-open] [--stop] [--demo]
  /tokenstock:stock-reset             reset [--confirm]  (backs up first)
  /tokenstock:stock-export [opts]     export [--format json|csv] [--out FILE]
  /tokenstock:stock-doctor            doctor
  /tokenstock:stock-help              help

More CLI: import (backfill local history) · simulate (HYPOTHETICAL rollover) · config [set k v] · backup · aliases [install|remove] · version
Short aliases (/stock, /balance, …): run "aliases install" once.`;

// ------------------------------------------------------------------ main
export async function run(argv: string[]): Promise<{ code: number; out: string }> {
  try {
    const p = parseArgs(argv);
    const noFlags = () => allowFlags(p, []);
    switch (p.cmd) {
      case 'stock': noFlags(); return { code: 0, out: cmdMode('stock') };
      case 'unstock': noFlags(); return { code: 0, out: cmdMode('unstock') };
      case 'auto': case 'smart': noFlags(); return { code: 0, out: cmdMode('auto') };
      case 'mode': { const m = oneOf(p.pos[0], MODES, 'mode'); return { code: 0, out: cmdMode(m) }; }
      case 'status': noFlags(); return { code: 0, out: cmdStatus() };
      case 'balance': noFlags(); return { code: 0, out: cmdBalance() };
      case 'history': return { code: 0, out: cmdHistory(p) };
      case 'report': return { code: 0, out: cmdReport(p) };
      case 'budget': return { code: 0, out: cmdBudget(p) };
      case 'export': return { code: 0, out: cmdExport(p) };
      case 'reset': return { code: 0, out: cmdReset(p) };
      case 'import': return { code: 0, out: cmdImport(p) };
      case 'config': return { code: 0, out: cmdConfig(p) };
      case 'simulate': return { code: 0, out: cmdSimulate(p) };
      case 'backup': noFlags(); return { code: 0, out: cmdBackup() };
      case 'aliases': return { code: 0, out: cmdAliases(p) };
      case 'dashboard': return { code: 0, out: await cmdDashboard(p) };
      case 'doctor': noFlags(); { const out = cmdDoctor(); return { code: out.includes('problem(s) found') ? 1 : 0, out }; }
      case 'setup': {
        noFlags();
        recordPluginRoot(PLUGIN_ROOT);
        installShim();
        return { code: 0, out: `TokenStock launcher ready: node "${shimPath()}" <command>\n${cmdDoctor()}` };
      }
      case 'demo-data': noFlags(); return { code: 0, out: `Synthetic demo ledger written to ${generateDemo()}` };
      case 'version': case '--version': case '-v': return { code: 0, out: VERSION };
      case 'help': case '--help': case '-h': return { code: 0, out: HELP };
      default: return { code: 2, out: `Unknown command "${p.cmd}".\n\n${HELP}` };
    }
  } catch (err) {
    if (err instanceof ValidationError) return { code: 2, out: `Error: ${err.message}` };
    return { code: 1, out: `TokenStock error: ${(err as Error).message}` };
  }
}

