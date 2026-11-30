// src/hooks/main.ts
import fs10 from "node:fs";
import { performance } from "node:perf_hooks";

// src/hooks/handler.ts
import crypto3 from "node:crypto";
import path5 from "node:path";
import fs5 from "node:fs";

// src/core/config.ts
import fs2 from "node:fs";

// src/core/paths.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
function homeDir() {
  const override = process.env.TOKENSTOCK_HOME;
  if (override && override.trim()) {
    const p = override.trim();
    if (!path.isAbsolute(p)) throw new Error("TOKENSTOCK_HOME must be an absolute path");
    return path.resolve(p);
  }
  return path.join(os.homedir(), ".tokenstock");
}
var paths = {
  get home() {
    return homeDir();
  },
  get config() {
    return path.join(homeDir(), "config.json");
  },
  get db() {
    return path.join(homeDir(), "ledger.db");
  },
  get jsonlDir() {
    return path.join(homeDir(), "ledger-jsonl");
  },
  get backups() {
    return path.join(homeDir(), "backups");
  },
  get logs() {
    return path.join(homeDir(), "logs");
  },
  get exports() {
    return path.join(homeDir(), "exports");
  },
  get pluginRoot() {
    return path.join(homeDir(), "plugin-root.json");
  },
  get dashboardPid() {
    return path.join(homeDir(), "dashboard.json");
  },
  get bin() {
    return path.join(homeDir(), "bin");
  }
};
function ensureHome() {
  const h = homeDir();
  for (const d of [h, paths.backups, paths.logs, paths.exports]) {
    fs.mkdirSync(d, { recursive: true, mode: 448 });
  }
  return h;
}
function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 448 });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, data, { mode: 384 });
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.copyFileSync(tmp, file);
    } finally {
      try {
        fs.unlinkSync(tmp);
      } catch {
      }
    }
    if (!fs.existsSync(file)) throw err;
  }
}
function logError(context, err) {
  try {
    fs.mkdirSync(paths.logs, { recursive: true, mode: 448 });
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    const file = path.join(paths.logs, "errors.log");
    try {
      if (fs.statSync(file).size > 1e6) fs.renameSync(file, `${file}.1`);
    } catch {
    }
    fs.appendFileSync(file, `${(/* @__PURE__ */ new Date()).toISOString()} [${context}] ${msg.slice(0, 500)}
`, { mode: 384 });
  } catch {
  }
}

// src/core/types.ts
var MODES = ["stock", "auto", "unstock"];

// src/security/validate.ts
var ValidationError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
};
function toNonNegInt(v, name, max = 1e12) {
  if (typeof v === "string" && v.trim() !== "") {
    const s = v.trim().toLowerCase().replace(/_/g, "");
    const m = /^(\d+(?:\.\d+)?)([km]?)$/.exec(s);
    if (!m) throw new ValidationError(`${name} must be a non-negative number (e.g. 500000, 500k, 2m)`);
    const mult = m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : 1;
    v = Number(m[1]) * mult;
  }
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) {
    throw new ValidationError(`${name} must be a number between 0 and ${max}`);
  }
  return Math.round(v);
}
function safeCount(v) {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return 0;
  return Math.min(Math.floor(v), 1e9);
}
function oneOf(v, allowed, name) {
  if (typeof v !== "string" || !allowed.includes(v)) {
    throw new ValidationError(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return v;
}
function safeId(v, fallback = "unknown") {
  if (typeof v !== "string") return fallback;
  const s = v.slice(0, 128);
  return /^[A-Za-z0-9_\-.:]+$/.test(s) ? s : fallback;
}
function safeModel(v) {
  if (typeof v !== "string") return "unknown";
  const s = v.slice(0, 80);
  return /^[A-Za-z0-9_\-.:\[\]@/]+$/.test(s) ? s : "unknown";
}

// src/core/config.ts
var BUDGET_PERIODS = ["daily", "weekly", "monthly"];
var DEFAULT_CONFIG = {
  schema: 1,
  mode: "unstock",
  budgets: { daily: null, weekly: null, monthly: null },
  budgetMetric: "excludeCacheRead",
  verbosity: "concise",
  contextWindow: 2e5,
  contextWarnPct: 70,
  readGuard: true,
  largeOutputChars: 2e4,
  workingSet: true,
  showProjectNames: true,
  dashboardPort: 4777,
  simulator: { enabled: false, dailyAllowance: 0, maxBank: 0, expiryDays: 30 },
  onboarded: false
};
function clone(v) {
  return JSON.parse(JSON.stringify(v));
}
function sanitizeConfig(raw) {
  const c = clone(DEFAULT_CONFIG);
  if (!raw || typeof raw !== "object") return c;
  const r = raw;
  const tryset = (fn) => {
    try {
      fn();
    } catch {
    }
  };
  tryset(() => {
    c.mode = oneOf(r.mode, MODES, "mode");
  });
  if (r.budgets && typeof r.budgets === "object") {
    for (const p of BUDGET_PERIODS) {
      tryset(() => {
        c.budgets[p] = r.budgets[p] === null ? null : toNonNegInt(r.budgets[p], p) || null;
      });
    }
  }
  tryset(() => {
    c.budgetMetric = oneOf(r.budgetMetric, ["total", "excludeCacheRead"], "budgetMetric");
  });
  tryset(() => {
    c.verbosity = oneOf(r.verbosity, ["concise", "normal"], "verbosity");
  });
  tryset(() => {
    c.contextWindow = Math.max(1e4, toNonNegInt(r.contextWindow, "contextWindow", 1e7));
  });
  tryset(() => {
    c.contextWarnPct = Math.min(99, Math.max(10, toNonNegInt(r.contextWarnPct, "contextWarnPct", 100)));
  });
  if (typeof r.readGuard === "boolean") c.readGuard = r.readGuard;
  if (typeof r.workingSet === "boolean") c.workingSet = r.workingSet;
  if (typeof r.showProjectNames === "boolean") c.showProjectNames = r.showProjectNames;
  if (typeof r.onboarded === "boolean") c.onboarded = r.onboarded;
  tryset(() => {
    c.largeOutputChars = Math.max(1e3, toNonNegInt(r.largeOutputChars, "largeOutputChars", 1e7));
  });
  tryset(() => {
    const p = toNonNegInt(r.dashboardPort, "dashboardPort", 65535);
    if (p >= 1024) c.dashboardPort = p;
  });
  if (r.simulator && typeof r.simulator === "object") {
    const s = r.simulator;
    if (typeof s.enabled === "boolean") c.simulator.enabled = s.enabled;
    tryset(() => {
      c.simulator.dailyAllowance = toNonNegInt(s.dailyAllowance, "dailyAllowance");
    });
    tryset(() => {
      c.simulator.maxBank = toNonNegInt(s.maxBank, "maxBank");
    });
    tryset(() => {
      c.simulator.expiryDays = Math.max(1, toNonNegInt(s.expiryDays, "expiryDays", 3650));
    });
  }
  return c;
}
function loadConfig() {
  let text;
  try {
    text = fs2.readFileSync(paths.config, "utf8");
  } catch {
    return clone(DEFAULT_CONFIG);
  }
  try {
    return sanitizeConfig(JSON.parse(text));
  } catch (err) {
    logError("config", err);
    try {
      fs2.copyFileSync(paths.config, `${paths.config}.corrupt-${Date.now()}`);
    } catch {
    }
    return clone(DEFAULT_CONFIG);
  }
}
function saveConfig(c) {
  writeFileAtomic(paths.config, JSON.stringify(sanitizeConfig(c), null, 2) + "\n");
}
function updateConfig(mutator) {
  const c = loadConfig();
  mutator(c);
  const clean = sanitizeConfig(c);
  saveConfig(clean);
  return clean;
}

// src/core/time.ts
var pad = (n) => String(n).padStart(2, "0");
function localDay(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function dayToDate(day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(day, n) {
  const d = dayToDate(day);
  d.setDate(d.getDate() + n);
  return localDay(d.getTime());
}
function weekStart(day) {
  const d = dayToDate(day);
  const dow = (d.getDay() + 6) % 7;
  return addDays(day, -dow);
}
function monthStart(day) {
  return `${day.slice(0, 7)}-01`;
}

// src/core/format.ts
function fmtTokens(n) {
  if (n === null || n === void 0 || !Number.isFinite(n)) return "\u2014";
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${sign}${(a / 1e3).toFixed(1)}k`;
  return `${sign}${Math.round(a).toLocaleString("en-US")}`;
}
function fmtPct(x, digits = 0) {
  if (x === null || x === void 0 || !Number.isFinite(x)) return "\u2014";
  return `${(x * 100).toFixed(digits)}%`;
}

// src/tracker/transcript.ts
import fs3 from "node:fs";
import path3 from "node:path";

// src/tracker/project.ts
import crypto from "node:crypto";
import path2 from "node:path";
function projectIdentity(cwd) {
  if (!cwd || typeof cwd !== "string") return { hash: "unknown", name: "unknown" };
  let norm = path2.resolve(cwd);
  if (process.platform === "win32") norm = norm.toLowerCase();
  norm = norm.replace(/[\\/]+$/, "");
  const hash = crypto.createHash("sha256").update(norm).digest("hex").slice(0, 16);
  const name = (path2.basename(norm) || norm).slice(0, 80).replace(/[^\w.\- ]/g, "_");
  return { hash, name };
}

// src/tracker/transcript.ts
function parseUsageLines(text, ctx) {
  const byId = /* @__PURE__ */ new Map();
  for (const line of text.split("\n")) {
    if (!line || line.indexOf('"usage"') < 0) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o?.type !== "assistant" || !o.message || typeof o.message !== "object") continue;
    const m = o.message;
    const u = m.usage;
    if (!u || typeof u !== "object") continue;
    if (m.model === "<synthetic>") continue;
    const model = safeModel(m.model);
    const id = safeId(m.id, "");
    if (!id) continue;
    const parsed = Date.parse(o.timestamp);
    const ts = Number.isFinite(parsed) ? parsed : ctx.fallbackTs;
    if (ts === void 0) continue;
    const cwd = typeof o.cwd === "string" ? o.cwd : ctx.cwd;
    const proj = projectIdentity(cwd);
    const rec = {
      messageId: id,
      sessionId: safeId(o.sessionId ?? o.session_id ?? ctx.sessionId),
      agentId: safeId(o.agentId ?? ctx.agentId ?? (o.isSidechain ? "sidechain" : "main"), "main"),
      projectHash: proj.hash,
      projectName: proj.name,
      model,
      ts,
      day: localDay(ts),
      input: safeCount(u.input_tokens),
      output: safeCount(u.output_tokens),
      cacheCreation: safeCount(u.cache_creation_input_tokens),
      cacheRead: safeCount(u.cache_read_input_tokens),
      mode: ctx.modeAt(ts)
    };
    if (rec.input + rec.output + rec.cacheCreation + rec.cacheRead === 0) continue;
    const prev = byId.get(id);
    if (prev) {
      prev.input = Math.max(prev.input, rec.input);
      prev.output = Math.max(prev.output, rec.output);
      prev.cacheCreation = Math.max(prev.cacheCreation, rec.cacheCreation);
      prev.cacheRead = Math.max(prev.cacheRead, rec.cacheRead);
    } else {
      byId.set(id, rec);
    }
  }
  return [...byId.values()];
}
function modeLookup(history, fallback = "unstock") {
  return (ts) => {
    let mode = fallback;
    for (const h of history) {
      if (h.ts <= ts) mode = h.mode;
      else break;
    }
    return mode;
  };
}
var MAX_CHUNK = 64 * 1024 * 1024;
function ingestFile(store, file, ctx) {
  if (typeof file !== "string" || !file.toLowerCase().endsWith(".jsonl")) return { inserted: 0, updated: 0, bytes: 0 };
  let fd;
  try {
    fd = fs3.openSync(file, "r");
  } catch {
    return { inserted: 0, updated: 0, bytes: 0 };
  }
  try {
    const st = fs3.fstatSync(fd);
    if (!st.isFile()) return { inserted: 0, updated: 0, bytes: 0 };
    const key = path3.resolve(file);
    const cur = store.getCursor(key);
    let offset = cur && cur.offset <= st.size ? cur.offset : 0;
    const modeAt = ctx.modeAt ?? modeLookup(store.modeHistory());
    let inserted = 0, updated = 0, bytes = 0;
    while (offset < st.size) {
      const len = Math.min(MAX_CHUNK, st.size - offset);
      const buf = Buffer.allocUnsafe(len);
      const n = fs3.readSync(fd, buf, 0, len, offset);
      if (n <= 0) break;
      const lastNl = buf.lastIndexOf(10, n - 1);
      if (lastNl < 0) {
        if (n >= MAX_CHUNK) {
          offset += n;
          bytes += n;
          continue;
        }
        break;
      }
      const text = buf.subarray(0, lastNl + 1).toString("utf8");
      const recs = parseUsageLines(text, { ...ctx, modeAt, fallbackTs: st.mtimeMs });
      const r = store.upsertUsage(recs);
      inserted += r.inserted;
      updated += r.updated;
      offset += lastNl + 1;
      bytes += lastNl + 1;
    }
    store.setCursor(key, offset, st.size);
    return { inserted, updated, bytes };
  } finally {
    fs3.closeSync(fd);
  }
}
function ingestSession(store, opts) {
  const total = { inserted: 0, updated: 0, bytes: 0, files: 0 };
  const add = (r) => {
    total.inserted += r.inserted;
    total.updated += r.updated;
    total.bytes += r.bytes;
    total.files++;
  };
  const modeAt = modeLookup(store.modeHistory());
  if (opts.transcriptPath) {
    add(ingestFile(store, opts.transcriptPath, { sessionId: opts.sessionId, cwd: opts.cwd, agentId: "main", modeAt }));
    const sid = safeId(opts.sessionId, "");
    if (sid) {
      const subDir = path3.join(path3.dirname(opts.transcriptPath), sid, "subagents");
      let entries = [];
      try {
        entries = fs3.readdirSync(subDir);
      } catch {
      }
      for (const f of entries) {
        if (!/^agent-[\w-]+\.jsonl$/i.test(f)) continue;
        add(ingestFile(store, path3.join(subDir, f), { sessionId: opts.sessionId, cwd: opts.cwd, agentId: f.slice(6, -6), modeAt }));
      }
    }
  }
  if (opts.agentTranscriptPath) {
    add(ingestFile(store, opts.agentTranscriptPath, { sessionId: opts.sessionId, cwd: opts.cwd, agentId: opts.agentId ?? "subagent", modeAt }));
  }
  return total;
}

// src/cache/fingerprint.ts
import fs4 from "node:fs";
import crypto2 from "node:crypto";
import path4 from "node:path";
var HASH_LIMIT = 2 * 1024 * 1024;
function fingerprintFile(file) {
  try {
    const st = fs4.statSync(file);
    if (!st.isFile()) return null;
    let h = "";
    if (st.size <= HASH_LIMIT) h = crypto2.createHash("sha1").update(fs4.readFileSync(file)).digest("hex").slice(0, 20);
    return { fp: `${st.size}:${Math.floor(st.mtimeMs)}:${h}`, size: st.size };
  } catch {
    return null;
  }
}
function normalizePath(file, cwd) {
  const abs = path4.resolve(cwd && !path4.isAbsolute(file) ? path4.join(cwd, file) : file);
  return process.platform === "win32" || process.platform === "darwin" ? abs.toLowerCase() : abs;
}
function estimateTokens(chars) {
  return Math.max(0, Math.ceil(chars / 4));
}
function estimateReadTokens(file, size, offset, limit) {
  const DEFAULT_LINES = 2e3;
  if (size <= 0) return 0;
  try {
    if (size > HASH_LIMIT * 4) return estimateTokens(Math.min(size, DEFAULT_LINES * 80));
    const text = fs4.readFileSync(file, "utf8");
    const lines = text.split("\n");
    const start = Math.max(0, (offset ?? 1) - 1);
    const count = limit ?? DEFAULT_LINES;
    const slice = lines.slice(start, start + count);
    return estimateTokens(slice.reduce((a, l) => a + Math.min(l.length, 2e3) + 7, 0));
  } catch {
    return estimateTokens(size);
  }
}

// src/optimizer/policies.ts
function stockGuidance(config) {
  const lines = [
    "TokenStock conservation mode is ON (enabled by the user). Save tokens without lowering quality:",
    "- Prefer Grep/Glob and targeted Read (offset/limit) over reading whole files; do not re-read unchanged files already in context.",
    "- Keep tool output small: filter long command output (quiet flags, head/tail, grep) when the full output is not needed.",
    "- Batch independent tool calls; avoid repeating searches or commands whose results you already have.",
    config.verbosity === "concise" ? "- Be concise: lead with the answer, skip restating the request and long recaps; keep code complete." : "- Keep responses focused; avoid unnecessary recaps.",
    "- Never skip needed tests, security checks or warnings, and never truncate information the user needs, to save tokens."
  ];
  return lines.join("\n");
}
function autoGuidance() {
  return [
    "TokenStock adaptive mode is ON (enabled by the user). Scale effort to the task: brief, direct handling for simple requests;",
    "full context and reasoning for complex ones. Prefer targeted searches over whole-file reads and avoid re-reading unchanged files.",
    "Never trade correctness, security, or required tests for token savings."
  ].join(" ");
}
function guidanceFor(mode, config) {
  if (mode === "stock") return stockGuidance(config);
  if (mode === "auto") return autoGuidance();
  return null;
}

// src/optimizer/complexity.ts
var COMPLEX_WORDS = /\b(refactor|architect|architecture|design|migrat\w*|implement|build|rewrite|debug|investigate|optimi[sz]e|security|audit|performance|concurren\w*|race condition|end[- ]to[- ]end|integration|across|entire|whole (?:project|codebase|repo)|multiple files|all files|from scratch)\b/gi;
var SIMPLE_WORDS = /\b(what is|what's|explain|rename|typo|quick|small|simple|one[- ]line|format|list|show|where is|which file|how do i|fix the import|bump|version)\b/gi;
function classifyPrompt(prompt) {
  const p = (prompt || "").slice(0, 2e4);
  const signals = [];
  let score = 0;
  const words = p.split(/\s+/).filter(Boolean).length;
  if (words > 150) {
    score += 2;
    signals.push("long prompt");
  } else if (words > 50) {
    score += 1;
    signals.push("medium prompt");
  } else if (words < 15) {
    score -= 1;
    signals.push("short prompt");
  }
  const complexHits = new Set((p.match(COMPLEX_WORDS) ?? []).map((w) => w.toLowerCase()));
  if (complexHits.size) {
    score += Math.min(3, complexHits.size);
    signals.push(`complex terms: ${[...complexHits].slice(0, 3).join(", ")}`);
  }
  const simpleHits = (p.match(SIMPLE_WORDS) ?? []).length;
  if (simpleHits) {
    score -= Math.min(2, simpleHits);
    signals.push("simple-task phrasing");
  }
  if (/```/.test(p)) {
    score += 1;
    signals.push("code block");
  }
  const fileRefs = (p.match(/[\w./\\-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|cs|rb|php|c|cpp|h|md|json|ya?ml)\b/gi) ?? []).length;
  if (fileRefs >= 3) {
    score += 1;
    signals.push(`${fileRefs} file references`);
  }
  const level = score >= 3 ? "complex" : score <= 0 ? "simple" : "moderate";
  return { level, score, signals };
}
function autoHint(level, budgetPressure) {
  if (budgetPressure) {
    return level === "complex" ? "TokenStock: the user is near a personal token budget. Complete this task properly, but keep exploration targeted and responses brief." : "TokenStock: the user is near a personal token budget and this looks like a simple task \u2014 answer directly with minimal tool use.";
  }
  if (level === "simple") return "TokenStock: this looks like a simple task \u2014 answer directly, avoid broad exploration, keep the response brief.";
  return null;
}

// src/ledger/aggregate.ts
var zero = () => ({ input: 0, output: 0, cacheCreation: 0, cacheRead: 0, total: 0, messages: 0 });
function addTo(t, r) {
  t.input += r.input;
  t.output += r.output;
  t.cacheCreation += r.cacheCreation;
  t.cacheRead += r.cacheRead;
  t.total += r.input + r.output + r.cacheCreation + r.cacheRead;
  t.messages += 1;
  return t;
}
function sumRows(rows) {
  const t = zero();
  for (const r of rows) addTo(t, r);
  return t;
}
function budgetTokens(t, metric) {
  return metric === "total" ? t.total : t.total - t.cacheRead;
}

// src/optimizer/budget.ts
function buildBudgetStatus(store, config, now = Date.now()) {
  const periods = ["daily", "weekly", "monthly"].filter((p) => config.budgets[p]);
  if (!periods.length) return [];
  const today = localDay(now);
  const ws = weekStart(today), ms = monthStart(today);
  const from = ws < ms ? ws : ms;
  const rows = store.listUsage({ sinceTs: dayToDate(from).getTime() });
  return periods.map((period) => {
    const start = period === "daily" ? today : period === "weekly" ? ws : ms;
    const used = budgetTokens(sumRows(rows.filter((r) => r.day >= start && r.day <= today)), config.budgetMetric);
    const limit = config.budgets[period];
    return { period, limit, used, pct: used / limit, projected: null };
  });
}

// src/hooks/handler.ts
var READ_TOOLS = /* @__PURE__ */ new Set(["Read"]);
var EDIT_TOOLS = /* @__PURE__ */ new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
function ev(deps, sessionId, kind, mode, estSaved = 0, overheadTokens = 0, detail = {}) {
  const ts = deps.now ?? Date.now();
  const e = { ts, day: localDay(ts), sessionId, kind, mode, estSaved, overheadTokens, detail };
  deps.store.addEvent(e);
  return e;
}
function readKey(input, cwd) {
  const fp = input.file_path;
  if (typeof fp !== "string" || !fp || fp.length > 4096) return null;
  const abs = path5.resolve(cwd && !path5.isAbsolute(fp) ? path5.join(cwd, fp) : fp);
  const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : void 0;
  const offset = num(input.offset), limit = num(input.limit);
  const pages = typeof input.pages === "string" ? input.pages.slice(0, 32) : "";
  return { abs, key: `${normalizePath(abs)}|o=${offset ?? ""}|l=${limit ?? ""}|p=${pages}`, offset, limit };
}
function relInProject(abs, cwd) {
  if (!cwd) return null;
  const rel = path5.relative(path5.resolve(cwd), abs);
  if (!rel || rel.startsWith("..") || path5.isAbsolute(rel)) return null;
  return rel.split(path5.sep).join("/").slice(0, 300);
}
function responseChars(resp) {
  if (resp === null || resp === void 0) return 0;
  if (typeof resp === "string") return resp.length;
  if (typeof resp === "object") {
    const r = resp;
    let n = 0;
    for (const k of ["stdout", "stderr", "output", "content"]) if (typeof r[k] === "string") n += r[k].length;
    if (n) return n;
    try {
      return JSON.stringify(resp).length;
    } catch {
      return 0;
    }
  }
  return 0;
}
function handleHook(event, input, deps) {
  const { store, config } = deps;
  const mode = config.mode;
  const sid = safeId(input.session_id);
  const agent = safeId(input.agent_id, "main");
  const now = deps.now ?? Date.now();
  if (event !== "PreToolUse" && event !== "PostToolUse") store.setMeta(`lastHook:${event}`, String(now));
  switch (event) {
    case "SessionStart": {
      const out = {};
      if (input.source === "compact" || input.source === "clear" || input.source === "resume") store.clearReadCache(sid);
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      if (!config.onboarded) {
        updateConfig((c) => {
          c.onboarded = true;
        });
        out.systemMessage = "TokenStock is installed: usage tracking is on (stored locally in ~/.tokenstock). Run /tokenstock:stock to enable conservation, /tokenstock:balance for stats, /tokenstock:stock-help for all commands.";
      }
      const parts = [];
      const g = guidanceFor(mode, config);
      if (g) parts.push(g);
      if (mode !== "unstock" && config.workingSet && input.cwd) {
        const proj = projectIdentity(input.cwd);
        const ws = store.getWorkingSet(proj.hash, 12);
        const items = [];
        for (const w of ws) {
          const abs = path5.join(input.cwd, w.relPath);
          let st = null;
          try {
            st = fs5.statSync(abs);
          } catch {
          }
          if (!st || !st.isFile()) continue;
          items.push(st.mtimeMs > w.ts ? `${w.relPath} (modified since)` : w.relPath);
        }
        if (items.length) parts.push(`TokenStock checkpoint \u2014 files recently used in this project (paths only, not loaded): ${items.join(", ")}. Read them only if the task needs them.`);
      }
      const ctx = parts.join("\n\n");
      ev(deps, sid, "session_start", mode, 0, estimateTokens(ctx.length), { source: input.source ?? null });
      if (ctx) out.hookSpecificOutput = { hookEventName: "SessionStart", additionalContext: ctx };
      return Object.keys(out).length ? out : null;
    }
    case "UserPromptSubmit": {
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      const messages = [];
      const ctx = [];
      const budgets = buildBudgetStatus(store, config, now);
      let pressure = false;
      const today = localDay(now);
      for (const b of budgets) {
        if (b.pct >= 0.8) pressure = true;
        const periodStart = b.period === "daily" ? today : b.period === "weekly" ? weekStart(today) : monthStart(today);
        for (const threshold of [1, 0.8]) {
          if (b.pct < threshold) continue;
          const key = `budgetwarn:${b.period}:${periodStart}:${threshold}`;
          if (!store.getMeta(key)) {
            store.setMeta(key, String(now));
            const msg = threshold >= 1 ? `TokenStock: ${b.period} budget exceeded \u2014 ${fmtTokens(b.used)} of ${fmtTokens(b.limit)} (${fmtPct(b.pct)}). This is your personal budget, not an Anthropic limit.` : `TokenStock: ${fmtPct(b.pct)} of your ${b.period} token budget used (${fmtTokens(b.used)} / ${fmtTokens(b.limit)}).`;
            messages.push(msg);
            ev(deps, sid, "budget_warning", mode, 0, 0, { period: b.period, pct: Math.round(b.pct * 100) });
          }
          break;
        }
      }
      if (mode !== "unstock") {
        const rows = store.listUsage({ sessionId: sid }).filter((r) => r.agentId === "main");
        const last = rows[rows.length - 1];
        if (last) {
          const tokens = last.input + last.cacheCreation + last.cacheRead;
          const pct = tokens / config.contextWindow;
          if (pct * 100 >= config.contextWarnPct) {
            const bucket = Math.min(10, Math.floor(pct * 10));
            const key = `ctxwarn:${sid}:${bucket}`;
            if (!store.getMeta(key)) {
              store.setMeta(key, String(now));
              messages.push(`TokenStock: context is ~${fmtTokens(tokens)} tokens (${fmtPct(pct)} of ${fmtTokens(config.contextWindow)}). Every turn re-sends it; consider /compact, or /clear when switching tasks.`);
              ev(deps, sid, "context_warning", mode, 0, 0, { pct: Math.round(pct * 100) });
            }
          }
        }
        if (mode === "auto") {
          const c = classifyPrompt(input.prompt ?? "");
          const hint = autoHint(c.level, pressure);
          if (hint) ctx.push(hint);
        } else if (pressure) {
          ctx.push("TokenStock: the user is near a personal token budget \u2014 keep exploration targeted and responses brief, without skipping necessary work.");
        }
      }
      const out = {};
      if (messages.length) out.systemMessage = messages.join("\n");
      if (ctx.length) {
        const text = ctx.join("\n");
        out.hookSpecificOutput = { hookEventName: "UserPromptSubmit", additionalContext: text };
        ev(deps, sid, "guidance_injected", mode, 0, estimateTokens(text.length), { hook: "UserPromptSubmit" });
      }
      return Object.keys(out).length ? out : null;
    }
    case "PreToolUse": {
      if (mode === "unstock" || !config.readGuard) return null;
      if (!READ_TOOLS.has(input.tool_name ?? "") || !input.tool_input) return null;
      const k = readKey(input.tool_input, input.cwd);
      if (!k) return null;
      const entry = store.getReadCache(sid, agent, k.key);
      if (!entry) return null;
      const fp = fingerprintFile(k.abs);
      if (!fp || fp.fp !== entry.fp) return null;
      if (entry.deniedFp === fp.fp) {
        store.putReadCache({ ...entry, deniedFp: null, ts: now });
        ev(deps, sid, "duplicate_read_allowed", mode, -entry.estTokens, 0, { tokens: entry.estTokens });
        return null;
      }
      const name = path5.basename(k.abs);
      const reason = `TokenStock: ${name} is unchanged since you read it earlier in this conversation (same range), so its content is already in your context \u2014 use it instead of re-reading. If you genuinely need it again (e.g. it is no longer visible to you), repeat the identical Read and it will be allowed.`;
      store.putReadCache({ ...entry, deniedFp: fp.fp, ts: now });
      ev(deps, sid, "duplicate_read_blocked", mode, entry.estTokens, estimateTokens(reason.length), { tokens: entry.estTokens, ext: path5.extname(name).slice(0, 10) });
      return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
    }
    case "PostToolUse": {
      if (mode === "unstock") return null;
      const tool = input.tool_name ?? "";
      const ti = input.tool_input ?? {};
      if (READ_TOOLS.has(tool)) {
        const k = readKey(ti, input.cwd);
        if (!k) return null;
        const fp = fingerprintFile(k.abs);
        if (fp) store.putReadCache({ sessionId: sid, agentId: agent, key: k.key, fp: fp.fp, deniedFp: null, estTokens: estimateReadTokens(k.abs, fp.size, k.offset, k.limit), ts: now });
        const rel = relInProject(k.abs, input.cwd);
        if (rel) store.touchWorkingSet({ projectHash: projectIdentity(input.cwd).hash, relPath: rel, ts: now });
        return null;
      }
      if (EDIT_TOOLS.has(tool)) {
        const f = typeof ti.file_path === "string" ? ti.file_path : typeof ti.notebook_path === "string" ? ti.notebook_path : null;
        if (f) {
          const abs = path5.resolve(input.cwd && !path5.isAbsolute(f) ? path5.join(input.cwd, f) : f);
          const rel = relInProject(abs, input.cwd);
          if (rel) store.touchWorkingSet({ projectHash: projectIdentity(input.cwd).hash, relPath: rel, ts: now + 1 });
        }
        return null;
      }
      if (tool === "Bash") {
        const cmd = typeof ti.command === "string" ? ti.command : "";
        if (cmd) {
          const h = crypto3.createHash("sha1").update(cmd.trim()).digest("hex").slice(0, 16);
          const key = `bash:${h}`;
          const seen = store.getReadCache(sid, agent, key);
          if (seen) ev(deps, sid, "repeat_command", mode, 0, 0, { count: Number(seen.estTokens) + 1 });
          store.putReadCache({ sessionId: sid, agentId: agent, key, fp: h, deniedFp: null, estTokens: seen ? seen.estTokens + 1 : 1, ts: now });
        }
        const chars = responseChars(input.tool_response);
        if (chars >= config.largeOutputChars) {
          const text = `TokenStock: that command returned ~${fmtTokens(estimateTokens(chars))} tokens of output. For similar commands, filter output (quiet flags, | tail, grep) when the full text isn't needed \u2014 but keep anything required for correctness.`;
          ev(deps, sid, "large_output", mode, 0, estimateTokens(text.length), { tokens: estimateTokens(chars) });
          return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: text } };
        }
      }
      return null;
    }
    case "Stop": {
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      return null;
    }
    case "SubagentStop": {
      ingestSession(store, { sessionId: input.session_id, cwd: input.cwd, agentTranscriptPath: input.agent_transcript_path, agentId: agent === "main" ? "subagent" : agent });
      if (agent !== "main") store.clearReadCache(sid, agent);
      return null;
    }
    case "PreCompact": {
      store.clearReadCache(sid, agent);
      ev(deps, sid, "compaction", mode, 0, 0, { trigger: input.trigger === "auto" ? "auto" : "manual" });
      return null;
    }
    case "SessionEnd": {
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      store.clearReadCache(sid);
      store.pruneReadCache(now - 3 * 864e5);
      ev(deps, sid, "session_end", mode, 0, 0, { reason: typeof input.reason === "string" ? input.reason.slice(0, 40) : null });
      return null;
    }
    default:
      return null;
  }
}

// src/storage/sqlite.ts
import fs6 from "node:fs";
import path6 from "node:path";
import { createRequire } from "node:module";

// src/storage/store.ts
function computePerfStats(samples) {
  const by = /* @__PURE__ */ new Map();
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

// src/storage/sqlite.ts
var require_ = createRequire(import.meta.url);
function loadSqlite() {
  const orig = process.emitWarning;
  try {
    process.emitWarning = (w, ...rest) => {
      const text = typeof w === "string" ? w : w?.message ?? "";
      if (/sqlite/i.test(text)) return;
      return orig.call(process, w, ...rest);
    };
    return require_("node:sqlite");
  } catch {
    return null;
  } finally {
    process.emitWarning = orig;
  }
}
var MIGRATIONS = [
  // v1 — base ledger
  `CREATE TABLE IF NOT EXISTS usage (
     message_id TEXT PRIMARY KEY,
     session_id TEXT NOT NULL,
     agent_id TEXT NOT NULL,
     project_hash TEXT NOT NULL,
     project_name TEXT NOT NULL,
     model TEXT NOT NULL,
     ts INTEGER NOT NULL,
     day TEXT NOT NULL,
     input INTEGER NOT NULL DEFAULT 0,
     output INTEGER NOT NULL DEFAULT 0,
     cache_creation INTEGER NOT NULL DEFAULT 0,
     cache_read INTEGER NOT NULL DEFAULT 0,
     mode TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS usage_ts ON usage(ts);
   CREATE INDEX IF NOT EXISTS usage_session ON usage(session_id);
   CREATE TABLE IF NOT EXISTS events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts INTEGER NOT NULL, day TEXT NOT NULL, session_id TEXT NOT NULL,
     kind TEXT NOT NULL, mode TEXT NOT NULL,
     est_saved INTEGER NOT NULL DEFAULT 0, overhead_tokens INTEGER NOT NULL DEFAULT 0,
     detail TEXT NOT NULL DEFAULT '{}'
   );
   CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
   CREATE TABLE IF NOT EXISTS cursors (path TEXT PRIMARY KEY, offset INTEGER NOT NULL, size INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS read_cache (
     session_id TEXT NOT NULL, agent_id TEXT NOT NULL, key TEXT NOT NULL,
     fp TEXT NOT NULL, denied_fp TEXT, est_tokens INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL,
     PRIMARY KEY (session_id, agent_id, key)
   );
   CREATE TABLE IF NOT EXISTS mode_history (ts INTEGER NOT NULL, mode TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  // v2 — plugin overhead measurements + project working-set checkpoints
  `CREATE TABLE IF NOT EXISTS hook_perf (ts INTEGER NOT NULL, event TEXT NOT NULL, ms REAL NOT NULL);
   CREATE INDEX IF NOT EXISTS hook_perf_ts ON hook_perf(ts);
   CREATE TABLE IF NOT EXISTS working_set (
     project_hash TEXT NOT NULL, rel_path TEXT NOT NULL, ts INTEGER NOT NULL,
     PRIMARY KEY (project_hash, rel_path)
   );`
];
var rowToUsage = (r) => ({
  messageId: r.message_id,
  sessionId: r.session_id,
  agentId: r.agent_id,
  projectHash: r.project_hash,
  projectName: r.project_name,
  model: r.model,
  ts: Number(r.ts),
  day: r.day,
  input: Number(r.input),
  output: Number(r.output),
  cacheCreation: Number(r.cache_creation),
  cacheRead: Number(r.cache_read),
  mode: r.mode
});
var rowToEvent = (r) => {
  let detail = {};
  try {
    detail = JSON.parse(r.detail);
  } catch {
  }
  return {
    id: Number(r.id),
    ts: Number(r.ts),
    day: r.day,
    sessionId: r.session_id,
    kind: r.kind,
    mode: r.mode,
    estSaved: Number(r.est_saved),
    overheadTokens: Number(r.overhead_tokens),
    detail
  };
};
var SqliteStore = class {
  backend = "sqlite";
  db;
  schemaVersion = 0;
  constructor(file, sqlite, targetVersion = MIGRATIONS.length) {
    if (file !== ":memory:") fs6.mkdirSync(path6.dirname(file), { recursive: true, mode: 448 });
    const existed = file !== ":memory:" && fs6.existsSync(file);
    this.db = new sqlite.DatabaseSync(file);
    if (file !== ":memory:" && !existed) {
      try {
        fs6.chmodSync(file, 384);
      } catch {
      }
    }
    this.db.exec("PRAGMA busy_timeout = 8000;");
    if (file !== ":memory:") {
      try {
        this.db.exec("PRAGMA journal_mode = WAL;");
      } catch {
      }
    }
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.migrate(targetVersion);
  }
  migrate(target) {
    const current = Number(this.db.prepare("PRAGMA user_version").get().user_version);
    if (current > MIGRATIONS.length) {
      throw new Error(`Ledger schema v${current} is newer than this TokenStock (v${MIGRATIONS.length}). Update the plugin.`);
    }
    if (current < target) {
      this.tx(() => {
        const now = Number(this.db.prepare("PRAGMA user_version").get().user_version);
        for (let v = now; v < target; v++) this.db.exec(MIGRATIONS[v]);
        if (now < target) this.db.exec(`PRAGMA user_version = ${target}`);
      });
    }
    this.schemaVersion = Number(this.db.prepare("PRAGMA user_version").get().user_version);
  }
  tx(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
      }
      throw e;
    }
  }
  upsertUsage(rows) {
    if (!rows.length) return { inserted: 0, updated: 0 };
    const exists = this.db.prepare("SELECT 1 AS x FROM usage WHERE message_id = ?");
    const stmt = this.db.prepare(`INSERT INTO usage
      (message_id, session_id, agent_id, project_hash, project_name, model, ts, day, input, output, cache_creation, cache_read, mode)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(message_id) DO UPDATE SET
        input = max(input, excluded.input),
        output = max(output, excluded.output),
        cache_creation = max(cache_creation, excluded.cache_creation),
        cache_read = max(cache_read, excluded.cache_read)`);
    let inserted = 0, updated = 0;
    this.tx(() => {
      for (const r of rows) {
        if (exists.get(r.messageId)) updated++;
        else inserted++;
        stmt.run(
          r.messageId,
          r.sessionId,
          r.agentId,
          r.projectHash,
          r.projectName,
          r.model,
          r.ts,
          r.day,
          r.input,
          r.output,
          r.cacheCreation,
          r.cacheRead,
          r.mode
        );
      }
    });
    return { inserted, updated };
  }
  listUsage(opts = {}) {
    const where = [];
    const args = [];
    if (opts.sinceTs !== void 0) {
      where.push("ts >= ?");
      args.push(opts.sinceTs);
    }
    if (opts.sessionId) {
      where.push("session_id = ?");
      args.push(opts.sessionId);
    }
    const sql = `SELECT * FROM usage ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ts`;
    return this.db.prepare(sql).all(...args).map(rowToUsage);
  }
  addEvent(e) {
    this.db.prepare("INSERT INTO events (ts, day, session_id, kind, mode, est_saved, overhead_tokens, detail) VALUES (?,?,?,?,?,?,?,?)").run(e.ts, e.day, e.sessionId, e.kind, e.mode, Math.round(e.estSaved), Math.round(e.overheadTokens), JSON.stringify(e.detail ?? {}));
  }
  listEvents(opts = {}) {
    const where = [];
    const args = [];
    if (opts.sinceTs !== void 0) {
      where.push("ts >= ?");
      args.push(opts.sinceTs);
    }
    if (opts.kinds?.length) {
      where.push(`kind IN (${opts.kinds.map(() => "?").join(",")})`);
      args.push(...opts.kinds);
    }
    let sql = `SELECT * FROM events ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ts DESC, id DESC`;
    if (opts.limit) {
      sql += " LIMIT ?";
      args.push(opts.limit);
    }
    return this.db.prepare(sql).all(...args).map(rowToEvent).reverse();
  }
  getCursor(file) {
    const r = this.db.prepare("SELECT offset, size FROM cursors WHERE path = ?").get(file);
    return r ? { offset: Number(r.offset), size: Number(r.size) } : null;
  }
  setCursor(file, offset, size) {
    this.db.prepare(`INSERT INTO cursors (path, offset, size, updated_at) VALUES (?,?,?,?)
      ON CONFLICT(path) DO UPDATE SET offset = excluded.offset, size = excluded.size, updated_at = excluded.updated_at`).run(file, offset, size, Date.now());
  }
  getReadCache(sessionId, agentId, key) {
    const r = this.db.prepare("SELECT * FROM read_cache WHERE session_id = ? AND agent_id = ? AND key = ?").get(sessionId, agentId, key);
    return r ? { sessionId: r.session_id, agentId: r.agent_id, key: r.key, fp: r.fp, deniedFp: r.denied_fp ?? null, estTokens: Number(r.est_tokens), ts: Number(r.ts) } : null;
  }
  putReadCache(e) {
    this.db.prepare(`INSERT INTO read_cache (session_id, agent_id, key, fp, denied_fp, est_tokens, ts) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(session_id, agent_id, key) DO UPDATE SET fp = excluded.fp, denied_fp = excluded.denied_fp, est_tokens = excluded.est_tokens, ts = excluded.ts`).run(e.sessionId, e.agentId, e.key, e.fp, e.deniedFp, e.estTokens, e.ts);
  }
  clearReadCache(sessionId, agentId) {
    const r = agentId ? this.db.prepare("DELETE FROM read_cache WHERE session_id = ? AND agent_id = ?").run(sessionId, agentId) : this.db.prepare("DELETE FROM read_cache WHERE session_id = ?").run(sessionId);
    return Number(r.changes);
  }
  pruneReadCache(olderThanTs) {
    return Number(this.db.prepare("DELETE FROM read_cache WHERE ts < ?").run(olderThanTs).changes);
  }
  touchWorkingSet(e) {
    this.db.prepare(`INSERT INTO working_set (project_hash, rel_path, ts) VALUES (?,?,?)
      ON CONFLICT(project_hash, rel_path) DO UPDATE SET ts = excluded.ts`).run(e.projectHash, e.relPath, e.ts);
  }
  getWorkingSet(projectHash, limit) {
    return this.db.prepare("SELECT * FROM working_set WHERE project_hash = ? ORDER BY ts DESC LIMIT ?").all(projectHash, limit).map((r) => ({ projectHash: r.project_hash, relPath: r.rel_path, ts: Number(r.ts) }));
  }
  addPerf(s) {
    this.db.prepare("INSERT INTO hook_perf (ts, event, ms) VALUES (?,?,?)").run(s.ts, s.event, s.ms);
  }
  perfStats(sinceTs = 0) {
    const rows = this.db.prepare("SELECT ts, event, ms FROM hook_perf WHERE ts >= ?").all(sinceTs).map((r) => ({ ts: Number(r.ts), event: r.event, ms: Number(r.ms) }));
    return computePerfStats(rows);
  }
  addModeChange(ts, mode) {
    this.db.prepare("INSERT INTO mode_history (ts, mode) VALUES (?,?)").run(ts, mode);
  }
  modeHistory() {
    return this.db.prepare("SELECT ts, mode FROM mode_history ORDER BY ts").all().map((r) => ({ ts: Number(r.ts), mode: r.mode }));
  }
  getMeta(key) {
    const r = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key);
    return r ? String(r.value) : null;
  }
  setMeta(key, value) {
    this.db.prepare("INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }
  resetAll() {
    this.tx(() => {
      for (const t of ["usage", "events", "read_cache", "meta", "hook_perf", "working_set"]) {
        this.db.exec(`DELETE FROM ${t}`);
      }
    });
  }
  /** Consistent online backup into a new file (VACUUM INTO). */
  backupTo(file) {
    const escaped = file.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}'`);
  }
  close() {
    try {
      this.db.close();
    } catch {
    }
  }
};

// src/storage/jsonl.ts
import fs8 from "node:fs";
import path8 from "node:path";

// src/storage/lock.ts
import fs7 from "node:fs";
import path7 from "node:path";
import crypto4 from "node:crypto";
var sab = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  Atomics.wait(sab, 0, 0, ms);
}
function readOwner(lockDir) {
  try {
    return fs7.readFileSync(path7.join(lockDir, "owner"), "utf8");
  } catch {
    return null;
  }
}
function withLock(lockDir, fn, timeoutMs = 1e4, staleMs = 3e4) {
  const token = `${process.pid}:${crypto4.randomBytes(8).toString("hex")}`;
  const start = Date.now();
  for (; ; ) {
    try {
      fs7.mkdirSync(lockDir);
      fs7.writeFileSync(path7.join(lockDir, "owner"), token);
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      try {
        const st = fs7.statSync(lockDir);
        const ownerAge = (() => {
          try {
            return Date.now() - fs7.statSync(path7.join(lockDir, "owner")).mtimeMs;
          } catch {
            return Date.now() - st.mtimeMs;
          }
        })();
        if (ownerAge > staleMs) {
          const grave = `${lockDir}.stale-${token.replace(":", "-")}`;
          fs7.renameSync(lockDir, grave);
          fs7.rmSync(grave, { recursive: true, force: true });
          continue;
        }
      } catch {
      }
      if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for lock ${lockDir}`);
      sleepSync(15 + Math.floor(Math.random() * 25));
    }
  }
  try {
    return fn();
  } finally {
    try {
      if (readOwner(lockDir) === token) fs7.rmSync(lockDir, { recursive: true, force: true });
    } catch {
    }
  }
}

// src/storage/jsonl.ts
var emptyState = () => ({ schema: 2, cursors: {}, readCache: {}, modeHistory: [], meta: {}, workingSet: {}, nextEventId: 1 });
function readLines(file) {
  let text = "";
  try {
    text = fs8.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
    }
  }
  return out;
}
var JsonlStore = class {
  constructor(dir) {
    this.dir = dir;
    fs8.mkdirSync(dir, { recursive: true, mode: 448 });
    this.lockDir = path8.join(dir, ".lock");
  }
  dir;
  backend = "jsonl";
  schemaVersion = 2;
  lockDir;
  f(name) {
    return path8.join(this.dir, name);
  }
  locked(fn) {
    return withLock(this.lockDir, fn);
  }
  loadState() {
    let text;
    try {
      text = fs8.readFileSync(this.f("state.json"), "utf8");
    } catch {
      return emptyState();
    }
    try {
      const s = JSON.parse(text);
      return { ...emptyState(), ...s };
    } catch (err) {
      const bak = this.f(`state.json.corrupt-${Date.now()}`);
      try {
        fs8.copyFileSync(this.f("state.json"), bak);
      } catch {
      }
      logError("jsonl-state", err);
      return emptyState();
    }
  }
  saveState(s) {
    writeFileAtomic(this.f("state.json"), JSON.stringify(s));
  }
  mutate(fn) {
    return this.locked(() => {
      const s = this.loadState();
      const r = fn(s);
      this.saveState(s);
      return r;
    });
  }
  mergedUsage() {
    const m = /* @__PURE__ */ new Map();
    for (const r of readLines(this.f("usage.jsonl"))) {
      const prev = m.get(r.messageId);
      if (!prev) {
        m.set(r.messageId, r);
        continue;
      }
      prev.input = Math.max(prev.input, r.input);
      prev.output = Math.max(prev.output, r.output);
      prev.cacheCreation = Math.max(prev.cacheCreation, r.cacheCreation);
      prev.cacheRead = Math.max(prev.cacheRead, r.cacheRead);
    }
    return m;
  }
  upsertUsage(rows) {
    if (!rows.length) return { inserted: 0, updated: 0 };
    return this.locked(() => {
      const existing = this.mergedUsage();
      let inserted = 0, updated = 0;
      const lines = [];
      for (const r of rows) {
        const prev = existing.get(r.messageId);
        if (!prev) {
          inserted++;
          existing.set(r.messageId, { ...r });
          lines.push(JSON.stringify(r));
        } else {
          updated++;
          if (r.input > prev.input || r.output > prev.output || r.cacheCreation > prev.cacheCreation || r.cacheRead > prev.cacheRead) {
            const merged = {
              ...prev,
              input: Math.max(prev.input, r.input),
              output: Math.max(prev.output, r.output),
              cacheCreation: Math.max(prev.cacheCreation, r.cacheCreation),
              cacheRead: Math.max(prev.cacheRead, r.cacheRead)
            };
            existing.set(r.messageId, merged);
            lines.push(JSON.stringify(merged));
          }
        }
      }
      if (lines.length) fs8.appendFileSync(this.f("usage.jsonl"), lines.join("\n") + "\n", { mode: 384 });
      return { inserted, updated };
    });
  }
  listUsage(opts = {}) {
    return [...this.mergedUsage().values()].filter((r) => (opts.sinceTs === void 0 || r.ts >= opts.sinceTs) && (!opts.sessionId || r.sessionId === opts.sessionId)).sort((a, b) => a.ts - b.ts);
  }
  addEvent(e) {
    this.mutate((s) => {
      const id = s.nextEventId++;
      fs8.appendFileSync(this.f("events.jsonl"), JSON.stringify({ ...e, id }) + "\n", { mode: 384 });
    });
  }
  listEvents(opts = {}) {
    let ev2 = readLines(this.f("events.jsonl")).filter((e) => (opts.sinceTs === void 0 || e.ts >= opts.sinceTs) && (!opts.kinds?.length || opts.kinds.includes(e.kind))).sort((a, b) => a.ts - b.ts || (a.id ?? 0) - (b.id ?? 0));
    if (opts.limit) ev2 = ev2.slice(-opts.limit);
    return ev2;
  }
  getCursor(file) {
    return this.loadState().cursors[file] ?? null;
  }
  setCursor(file, offset, size) {
    this.mutate((s) => {
      s.cursors[file] = { offset, size };
    });
  }
  rk(sessionId, agentId, key) {
    return `${sessionId}\0${agentId}\0${key}`;
  }
  getReadCache(sessionId, agentId, key) {
    return this.loadState().readCache[this.rk(sessionId, agentId, key)] ?? null;
  }
  putReadCache(e) {
    this.mutate((s) => {
      s.readCache[this.rk(e.sessionId, e.agentId, e.key)] = e;
    });
  }
  clearReadCache(sessionId, agentId) {
    return this.mutate((s) => {
      let n = 0;
      for (const [k, v] of Object.entries(s.readCache)) {
        if (v.sessionId === sessionId && (!agentId || v.agentId === agentId)) {
          delete s.readCache[k];
          n++;
        }
      }
      return n;
    });
  }
  pruneReadCache(olderThanTs) {
    return this.mutate((s) => {
      let n = 0;
      for (const [k, v] of Object.entries(s.readCache)) if (v.ts < olderThanTs) {
        delete s.readCache[k];
        n++;
      }
      return n;
    });
  }
  touchWorkingSet(e) {
    this.mutate((s) => {
      s.workingSet[`${e.projectHash}\0${e.relPath}`] = e;
    });
  }
  getWorkingSet(projectHash, limit) {
    return Object.values(this.loadState().workingSet).filter((w) => w.projectHash === projectHash).sort((a, b) => b.ts - a.ts).slice(0, limit);
  }
  addPerf(sample) {
    this.locked(() => fs8.appendFileSync(this.f("perf.jsonl"), JSON.stringify(sample) + "\n", { mode: 384 }));
  }
  perfStats(sinceTs = 0) {
    return computePerfStats(readLines(this.f("perf.jsonl")).filter((p) => p.ts >= sinceTs));
  }
  addModeChange(ts, mode) {
    this.mutate((s) => {
      s.modeHistory.push({ ts, mode });
    });
  }
  modeHistory() {
    return [...this.loadState().modeHistory].sort((a, b) => a.ts - b.ts);
  }
  getMeta(key) {
    return this.loadState().meta[key] ?? null;
  }
  setMeta(key, value) {
    this.mutate((s) => {
      s.meta[key] = value;
    });
  }
  resetAll() {
    this.locked(() => {
      for (const n of ["usage.jsonl", "events.jsonl", "perf.jsonl"]) {
        try {
          fs8.unlinkSync(this.f(n));
        } catch {
        }
      }
      const prev = this.loadState();
      this.saveState({ ...emptyState(), cursors: prev.cursors, modeHistory: prev.modeHistory, nextEventId: prev.nextEventId });
    });
  }
  close() {
  }
};

// src/storage/index.ts
function openStore() {
  ensureHome();
  const forced = process.env.TOKENSTOCK_BACKEND;
  if (forced !== "jsonl") {
    const sqlite = loadSqlite();
    if (sqlite) return new SqliteStore(paths.db, sqlite);
    if (forced === "sqlite") throw new Error("TOKENSTOCK_BACKEND=sqlite but node:sqlite is unavailable in this Node version");
  }
  return new JsonlStore(paths.jsonlDir);
}

// src/cli/shim.ts
import fs9 from "node:fs";
import path9 from "node:path";
function recordPluginRoot(root) {
  if (!root || !path9.isAbsolute(root)) return;
  const cli = path9.join(root, "dist", "cli.mjs");
  if (!fs9.existsSync(cli)) return;
  ensureHome();
  let prev = "";
  try {
    prev = JSON.parse(fs9.readFileSync(paths.pluginRoot, "utf8")).root;
  } catch {
  }
  if (prev !== root) writeFileAtomic(paths.pluginRoot, JSON.stringify({ root, updatedAt: (/* @__PURE__ */ new Date()).toISOString() }, null, 2));
  installShim();
}
var SHIM_SOURCE = `#!/usr/bin/env node
// TokenStock launcher (auto-generated). Follows the current plugin install location.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const home = process.env.TOKENSTOCK_HOME || path.join(os.homedir(), '.tokenstock');
let root;
try { root = JSON.parse(fs.readFileSync(path.join(home, 'plugin-root.json'), 'utf8')).root; } catch {}
const cli = root && path.join(root, 'dist', 'cli.mjs');
if (!cli || !fs.existsSync(cli)) {
  console.error('TokenStock plugin location unknown or plugin removed. Start Claude Code once with the plugin enabled, or reinstall it.');
  process.exit(1);
}
await import(pathToFileURL(cli).href);
`;
function shimPath() {
  return path9.join(paths.bin, "tokenstock.mjs");
}
function installShim() {
  const file = shimPath();
  let cur = "";
  try {
    cur = fs9.readFileSync(file, "utf8");
  } catch {
  }
  if (cur !== SHIM_SOURCE) writeFileAtomic(file, SHIM_SOURCE);
  return file;
}

// src/hooks/main.ts
var KNOWN = /* @__PURE__ */ new Set(["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop", "SubagentStop", "PreCompact", "SessionEnd"]);
function main() {
  const event = process.argv[2] ?? "";
  if (!KNOWN.has(event)) process.exit(0);
  let input = {};
  try {
    const raw = fs10.readFileSync(0, "utf8");
    if (raw.trim()) input = JSON.parse(raw);
    if (!input || typeof input !== "object") input = {};
  } catch (err) {
    logError(`hook:${event}:stdin`, err);
    process.exit(0);
  }
  let out = null;
  let store = null;
  try {
    store = openStore();
    if (event === "SessionStart" && process.env.CLAUDE_PLUGIN_ROOT) recordPluginRoot(process.env.CLAUDE_PLUGIN_ROOT);
    out = handleHook(event, input, { store, config: loadConfig() });
    try {
      store.addPerf({ ts: Date.now(), event, ms: Math.round(performance.now() * 10) / 10 });
    } catch {
    }
  } catch (err) {
    logError(`hook:${event}`, err);
    out = null;
  } finally {
    store?.close();
  }
  if (out) process.stdout.write(JSON.stringify(out));
  process.exit(0);
}
main();
