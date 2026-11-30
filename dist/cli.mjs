#!/usr/bin/env node
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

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
var paths;
var init_paths = __esm({
  "src/core/paths.ts"() {
    "use strict";
    paths = {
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
  }
});

// src/core/types.ts
var MODES;
var init_types = __esm({
  "src/core/types.ts"() {
    "use strict";
    MODES = ["stock", "auto", "unstock"];
  }
});

// src/security/validate.ts
import path2 from "node:path";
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
function resolveOutputPath(baseDir, requested, defaultName) {
  const name = requested && requested.trim() ? requested.trim() : defaultName;
  if (/[\0\r\n]/.test(name)) throw new ValidationError("Invalid characters in output path");
  const ext = path2.extname(name).toLowerCase();
  if (![".json", ".csv", ".md", ".txt"].includes(ext)) throw new ValidationError("Output file must end in .json, .csv, .md or .txt");
  const resolved = path2.resolve(baseDir, name);
  const rel = path2.relative(baseDir, resolved);
  if (!rel || rel.startsWith("..") || path2.isAbsolute(rel)) throw new ValidationError(`Output files are written inside ${baseDir}; give a file name, not a path outside it`);
  return resolved;
}
function isInside(root, child) {
  const rel = path2.relative(path2.resolve(root), path2.resolve(child));
  return rel === "" || !rel.startsWith("..") && !path2.isAbsolute(rel);
}
function parsePort(v) {
  const n = toNonNegInt(v, "port", 65535);
  if (n < 1024) throw new ValidationError("port must be between 1024 and 65535");
  return n;
}
var ValidationError;
var init_validate = __esm({
  "src/security/validate.ts"() {
    "use strict";
    ValidationError = class extends Error {
      constructor(message) {
        super(message);
        this.name = "ValidationError";
      }
    };
  }
});

// src/core/config.ts
import fs2 from "node:fs";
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
function setConfigValue(c, key, value) {
  const k = oneOf(key, SETTABLE_KEYS, "key");
  const asBool = (v) => {
    if (typeof v === "boolean") return v;
    if (v === "true" || v === "on" || v === "1") return true;
    if (v === "false" || v === "off" || v === "0") return false;
    throw new ValidationError(`${k} must be true or false`);
  };
  const next = clone(c);
  switch (k) {
    case "budgetMetric":
      next.budgetMetric = oneOf(value, ["total", "excludeCacheRead"], k);
      break;
    case "verbosity":
      next.verbosity = oneOf(value, ["concise", "normal"], k);
      break;
    case "readGuard":
    case "workingSet":
    case "showProjectNames":
      next[k] = asBool(value);
      break;
    case "simulator.enabled":
      next.simulator.enabled = asBool(value);
      break;
    case "simulator.dailyAllowance":
      next.simulator.dailyAllowance = toNonNegInt(value, k);
      break;
    case "simulator.maxBank":
      next.simulator.maxBank = toNonNegInt(value, k);
      break;
    case "simulator.expiryDays":
      next.simulator.expiryDays = toNonNegInt(value, k, 3650);
      break;
    default:
      next[k] = toNonNegInt(value, k, 1e7);
  }
  const clean = sanitizeConfig(next);
  if (clean[k] !== void 0 && k.indexOf(".") < 0 && JSON.stringify(clean[k]) !== JSON.stringify(next[k])) {
    throw new ValidationError(`${k}: value out of range`);
  }
  return clean;
}
var BUDGET_PERIODS, DEFAULT_CONFIG, SETTABLE_KEYS;
var init_config = __esm({
  "src/core/config.ts"() {
    "use strict";
    init_paths();
    init_types();
    init_validate();
    BUDGET_PERIODS = ["daily", "weekly", "monthly"];
    DEFAULT_CONFIG = {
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
    SETTABLE_KEYS = [
      "budgetMetric",
      "verbosity",
      "contextWindow",
      "contextWarnPct",
      "readGuard",
      "largeOutputChars",
      "workingSet",
      "showProjectNames",
      "dashboardPort",
      "simulator.enabled",
      "simulator.dailyAllowance",
      "simulator.maxBank",
      "simulator.expiryDays"
    ];
  }
});

// src/core/version.ts
var VERSION;
var init_version = __esm({
  "src/core/version.ts"() {
    "use strict";
    VERSION = true ? "1.0.0" : "1.0.0-dev";
  }
});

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
function bar(pct, width = 20) {
  const p = Math.max(0, Math.min(1, pct));
  const filled = Math.round(p * width);
  return "\u2588".repeat(filled) + "\u2591".repeat(width - filled);
}
function table(headers, rows) {
  const cells = [headers, ...rows.map((r) => r.map(String))];
  const widths = headers.map((_, i) => Math.max(...cells.map((r) => (r[i] ?? "").length)));
  const line = (r) => r.map((c, i) => i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i])).join("  ");
  return [line(cells[0]), widths.map((w) => "\u2500".repeat(w)).join("  "), ...cells.slice(1).map(line)].join("\n");
}
var init_format = __esm({
  "src/core/format.ts"() {
    "use strict";
  }
});

// src/core/time.ts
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
function daysBetween(a, b) {
  const da = dayToDate(a), db = dayToDate(b);
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 864e5);
}
function weekStart(day) {
  const d = dayToDate(day);
  const dow = (d.getDay() + 6) % 7;
  return addDays(day, -dow);
}
function monthStart(day) {
  return `${day.slice(0, 7)}-01`;
}
function daysInMonth(day) {
  const d = dayToDate(day);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}
function dayRange(from, to) {
  const out = [];
  const n = daysBetween(from, to);
  for (let i = 0; i <= n; i++) out.push(addDays(from, i));
  return out;
}
var pad;
var init_time = __esm({
  "src/core/time.ts"() {
    "use strict";
    pad = (n) => String(n).padStart(2, "0");
  }
});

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
var init_store = __esm({
  "src/storage/store.ts"() {
    "use strict";
  }
});

// src/storage/sqlite.ts
import fs3 from "node:fs";
import path3 from "node:path";
import { createRequire } from "node:module";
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
var require_, MIGRATIONS, rowToUsage, rowToEvent, SqliteStore;
var init_sqlite = __esm({
  "src/storage/sqlite.ts"() {
    "use strict";
    init_store();
    require_ = createRequire(import.meta.url);
    MIGRATIONS = [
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
    rowToUsage = (r) => ({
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
    rowToEvent = (r) => {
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
    SqliteStore = class {
      backend = "sqlite";
      db;
      schemaVersion = 0;
      constructor(file, sqlite, targetVersion = MIGRATIONS.length) {
        if (file !== ":memory:") fs3.mkdirSync(path3.dirname(file), { recursive: true, mode: 448 });
        const existed = file !== ":memory:" && fs3.existsSync(file);
        this.db = new sqlite.DatabaseSync(file);
        if (file !== ":memory:" && !existed) {
          try {
            fs3.chmodSync(file, 384);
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
  }
});

// src/storage/lock.ts
import fs4 from "node:fs";
import path4 from "node:path";
import crypto from "node:crypto";
function sleepSync(ms) {
  Atomics.wait(sab, 0, 0, ms);
}
function readOwner(lockDir) {
  try {
    return fs4.readFileSync(path4.join(lockDir, "owner"), "utf8");
  } catch {
    return null;
  }
}
function withLock(lockDir, fn, timeoutMs = 1e4, staleMs = 3e4) {
  const token = `${process.pid}:${crypto.randomBytes(8).toString("hex")}`;
  const start = Date.now();
  for (; ; ) {
    try {
      fs4.mkdirSync(lockDir);
      fs4.writeFileSync(path4.join(lockDir, "owner"), token);
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      try {
        const st = fs4.statSync(lockDir);
        const ownerAge = (() => {
          try {
            return Date.now() - fs4.statSync(path4.join(lockDir, "owner")).mtimeMs;
          } catch {
            return Date.now() - st.mtimeMs;
          }
        })();
        if (ownerAge > staleMs) {
          const grave = `${lockDir}.stale-${token.replace(":", "-")}`;
          fs4.renameSync(lockDir, grave);
          fs4.rmSync(grave, { recursive: true, force: true });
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
      if (readOwner(lockDir) === token) fs4.rmSync(lockDir, { recursive: true, force: true });
    } catch {
    }
  }
}
var sab;
var init_lock = __esm({
  "src/storage/lock.ts"() {
    "use strict";
    sab = new Int32Array(new SharedArrayBuffer(4));
  }
});

// src/storage/jsonl.ts
import fs5 from "node:fs";
import path5 from "node:path";
function readLines(file) {
  let text = "";
  try {
    text = fs5.readFileSync(file, "utf8");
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
var emptyState, JsonlStore;
var init_jsonl = __esm({
  "src/storage/jsonl.ts"() {
    "use strict";
    init_store();
    init_lock();
    init_paths();
    emptyState = () => ({ schema: 2, cursors: {}, readCache: {}, modeHistory: [], meta: {}, workingSet: {}, nextEventId: 1 });
    JsonlStore = class {
      constructor(dir) {
        this.dir = dir;
        fs5.mkdirSync(dir, { recursive: true, mode: 448 });
        this.lockDir = path5.join(dir, ".lock");
      }
      dir;
      backend = "jsonl";
      schemaVersion = 2;
      lockDir;
      f(name) {
        return path5.join(this.dir, name);
      }
      locked(fn) {
        return withLock(this.lockDir, fn);
      }
      loadState() {
        let text;
        try {
          text = fs5.readFileSync(this.f("state.json"), "utf8");
        } catch {
          return emptyState();
        }
        try {
          const s = JSON.parse(text);
          return { ...emptyState(), ...s };
        } catch (err) {
          const bak = this.f(`state.json.corrupt-${Date.now()}`);
          try {
            fs5.copyFileSync(this.f("state.json"), bak);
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
          if (lines.length) fs5.appendFileSync(this.f("usage.jsonl"), lines.join("\n") + "\n", { mode: 384 });
          return { inserted, updated };
        });
      }
      listUsage(opts = {}) {
        return [...this.mergedUsage().values()].filter((r) => (opts.sinceTs === void 0 || r.ts >= opts.sinceTs) && (!opts.sessionId || r.sessionId === opts.sessionId)).sort((a, b) => a.ts - b.ts);
      }
      addEvent(e) {
        this.mutate((s) => {
          const id = s.nextEventId++;
          fs5.appendFileSync(this.f("events.jsonl"), JSON.stringify({ ...e, id }) + "\n", { mode: 384 });
        });
      }
      listEvents(opts = {}) {
        let ev = readLines(this.f("events.jsonl")).filter((e) => (opts.sinceTs === void 0 || e.ts >= opts.sinceTs) && (!opts.kinds?.length || opts.kinds.includes(e.kind))).sort((a, b) => a.ts - b.ts || (a.id ?? 0) - (b.id ?? 0));
        if (opts.limit) ev = ev.slice(-opts.limit);
        return ev;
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
        this.locked(() => fs5.appendFileSync(this.f("perf.jsonl"), JSON.stringify(sample) + "\n", { mode: 384 }));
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
              fs5.unlinkSync(this.f(n));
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
  }
});

// src/storage/index.ts
import fs6 from "node:fs";
import path6 from "node:path";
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
function withStore(fn) {
  const s = openStore();
  try {
    return fn(s);
  } finally {
    s.close();
  }
}
function backupLedger(store, label = "manual") {
  ensureHome();
  const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  if (store instanceof SqliteStore) {
    const file = path6.join(paths.backups, `ledger-${label}-${stamp}.db`);
    store.backupTo(file);
    return file;
  }
  const dir = path6.join(paths.backups, `ledger-${label}-${stamp}`);
  fs6.cpSync(paths.jsonlDir, dir, { recursive: true, filter: (src) => !src.endsWith(".lock") });
  return dir;
}
var init_storage = __esm({
  "src/storage/index.ts"() {
    "use strict";
    init_paths();
    init_sqlite();
    init_jsonl();
  }
});

// src/banking/simulation.ts
var HypotheticalSimulationProvider;
var init_simulation = __esm({
  "src/banking/simulation.ts"() {
    "use strict";
    init_time();
    HypotheticalSimulationProvider = class {
      constructor(params) {
        this.params = params;
      }
      params;
      id = "hypothetical-simulation";
      kind = "simulation";
      label = "Hypothetical simulation (not real tokens)";
      lots = [];
      expiredTotal = 0;
      asOf = "";
      isAvailable() {
        return this.params.dailyAllowance > 0;
      }
      expire(day) {
        let expired = 0;
        this.lots = this.lots.filter((l) => {
          if (daysBetween(l.expiresOn, day) >= 0) {
            expired += l.amount;
            return false;
          }
          return true;
        });
        this.expiredTotal += expired;
        return expired;
      }
      balanceNow() {
        return this.lots.reduce((a, l) => a + l.amount, 0);
      }
      deposit(req) {
        this.asOf = req.day;
        let amount = Math.max(0, Math.floor(req.amount));
        if (this.params.maxBank > 0) amount = Math.min(amount, Math.max(0, this.params.maxBank - this.balanceNow()));
        if (amount > 0) this.lots.push({ depositedOn: req.day, amount, expiresOn: addDays(req.day, this.params.expiryDays) });
        return this.getBalance();
      }
      withdraw(req) {
        this.asOf = req.day;
        let need = Math.max(0, Math.floor(req.amount));
        for (const l of this.lots) {
          if (need <= 0) break;
          const take = Math.min(l.amount, need);
          l.amount -= take;
          need -= take;
        }
        this.lots = this.lots.filter((l) => l.amount > 0);
        return this.getBalance();
      }
      getBalance() {
        return { hypothetical: true, balance: this.balanceNow(), unit: "tokens", asOf: this.asOf, expired: this.expiredTotal, lots: this.lots.map((l) => ({ ...l })) };
      }
      /** Replay a range of days. `usedByDay` holds observed usage (missing day = 0 = inactive). */
      run(from, to, usedByDay) {
        const days = [];
        let uncovered = 0;
        for (const day of dayRange(from, to)) {
          const expired = this.expire(day);
          const used = usedByDay.get(day) ?? 0;
          const allowance = this.params.dailyAllowance;
          let deposited = 0, withdrawn = 0;
          if (used <= allowance) {
            const before = this.balanceNow();
            this.deposit({ amount: allowance - used, day });
            deposited = this.balanceNow() - before;
          } else {
            const before = this.balanceNow();
            this.withdraw({ amount: used - allowance, day });
            withdrawn = before - this.balanceNow();
            uncovered += used - allowance - withdrawn;
          }
          days.push({ day, allowance, used, deposited, withdrawn, expired, balance: this.balanceNow() });
        }
        this.asOf = to;
        return { days, final: this.getBalance(), uncovered };
      }
    };
  }
});

// src/ledger/aggregate.ts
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
function breakdown(rows, keyFn, labelFn) {
  const m = /* @__PURE__ */ new Map();
  let all = 0;
  for (const r of rows) {
    const k = keyFn(r);
    let b = m.get(k);
    if (!b) {
      b = { key: k, label: labelFn(r), share: 0, ...zero() };
      m.set(k, b);
    }
    addTo(b, r);
    all += r.input + r.output + r.cacheCreation + r.cacheRead;
  }
  const out = [...m.values()].sort((a, b) => b.total - a.total);
  for (const b of out) b.share = all ? b.total / all : 0;
  return out;
}
function streaks(activeDays, today) {
  const sorted = [...activeDays].sort();
  let longest = 0, run2 = 0, prev = null;
  for (const d2 of sorted) {
    run2 = prev && daysBetween(prev, d2) === 1 ? run2 + 1 : 1;
    longest = Math.max(longest, run2);
    prev = d2;
  }
  let current = 0;
  let d = activeDays.has(today) ? today : addDays(today, -1);
  while (activeDays.has(d)) {
    current++;
    d = addDays(d, -1);
  }
  return { current, longest };
}
function buildSummary(store, config, opts = {}) {
  const now = opts.now ?? Date.now();
  const today = localDay(now);
  const rows = store.listUsage();
  const events = store.listEvents();
  const notes = [];
  const lifetime = sumRows(rows);
  const days = /* @__PURE__ */ new Map();
  const sessions = /* @__PURE__ */ new Set();
  for (const r of rows) {
    sessions.add(r.sessionId);
    addTo(days.get(r.day) ?? (days.set(r.day, zero()), days.get(r.day)), r);
  }
  const activeSet = new Set(days.keys());
  const sortedDays = [...activeSet].sort();
  const firstDay = sortedDays[0] ?? null;
  const lastDay = sortedDays[sortedDays.length - 1] ?? null;
  const inRange = (from, to) => {
    const t = zero();
    for (const [d, v] of days) if (d >= from && d <= to) {
      t.input += v.input;
      t.output += v.output;
      t.cacheCreation += v.cacheCreation;
      t.cacheRead += v.cacheRead;
      t.total += v.total;
      t.messages += v.messages;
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
  const daily = dayRange(seriesFrom, today).map((d) => ({ day: d, ...days.get(d) ?? zero() }));
  const trackedDays = firstDay ? daysBetween(firstDay, today) + 1 : 0;
  const st = streaks(activeSet, today);
  const byModel = breakdown(rows, (r) => r.model, (r) => r.model);
  const byProject = breakdown(rows, (r) => r.projectHash, (r) => config.showProjectNames ? r.projectName : `project-${r.projectHash.slice(0, 6)}`);
  const byMode = breakdown(rows, (r) => r.mode, (r) => r.mode).map((b) => ({ ...b, avgOutputPerMessage: b.messages ? Math.round(b.output / b.messages) : 0 }));
  const inputSide = lifetime.input + lifetime.cacheCreation + lifetime.cacheRead;
  const hitRatio = inputSide ? lifetime.cacheRead / inputSide : null;
  let gross = 0, retried = 0, overhead = 0, blocked = 0;
  const eventCounts = {};
  for (const e of events) {
    eventCounts[e.kind] = (eventCounts[e.kind] ?? 0) + 1;
    overhead += e.overheadTokens;
    if (e.kind === "duplicate_read_blocked") {
      gross += e.estSaved;
      blocked++;
    }
    if (e.kind === "duplicate_read_allowed") retried += Math.abs(e.estSaved);
  }
  const budgets = [];
  const metric = config.budgetMetric;
  const periodDefs = [
    { period: "daily", from: today, len: 1, elapsed: 1 },
    { period: "weekly", from: ws, len: 7, elapsed: daysBetween(ws, today) + 1 },
    { period: "monthly", from: ms, len: daysInMonth(today), elapsed: elapsedInMonth }
  ];
  for (const p of periodDefs) {
    const limit = config.budgets[p.period];
    if (!limit) continue;
    const used = budgetTokens(inRange(p.from, today), metric);
    const projected = p.period === "daily" ? null : p.elapsed >= 2 ? Math.round(used / p.elapsed * p.len) : null;
    budgets.push({ period: p.period, limit, used, pct: used / limit, projected });
  }
  const last7 = dayRange(addDays(today, -6), today).map((d) => days.get(d)?.total ?? 0);
  const haveWeek = firstDay !== null && daysBetween(firstDay, today) >= 6;
  const avgDaily7 = haveWeek ? Math.round(last7.reduce((a, b) => a + b, 0) / 7) : null;
  const monthSoFar = inRange(ms, today).total;
  const forecast = {
    avgDaily7,
    next7Days: avgDaily7 !== null ? avgDaily7 * 7 : null,
    monthProjected: elapsedInMonth >= 3 && firstDay !== null && firstDay <= addDays(today, -2) ? Math.round(monthSoFar / elapsedInMonth * daysInMonth(today)) : null
  };
  if (!haveWeek) notes.push("Forecasts need at least 7 days of history.");
  const comps = [];
  comps.push({
    name: "Cache reuse",
    value: hitRatio ?? 0,
    weight: 0.5,
    available: hitRatio !== null,
    explanation: "cache_read \xF7 (input + cache_creation + cache_read). Higher means more context was served from prompt cache."
  });
  const readsTracked = (eventCounts["duplicate_read_blocked"] ?? 0) + (eventCounts["duplicate_read_allowed"] ?? 0);
  const blockedNotRetried = Math.max(0, blocked - (eventCounts["duplicate_read_allowed"] ?? 0));
  comps.push({
    name: "Duplicate-read avoidance",
    value: blocked ? blockedNotRetried / blocked : 0,
    weight: 0.2,
    available: readsTracked > 0,
    explanation: "Share of blocked duplicate reads that did not need to be retried."
  });
  const budgetVals = budgets.map((b) => b.pct <= 1 ? 1 : Math.max(0, 2 - b.pct));
  comps.push({
    name: "Budget adherence",
    value: budgetVals.length ? budgetVals.reduce((a, b) => a + b, 0) / budgetVals.length : 0,
    weight: 0.3,
    available: budgetVals.length > 0,
    explanation: "1.0 when every configured budget is within its limit; declines linearly to 0 at 200% of a limit."
  });
  const availW = comps.filter((c) => c.available).reduce((a, c) => a + c.weight, 0);
  for (const c of comps) c.weight = c.available && availW ? c.weight / availW : 0;
  const score = availW ? Math.round(100 * comps.reduce((a, c) => a + (c.available ? c.value * c.weight : 0), 0)) : null;
  let contextLatest = null;
  const lastMain = [...rows].reverse().find((r) => r.agentId === "main");
  if (lastMain) {
    const tokens = lastMain.input + lastMain.cacheCreation + lastMain.cacheRead;
    contextLatest = { tokens, window: config.contextWindow, pct: tokens / config.contextWindow };
  }
  let simulator = null;
  if (config.simulator.enabled && config.simulator.dailyAllowance > 0 && firstDay) {
    const sim = new HypotheticalSimulationProvider(config.simulator);
    const used = /* @__PURE__ */ new Map();
    for (const [d, t] of days) used.set(d, budgetTokens(t, metric));
    const from = daysBetween(firstDay, today) > 365 ? addDays(today, -365) : firstDay;
    const r = sim.run(from, today, used);
    simulator = { params: { ...config.simulator }, days: r.days.slice(-90), final: r.final, uncovered: r.uncovered };
  }
  if (!rows.length) notes.push("No usage recorded yet. Usage is captured automatically after each Claude Code turn (or run `tokenstock import` to backfill local history).");
  notes.push("Observed usage comes from token counts Claude Code writes to local transcripts. Savings figures are estimates (\u22484 characters per token).");
  const recentEvents = events.filter((e) => e.kind !== "guidance_injected").slice(-50).reverse();
  return {
    generatedAt: new Date(now).toISOString(),
    version: VERSION,
    backend: store.backend,
    mode: config.mode,
    hasData: rows.length > 0,
    firstDay,
    lastDay,
    today,
    sessions: sessions.size,
    lifetime,
    todayTotals: inRange(today, today),
    week: inRange(ws, today),
    month: inRange(ms, today),
    prevWeek: inRange(prevWs, addDays(prevWs, daysBetween(ws, today))),
    prevMonth: inRange(prevMs, prevMonthSameSpanEnd),
    daily,
    activity: { activeDays: activeSet.size, inactiveDays: Math.max(0, trackedDays - activeSet.size), trackedDays, currentStreak: st.current, longestStreak: st.longest, lastActiveDay: lastDay },
    byModel,
    byProject,
    byMode,
    cache: { hitRatio, reads: lifetime.cacheRead, creations: lifetime.cacheCreation },
    savings: { grossEstimated: gross, retried, overhead, netEstimated: gross - retried - overhead, blockedReads: blocked, events: events.length },
    overhead: { injectedTokensEst: overhead, hooks: store.perfStats() },
    budgets,
    budgetMetric: metric,
    forecast,
    efficiency: { score, components: comps },
    contextLatest,
    recentEvents,
    eventCounts,
    simulator,
    dataNotes: notes
  };
}
var zero;
var init_aggregate = __esm({
  "src/ledger/aggregate.ts"() {
    "use strict";
    init_time();
    init_simulation();
    init_version();
    zero = () => ({ input: 0, output: 0, cacheCreation: 0, cacheRead: 0, total: 0, messages: 0 });
  }
});

// src/analytics/report.ts
function usageToCsv(rows) {
  const head = ["timestamp", "day", "session_id", "agent_id", "project", "project_hash", "model", "mode", "input_tokens", "output_tokens", "cache_creation_tokens", "cache_read_tokens", "total_tokens"];
  const lines = [head.join(",")];
  for (const r of rows) {
    lines.push([
      new Date(r.ts).toISOString(),
      r.day,
      r.sessionId,
      r.agentId,
      r.projectName,
      r.projectHash,
      r.model,
      r.mode,
      r.input,
      r.output,
      r.cacheCreation,
      r.cacheRead,
      r.input + r.output + r.cacheCreation + r.cacheRead
    ].map(csvCell).join(","));
  }
  return lines.join("\n") + "\n";
}
function exportJson(summary, rows, events) {
  return JSON.stringify({
    exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
    tool: "TokenStock",
    version: summary.version,
    notes: [
      "usage[] = observed token counts recorded by Claude Code in local transcripts.",
      "events[].estSaved = ESTIMATED tokens (\u22484 chars/token); not observed usage and not redeemable credit.",
      "No prompts, responses or file contents are included."
    ],
    summary,
    usage: rows,
    events
  }, null, 2);
}
function markdownReport(s, period) {
  const out = [];
  out.push(`# TokenStock usage report`);
  out.push("");
  out.push(`Generated ${s.generatedAt} \xB7 TokenStock ${s.version} \xB7 mode **${s.mode}** \xB7 period **${period}**`);
  out.push("");
  out.push('> Observed figures come from token counts Claude Code records locally. "Estimated" figures are approximations (\u22484 chars/token) and are **not** spendable Claude credit. TokenStock is not affiliated with Anthropic.');
  out.push("");
  out.push("## Observed consumption");
  out.push("");
  out.push("| Period | Input | Output | Cache write | Cache read | Total | Requests |");
  out.push("|---|---:|---:|---:|---:|---:|---:|");
  out.push(totalsRow("Today", s.todayTotals));
  if (period !== "today") out.push(totalsRow("This week", s.week), totalsRow("Previous week (same span)", s.prevWeek));
  if (period === "month" || period === "all") out.push(totalsRow("This month", s.month), totalsRow("Previous month (same span)", s.prevMonth));
  if (period === "all") out.push(totalsRow("Lifetime", s.lifetime));
  out.push("");
  out.push("## Activity");
  out.push("");
  out.push(`- Tracking since: ${s.firstDay ?? "\u2014"} (${s.activity.trackedDays} days)`);
  out.push(`- Active days: ${s.activity.activeDays} \xB7 Inactive days: ${s.activity.inactiveDays}`);
  out.push(`- Current streak: ${s.activity.currentStreak} \xB7 Longest streak: ${s.activity.longestStreak}`);
  out.push(`- Sessions: ${s.sessions}`);
  out.push("");
  out.push("## Estimated savings (TokenStock interventions)");
  out.push("");
  out.push(`- Duplicate reads blocked: ${s.savings.blockedReads} \u2192 ~${fmtTokens(s.savings.grossEstimated)} tokens kept out of context (estimate)`);
  out.push(`- Blocked reads retried anyway: ~${fmtTokens(s.savings.retried)} tokens`);
  out.push(`- TokenStock overhead (injected guidance/warnings): ~${fmtTokens(s.savings.overhead)} tokens`);
  out.push(`- **Net estimated: ${fmtTokens(s.savings.netEstimated)} tokens**`);
  out.push("");
  out.push("## Cache performance");
  out.push("");
  out.push(`- Cache hit ratio: ${fmtPct(s.cache.hitRatio, 1)} (cache reads ${fmtTokens(s.cache.reads)}, cache writes ${fmtTokens(s.cache.creations)})`);
  out.push("");
  const breakdownTable = (title, rows) => {
    out.push(`## ${title}`, "", "| Name | Total | Share | Requests |", "|---|---:|---:|---:|");
    for (const b of rows.slice(0, 15)) out.push(`| ${b.label} | ${fmtTokens(b.total)} | ${fmtPct(b.share, 1)} | ${b.messages} |`);
    if (!rows.length) out.push("| \u2014 | \u2014 | \u2014 | \u2014 |");
    out.push("");
  };
  breakdownTable("By model", s.byModel);
  breakdownTable("By project", s.byProject);
  out.push("## By operating mode (observational, not causal)", "", "| Mode | Total | Requests | Avg output / request |", "|---|---:|---:|---:|");
  for (const b of s.byMode) out.push(`| ${b.label} | ${fmtTokens(b.total)} | ${b.messages} | ${fmtTokens(b.avgOutputPerMessage)} |`);
  out.push("");
  if (s.budgets.length) {
    out.push("## Budgets", "", `Metric: ${s.budgetMetric === "total" ? "all observed tokens" : "all tokens except cache reads"}`, "", "| Period | Used | Limit | % | Projected |", "|---|---:|---:|---:|---:|");
    for (const b of s.budgets) out.push(`| ${b.period} | ${fmtTokens(b.used)} | ${fmtTokens(b.limit)} | ${fmtPct(b.pct)} | ${fmtTokens(b.projected)} |`);
    out.push("");
  }
  out.push("## Forecast", "", `- 7-day average: ${fmtTokens(s.forecast.avgDaily7)} / day`, `- Next 7 days (linear): ${fmtTokens(s.forecast.next7Days)}`, `- Month projection: ${fmtTokens(s.forecast.monthProjected)}`, "");
  out.push("## Efficiency score", "", `Score: **${s.efficiency.score ?? "\u2014"}** / 100`, "", "| Component | Value | Weight | Definition |", "|---|---:|---:|---|");
  for (const c of s.efficiency.components) out.push(`| ${c.name} | ${c.available ? fmtPct(c.value) : "n/a"} | ${fmtPct(c.weight)} | ${c.explanation} |`);
  out.push("");
  out.push("## Plugin overhead", "", "| Hook | Calls | Avg ms | p95 ms |", "|---|---:|---:|---:|");
  for (const h of s.overhead.hooks) out.push(`| ${h.event} | ${h.count} | ${h.avgMs} | ${h.p95Ms} |`);
  out.push("");
  out.push("## Data notes", "", ...s.dataNotes.map((n) => `- ${n}`), "");
  return out.join("\n");
}
var csvCell, totalsRow;
var init_report = __esm({
  "src/analytics/report.ts"() {
    "use strict";
    init_format();
    csvCell = (v) => {
      let s = v === null || v === void 0 ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    totalsRow = (label, t) => `| ${label} | ${fmtTokens(t.input)} | ${fmtTokens(t.output)} | ${fmtTokens(t.cacheCreation)} | ${fmtTokens(t.cacheRead)} | **${fmtTokens(t.total)}** | ${t.messages} |`;
  }
});

// src/cli/modes.ts
function setMode(mode, via = "cli") {
  let previous = "unstock";
  updateConfig((c) => {
    previous = c.mode;
    c.mode = mode;
  });
  const ts = Date.now();
  withStore((s) => {
    s.addModeChange(ts, mode);
    s.addEvent({ ts, day: localDay(ts), sessionId: "cli", kind: "mode_change", mode, estSaved: 0, overheadTokens: 0, detail: { from: previous, via } });
  });
  return { previous, mode };
}
var init_modes = __esm({
  "src/cli/modes.ts"() {
    "use strict";
    init_config();
    init_storage();
    init_time();
  }
});

// src/server/server.ts
var server_exports = {};
__export(server_exports, {
  createDashboardServer: () => createDashboardServer
});
import http from "node:http";
import fs10 from "node:fs";
import path11 from "node:path";
import crypto3 from "node:crypto";
function createDashboardServer(opts) {
  const token = crypto3.randomBytes(24).toString("hex");
  const allowedHosts = /* @__PURE__ */ new Set([`127.0.0.1:${opts.port}`, `localhost:${opts.port}`]);
  const send = (res, status, body, type = "application/json; charset=utf-8", extra = {}) => {
    res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type, ...extra });
    res.end(body);
  };
  const json = (res, status, v) => send(res, status, JSON.stringify(v));
  const readBody = (req) => new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 16384) {
        tooLarge = true;
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (tooLarge) return reject(new ValidationError("Request body too large"));
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new ValidationError("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
  const serveStatic = (res, urlPath) => {
    let rel;
    try {
      rel = decodeURIComponent(urlPath);
    } catch {
      return send(res, 400, "Bad request", "text/plain");
    }
    if (rel.includes("\0")) return send(res, 400, "Bad request", "text/plain");
    if (rel === "/" || rel === "") rel = "/index.html";
    const file = path11.resolve(opts.staticDir, "." + rel);
    if (!isInside(opts.staticDir, file)) return send(res, 403, "Forbidden", "text/plain");
    let target = file;
    if (!fs10.existsSync(target) || !fs10.statSync(target).isFile()) target = path11.join(opts.staticDir, "index.html");
    if (!fs10.existsSync(target)) return send(res, 500, "Dashboard assets missing. Run `npm run build:dashboard`.", "text/plain");
    const ext = path11.extname(target).toLowerCase();
    let body = fs10.readFileSync(target);
    if (path11.basename(target) === "index.html") {
      body = body.toString("utf8").replace("</head>", `<meta name="tokenstock-token" content="${token}"><meta name="tokenstock-demo" content="${opts.demo ? "1" : "0"}"></head>`);
    }
    send(res, 200, body, MIME[ext] ?? "application/octet-stream", ext === ".html" ? {} : { "Cache-Control": "public, max-age=3600" });
  };
  const server = http.createServer(async (req, res) => {
    try {
      if (!allowedHosts.has(String(req.headers.host ?? ""))) return send(res, 421, "Misdirected request", "text/plain");
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${opts.port}`);
      if (url.pathname === "/api/health") return json(res, 200, { ok: true, app: "tokenstock", version: VERSION, pid: process.pid, demo: !!opts.demo });
      if (!url.pathname.startsWith("/api/")) {
        if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed", "text/plain");
        return serveStatic(res, url.pathname);
      }
      const supplied = String(req.headers["x-tokenstock-token"] ?? url.searchParams.get("token") ?? "");
      if (supplied.length !== token.length || !crypto3.timingSafeEqual(Buffer.from(supplied), Buffer.from(token))) {
        return json(res, 403, { error: "Missing or invalid dashboard token" });
      }
      if (req.method === "POST") {
        const origin = req.headers.origin;
        if (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, ""))) return json(res, 403, { error: "Cross-origin request rejected" });
        if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return json(res, 415, { error: "Content-Type must be application/json" });
      }
      if (req.method === "GET" && url.pathname === "/api/summary") {
        const days = Math.min(365, Math.max(7, toNonNegInt(url.searchParams.get("days") ?? "30", "days", 365)));
        const config = loadConfig();
        const summary = withStore((s) => buildSummary(s, config, { days }));
        return json(res, 200, { summary, config, demo: !!opts.demo });
      }
      if (req.method === "GET" && url.pathname === "/api/export") {
        const format = oneOf(url.searchParams.get("format") ?? "json", ["json", "csv"], "format");
        const config = loadConfig();
        const body = withStore((s) => format === "csv" ? usageToCsv(s.listUsage()) : exportJson(buildSummary(s, config), s.listUsage(), s.listEvents()));
        const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
        return send(
          res,
          200,
          body,
          format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
          { "Content-Disposition": `attachment; filename="tokenstock-${stamp}.${format}"` }
        );
      }
      if (req.method === "POST" && url.pathname === "/api/mode") {
        if (opts.demo) return json(res, 403, { error: "Demo dashboard is read-only" });
        const body = await readBody(req);
        const mode = oneOf(body.mode, MODES, "mode");
        setMode(mode, "dashboard");
        return json(res, 200, { ok: true, mode });
      }
      if (req.method === "POST" && url.pathname === "/api/budget") {
        if (opts.demo) return json(res, 403, { error: "Demo dashboard is read-only" });
        const body = await readBody(req);
        const period = oneOf(body.period, BUDGET_PERIODS, "period");
        const amount = body.amount === null || body.amount === "" || body.amount === 0 ? null : toNonNegInt(body.amount, "amount");
        const c = updateConfig((cfg) => {
          cfg.budgets[period] = amount;
        });
        return json(res, 200, { ok: true, budgets: c.budgets });
      }
      if (req.method === "POST" && url.pathname === "/api/config") {
        if (opts.demo) return json(res, 403, { error: "Demo dashboard is read-only" });
        const body = await readBody(req);
        const next = setConfigValue(loadConfig(), String(body.key ?? ""), body.value);
        saveConfig(next);
        return json(res, 200, { ok: true, config: next });
      }
      return json(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof ValidationError) return json(res, 400, { error: err.message });
      return json(res, 500, { error: "Internal error" });
    }
  });
  return { server, token };
}
var MIME, SECURITY_HEADERS;
var init_server = __esm({
  "src/server/server.ts"() {
    "use strict";
    init_storage();
    init_config();
    init_aggregate();
    init_report();
    init_validate();
    init_types();
    init_modes();
    init_version();
    MIME = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".ico": "image/x-icon",
      ".json": "application/json",
      ".woff2": "font/woff2"
    };
    SECURITY_HEADERS = {
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "Cache-Control": "no-store"
    };
  }
});

// src/cli/main.ts
init_paths();
init_config();
init_types();
init_version();
init_format();
init_time();
init_storage();
init_aggregate();
init_report();
import fs11 from "node:fs";
import path12 from "node:path";
import http2 from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// src/optimizer/policies.ts
var MODE_DESCRIPTIONS = {
  stock: "Conservation ON \u2014 guidance injected, duplicate unchanged reads blocked once, large-output and context warnings.",
  auto: "Adaptive \u2014 effort hints scale with task complexity, budget pressure and context size; duplicate-read guard on.",
  unstock: "Standard Claude Code behaviour \u2014 no guidance or blocking; usage tracking and budget warnings only."
};

// src/tracker/transcript.ts
init_time();
init_validate();
import fs7 from "node:fs";
import os2 from "node:os";
import path8 from "node:path";

// src/tracker/project.ts
import crypto2 from "node:crypto";
import path7 from "node:path";
function projectIdentity(cwd) {
  if (!cwd || typeof cwd !== "string") return { hash: "unknown", name: "unknown" };
  let norm = path7.resolve(cwd);
  if (process.platform === "win32") norm = norm.toLowerCase();
  norm = norm.replace(/[\\/]+$/, "");
  const hash = crypto2.createHash("sha256").update(norm).digest("hex").slice(0, 16);
  const name = (path7.basename(norm) || norm).slice(0, 80).replace(/[^\w.\- ]/g, "_");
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
    fd = fs7.openSync(file, "r");
  } catch {
    return { inserted: 0, updated: 0, bytes: 0 };
  }
  try {
    const st = fs7.fstatSync(fd);
    if (!st.isFile()) return { inserted: 0, updated: 0, bytes: 0 };
    const key = path8.resolve(file);
    const cur = store.getCursor(key);
    let offset = cur && cur.offset <= st.size ? cur.offset : 0;
    const modeAt = ctx.modeAt ?? modeLookup(store.modeHistory());
    let inserted = 0, updated = 0, bytes = 0;
    while (offset < st.size) {
      const len = Math.min(MAX_CHUNK, st.size - offset);
      const buf = Buffer.allocUnsafe(len);
      const n = fs7.readSync(fd, buf, 0, len, offset);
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
    fs7.closeSync(fd);
  }
}
function claudeProjectsDir() {
  const base = process.env.CLAUDE_CONFIG_DIR && path8.isAbsolute(process.env.CLAUDE_CONFIG_DIR) ? process.env.CLAUDE_CONFIG_DIR : path8.join(os2.homedir(), ".claude");
  return path8.join(base, "projects");
}
function importAllTranscripts(store, root = claudeProjectsDir()) {
  const res = { files: 0, inserted: 0, updated: 0 };
  const modeAt = modeLookup(store.modeHistory());
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let ents = [];
    try {
      ents = fs7.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const p = path8.join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) {
        const agent = /^agent-([\w-]+)\.jsonl$/.exec(e.name)?.[1];
        const sid = agent ? path8.basename(path8.dirname(path8.dirname(p))) : e.name.slice(0, -6);
        const r = ingestFile(store, p, { sessionId: sid, agentId: agent ?? "main", modeAt });
        res.files++;
        res.inserted += r.inserted;
        res.updated += r.updated;
      }
    }
  };
  walk(root, 0);
  return res;
}

// src/cli/main.ts
init_validate();
init_modes();

// src/cli/shim.ts
init_paths();
import fs8 from "node:fs";
import os3 from "node:os";
import path9 from "node:path";
function recordPluginRoot(root) {
  if (!root || !path9.isAbsolute(root)) return;
  const cli = path9.join(root, "dist", "cli.mjs");
  if (!fs8.existsSync(cli)) return;
  ensureHome();
  let prev = "";
  try {
    prev = JSON.parse(fs8.readFileSync(paths.pluginRoot, "utf8")).root;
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
    cur = fs8.readFileSync(file, "utf8");
  } catch {
  }
  if (cur !== SHIM_SOURCE) writeFileAtomic(file, SHIM_SOURCE);
  return file;
}
var ALIAS_MARKER = "<!-- tokenstock-alias: generated by `tokenstock aliases install`; safe to delete -->";
var ALIASES = [
  { name: "stock", cli: "stock", description: "Activate TokenStock token conservation mode" },
  { name: "unstock", cli: "unstock", description: "Disable TokenStock conservation and restore normal Claude Code behaviour" },
  { name: "balance", cli: "balance", description: "Show TokenStock usage statistics and estimated savings" },
  { name: "stock-status", cli: "status", description: "Show the current TokenStock operating mode" },
  { name: "stock-auto", cli: "auto", description: "Enable TokenStock adaptive (smart) optimization" },
  { name: "stock-history", cli: "history", description: "Show TokenStock historical consumption", args: true },
  { name: "stock-report", cli: "report", description: "Generate a detailed TokenStock usage report", args: true },
  { name: "stock-budget", cli: "budget", description: "Configure personal TokenStock token budgets", args: true },
  { name: "stock-dashboard", cli: "dashboard", description: "Launch the local TokenStock analytics dashboard" },
  { name: "stock-reset", cli: "reset", description: "Reset TokenStock statistics (asks for confirmation)", args: true },
  { name: "stock-export", cli: "export", description: "Export TokenStock usage data", args: true },
  { name: "stock-doctor", cli: "doctor", description: "Diagnose the TokenStock installation" },
  { name: "stock-help", cli: "help", description: "List all TokenStock commands" }
];
function personalSkillsDir() {
  const base = process.env.CLAUDE_CONFIG_DIR && path9.isAbsolute(process.env.CLAUDE_CONFIG_DIR) ? process.env.CLAUDE_CONFIG_DIR : path9.join(os3.homedir(), ".claude");
  return path9.join(base, "skills");
}
function aliasBody(a, shim) {
  const cmd = `node "${shim.split(path9.sep).join("/")}" ${a.cli}`;
  const helpCmd = `node "${shim.split(path9.sep).join("/")}" help`;
  const allowed = a.args ? "" : `allowed-tools: Bash(${cmd})
`;
  const head = `---
name: ${a.name}
description: ${a.description} (TokenStock alias of /tokenstock:${a.name})
disable-model-invocation: true
${allowed}${a.args ? 'argument-hint: "[options]"\n' : ""}---
${ALIAS_MARKER}

`;
  if (!a.args) {
    return `${head}!\`${cmd}\`

Show the TokenStock output above to the user exactly as printed, in a code block. Do not add commentary or run other tools.
`;
  }
  return `${head}Run this TokenStock command with the Bash tool and show its output to the user in a code block:

\`${cmd} $ARGUMENTS\`

Only pass the user's arguments if they look like TokenStock options (see \`${helpCmd}\`). Do not run other tools.${a.name === "stock-reset" ? " If the user has not explicitly confirmed, run without --confirm first, show the preview, and ask before running again with --confirm." : ""}
`;
}
function aliasesStatus() {
  const dir = personalSkillsDir();
  return ALIASES.map((a) => {
    const f = path9.join(dir, a.name, "SKILL.md");
    let text = null;
    try {
      text = fs8.readFileSync(f, "utf8");
    } catch {
    }
    if (text === null) return { name: a.name, state: fs8.existsSync(path9.join(dir, a.name)) ? "foreign" : "absent" };
    return { name: a.name, state: text.includes(ALIAS_MARKER) ? "installed" : "foreign" };
  });
}
function installAliases() {
  const shim = installShim();
  if (/["`$\r\n]/.test(shim)) throw new Error("Home directory path contains characters that are unsafe in a shell command; aliases not installed.");
  const res = { installed: [], skipped: [] };
  for (const st of aliasesStatus()) {
    const a = ALIASES.find((x) => x.name === st.name);
    if (st.state === "foreign") {
      res.skipped.push(a.name);
      continue;
    }
    writeFileAtomic(path9.join(personalSkillsDir(), a.name, "SKILL.md"), aliasBody(a, shim));
    res.installed.push(a.name);
  }
  return res;
}
function removeAliases() {
  const removed = [];
  for (const st of aliasesStatus()) {
    if (st.state !== "installed") continue;
    const dir = path9.join(personalSkillsDir(), st.name);
    fs8.rmSync(path9.join(dir, "SKILL.md"), { force: true });
    try {
      fs8.rmdirSync(dir);
    } catch {
    }
    removed.push(st.name);
  }
  return removed;
}

// src/cli/demo.ts
init_time();
init_storage();
init_config();
import os4 from "node:os";
import path10 from "node:path";
import fs9 from "node:fs";
function demoHome() {
  return path10.join(os4.tmpdir(), "tokenstock-demo");
}
function rng(seed) {
  return () => {
    seed = seed * 1664525 + 1013904223 >>> 0;
    return seed / 4294967296;
  };
}
function generateDemo(home = demoHome(), days = 75, now = Date.now()) {
  fs9.rmSync(home, { recursive: true, force: true });
  process.env.TOKENSTOCK_HOME = home;
  const cfg = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  cfg.mode = "auto";
  cfg.onboarded = true;
  cfg.budgets = { daily: 25e5, weekly: 14e6, monthly: 5e7 };
  cfg.simulator = { enabled: true, dailyAllowance: 15e5, maxBank: 8e6, expiryDays: 14 };
  saveConfig(cfg);
  const store = openStore();
  const r = rng(42);
  const projects = [["demo-api", "a1b2c3d4e5f60718"], ["demo-web", "b2c3d4e5f6071829"], ["demo-cli", "c3d4e5f60718293a"]];
  const models = ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"];
  const today0 = new Date(now);
  today0.setHours(0, 0, 0, 0);
  const startTs = today0.getTime() - (days - 1) * 864e5;
  const switchTs = now - 30 * 864e5;
  store.addModeChange(startTs - 1e3, "unstock");
  store.addModeChange(switchTs, "stock");
  store.addModeChange(now - 9 * 864e5, "auto");
  const modeAt = (ts) => ts < switchTs ? "unstock" : ts < now - 9 * 864e5 ? "stock" : "auto";
  const rows = [];
  let n = 0;
  for (let d = 0; d < days; d++) {
    const dayTs = startTs + d * 864e5;
    const dow = new Date(dayTs).getDay();
    const isToday = d === days - 1;
    if (!isToday && r() < (dow === 0 || dow === 6 ? 0.55 : 0.12)) continue;
    const sessions = 1 + Math.floor(r() * 3);
    for (let s = 0; s < sessions; s++) {
      const p = projects[Math.floor(r() * projects.length)];
      const sid = `demo-session-${d}-${s}`;
      const turns = 8 + Math.floor(r() * 30);
      let ctx = 12e3;
      for (let t = 0; t < turns; t++) {
        const ts = Math.min(now - (turns - t) * 1e3, dayTs + (8 + s * 3) * 36e5 + t * 9e4);
        const mode = modeAt(ts);
        const model = models[r() < 0.6 ? 0 : r() < 0.7 ? 1 : 2];
        const growth = 1500 + r() * (mode === "unstock" ? 6e3 : 4200);
        ctx = Math.min(18e4, ctx + growth);
        const created = Math.round(growth);
        rows.push({
          messageId: `msg_demo_${n++}`,
          sessionId: sid,
          agentId: r() < 0.12 ? "agent-demo" : "main",
          projectHash: p[1],
          projectName: p[0],
          model,
          ts,
          day: localDay(ts),
          input: 3 + Math.floor(r() * 40),
          output: Math.round((mode === "unstock" ? 900 : 620) + r() * 1400),
          cacheCreation: created,
          cacheRead: Math.round(ctx - created),
          mode
        });
        if (mode !== "unstock" && r() < 0.05) {
          const tokens = Math.round(800 + r() * 5e3);
          store.addEvent({ ts, day: localDay(ts), sessionId: sid, kind: "duplicate_read_blocked", mode, estSaved: tokens, overheadTokens: 70, detail: { tokens, ext: ".ts" } });
          if (r() < 0.15) store.addEvent({ ts: ts + 5e3, day: localDay(ts), sessionId: sid, kind: "duplicate_read_allowed", mode, estSaved: -tokens, overheadTokens: 0, detail: { tokens } });
        }
        if (mode !== "unstock" && r() < 0.02) store.addEvent({ ts, day: localDay(ts), sessionId: sid, kind: "large_output", mode, estSaved: 0, overheadTokens: 45, detail: { tokens: 9e3 } });
      }
      store.addEvent({ ts: dayTs + (9 + s * 3) * 36e5, day: localDay(dayTs), sessionId: sid, kind: "session_start", mode: modeAt(dayTs), estSaved: 0, overheadTokens: modeAt(dayTs) === "unstock" ? 0 : 190, detail: { source: "startup" } });
    }
  }
  store.upsertUsage(rows);
  for (let i = 0; i < 400; i++) store.addPerf({ ts: now - i * 6e4, event: ["PreToolUse", "PostToolUse", "Stop", "UserPromptSubmit"][i % 4], ms: 40 + r() * 60 });
  store.close();
  return home;
}

// src/cli/main.ts
init_sqlite();
var DIST_DIR = path12.dirname(fileURLToPath(import.meta.url));
var PLUGIN_ROOT = path12.resolve(DIST_DIR, "..");
function parseArgs(argv) {
  const [cmd = "help", ...rest] = argv;
  const pos = [];
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const name = (eq > 0 ? a.slice(2, eq) : a.slice(2)).toLowerCase();
      if (!/^[a-z][a-z-]*$/.test(name)) throw new ValidationError(`Invalid option ${a}`);
      if (eq > 0) flags[name] = a.slice(eq + 1);
      else if (rest[i + 1] !== void 0 && !rest[i + 1].startsWith("--")) flags[name] = rest[++i];
      else flags[name] = true;
    } else pos.push(a);
  }
  return { cmd: cmd.toLowerCase(), pos, flags };
}
function allowFlags(p, allowed) {
  for (const f of Object.keys(p.flags)) if (!allowed.includes(f)) throw new ValidationError(`Unknown option --${f} for "${p.cmd}". Allowed: ${allowed.map((x) => "--" + x).join(" ") || "(none)"}`);
}
var flagStr = (p, k) => typeof p.flags[k] === "string" ? p.flags[k] : void 0;
var DISCLAIMER = "Observed = token counts Claude Code recorded locally. Estimated = approximation (\u22484 chars/token), not spendable credit.";
function cmdMode(mode) {
  const { previous } = setMode(mode);
  const label = mode === "stock" ? "Stock mode ON" : mode === "auto" ? "Smart (auto) mode ON" : "Unstock \u2014 standard behaviour restored";
  return [
    `TokenStock: ${label}${previous === mode ? " (unchanged)" : ` (was ${previous})`}.`,
    MODE_DESCRIPTIONS[mode],
    mode === "unstock" ? "Statistics are preserved. Tracking continues; nothing is blocked or injected." : "Session guidance applies from the next session or after /compact; read-guard and warnings apply immediately."
  ].join("\n");
}
function cmdStatus() {
  const c = loadConfig();
  return withStore((s) => {
    const sum = buildSummary(s, c, { days: 7 });
    const lastHooks = ["Stop", "UserPromptSubmit", "PreToolUse"].map((e) => {
      const v = s.getMeta(`lastHook:${e}`);
      return `${e}: ${v ? new Date(Number(v)).toLocaleString() : "never"}`;
    });
    return [
      `TokenStock ${VERSION} \u2014 mode: ${c.mode.toUpperCase()}`,
      MODE_DESCRIPTIONS[c.mode],
      "",
      `Read-guard: ${c.readGuard ? "on" : "off"} \xB7 Verbosity: ${c.verbosity} \xB7 Context warning at ${c.contextWarnPct}% of ${fmtTokens(c.contextWindow)}`,
      `Budgets: ${BUDGET_PERIODS.map((p) => `${p} ${c.budgets[p] ? fmtTokens(c.budgets[p]) : "off"}`).join(" \xB7 ")}`,
      `Today: ${fmtTokens(sum.todayTotals.total)} observed tokens in ${sum.todayTotals.messages} requests`,
      `Storage: ${s.backend} (schema v${s.schemaVersion}) at ${homeDir()}`,
      `Last hook activity \u2014 ${lastHooks.join(" \xB7 ")}`
    ].join("\n");
  });
}
function cmdBalance() {
  const c = loadConfig();
  return withStore((s) => {
    const m = buildSummary(s, c, { days: 7 });
    if (!m.hasData) {
      return ["TokenStock balance \u2014 no usage recorded yet.", "", "Usage is captured automatically after each Claude Code turn.", "To backfill history from local transcripts: tokenstock import", "", DISCLAIMER].join("\n");
    }
    const t = (label, x) => [label, fmtTokens(x.input), fmtTokens(x.output), fmtTokens(x.cacheCreation), fmtTokens(x.cacheRead), fmtTokens(x.total), String(x.messages)];
    const lines = [
      `TokenStock balance \xB7 mode ${m.mode.toUpperCase()} \xB7 tracking since ${m.firstDay}`,
      "",
      "OBSERVED USAGE",
      table(["Period", "Input", "Output", "Cache write", "Cache read", "Total", "Requests"], [t("Today", m.todayTotals), t("This week", m.week), t("This month", m.month), t("Lifetime", m.lifetime)]),
      "",
      `Cache hit ratio: ${fmtPct(m.cache.hitRatio, 1)} \xB7 Active days: ${m.activity.activeDays} \xB7 Inactive days: ${m.activity.inactiveDays} \xB7 Streak: ${m.activity.currentStreak}`,
      "",
      "ESTIMATED SAVINGS (not spendable credit)",
      `  Duplicate reads blocked: ${m.savings.blockedReads} (~${fmtTokens(m.savings.grossEstimated)} tokens)  \u2212retried ~${fmtTokens(m.savings.retried)}  \u2212overhead ~${fmtTokens(m.savings.overhead)}`,
      `  Net estimated: ${fmtTokens(m.savings.netEstimated)} tokens`
    ];
    if (m.budgets.length) {
      lines.push("", `BUDGETS (${m.budgetMetric === "total" ? "all tokens" : "excluding cache reads"})`);
      for (const b of m.budgets) lines.push(`  ${b.period.padEnd(8)} ${bar(b.pct)} ${fmtPct(b.pct).padStart(5)}  ${fmtTokens(b.used)} / ${fmtTokens(b.limit)}`);
    }
    lines.push("", `Efficiency score: ${m.efficiency.score ?? "\u2014"}/100 (methodology: tokenstock report)`, DISCLAIMER);
    return lines.join("\n");
  });
}
function cmdHistory(p) {
  allowFlags(p, ["days", "by"]);
  const days = Math.min(365, Math.max(1, toNonNegInt(flagStr(p, "days") ?? "14", "days", 365)));
  const by = oneOf(flagStr(p, "by") ?? "day", ["day", "week", "month"], "by");
  const c = loadConfig();
  return withStore((s) => {
    const m = buildSummary(s, c, { days });
    if (!m.hasData) return "No usage recorded yet.";
    const groups = /* @__PURE__ */ new Map();
    for (const d of m.daily) {
      const k = by === "day" ? d.day : by === "week" ? weekStart(d.day) : monthStart(d.day).slice(0, 7);
      const g = groups.get(k) ?? zero();
      g.input += d.input;
      g.output += d.output;
      g.cacheCreation += d.cacheCreation;
      g.cacheRead += d.cacheRead;
      g.total += d.total;
      g.messages += d.messages;
      groups.set(k, g);
    }
    const max = Math.max(1, ...[...groups.values()].map((g) => g.total));
    const rows = [...groups.entries()].map(([k, g]) => [by === "week" ? `wk ${k}` : k, fmtTokens(g.input), fmtTokens(g.output), fmtTokens(g.cacheCreation + g.cacheRead), fmtTokens(g.total), String(g.messages), g.total ? bar(g.total / max, 16) : "(inactive)"]);
    return [
      `TokenStock history \u2014 last ${days} day(s) by ${by} (observed)`,
      "",
      table([by, "Input", "Output", "Cache", "Total", "Requests", ""], rows),
      "",
      `Active days in range: ${m.daily.filter((d) => d.messages > 0).length} of ${m.daily.length}`
    ].join("\n");
  });
}
function cmdReport(p) {
  allowFlags(p, ["period", "format", "out", "stdout"]);
  const period = oneOf(flagStr(p, "period") ?? "month", ["today", "week", "month", "all"], "period");
  const format = oneOf(flagStr(p, "format") ?? "md", ["md", "json"], "format");
  const c = loadConfig();
  const text = withStore((s) => {
    const m = buildSummary(s, c, { days: period === "all" ? 365 : 31 });
    return format === "md" ? markdownReport(m, period) : JSON.stringify(m, null, 2);
  });
  if (p.flags.stdout) return text;
  ensureHome();
  const file = resolveOutputPath(paths.exports, flagStr(p, "out"), `report-${period}-${localDay(Date.now())}.${format}`);
  writeFileAtomic(file, text);
  const head = text.split("\n").slice(0, 12).join("\n");
  return `${head}
\u2026

Full report written to: ${file}`;
}
function cmdBudget(p) {
  allowFlags(p, []);
  const [sub = "show", a, b] = p.pos;
  if (sub === "set") {
    const period = oneOf(a, BUDGET_PERIODS, "period");
    const amount = toNonNegInt(b, "amount");
    if (amount === 0) throw new ValidationError('amount must be greater than 0 (use "budget clear <period>" to remove)');
    updateConfig((c2) => {
      c2.budgets[period] = amount;
    });
  } else if (sub === "clear") {
    const which = a === "all" ? [...BUDGET_PERIODS] : [oneOf(a, BUDGET_PERIODS, "period")];
    updateConfig((c2) => {
      for (const w of which) c2.budgets[w] = null;
    });
  } else if (sub === "metric") {
    const metric = oneOf(a, ["total", "excludeCacheRead"], "metric");
    updateConfig((c2) => {
      c2.budgetMetric = metric;
    });
  } else if (sub !== "show") {
    throw new ValidationError("Usage: budget [show] | set <daily|weekly|monthly> <tokens> | clear <period|all> | metric <total|excludeCacheRead>");
  }
  const c = loadConfig();
  return withStore((s) => {
    const m = buildSummary(s, c, { days: 7 });
    const lines = [
      `TokenStock budgets \u2014 personal limits for awareness only (they cannot change Anthropic's real limits).`,
      `Metric: ${c.budgetMetric === "total" ? "all observed tokens" : "all tokens except cache reads"}`,
      ""
    ];
    for (const period of BUDGET_PERIODS) {
      const st = m.budgets.find((x) => x.period === period);
      lines.push(st ? `  ${period.padEnd(8)} ${bar(st.pct)} ${fmtPct(st.pct).padStart(5)}  ${fmtTokens(st.used)} / ${fmtTokens(st.limit)}${st.projected ? `  (projected ${fmtTokens(st.projected)})` : ""}` : `  ${period.padEnd(8)} not set`);
    }
    lines.push("", "Warnings appear at 80% and 100%. Example: budget set daily 2m");
    return lines.join("\n");
  });
}
function cmdExport(p) {
  allowFlags(p, ["format", "out"]);
  const format = oneOf(flagStr(p, "format") ?? "json", ["json", "csv"], "format");
  const c = loadConfig();
  ensureHome();
  const file = resolveOutputPath(paths.exports, flagStr(p, "out"), `tokenstock-export-${localDay(Date.now())}.${format}`);
  const { body, n } = withStore((s) => {
    const rows = s.listUsage();
    return { body: format === "csv" ? usageToCsv(rows) : exportJson(buildSummary(s, c), rows, s.listEvents()), n: rows.length };
  });
  writeFileAtomic(file, body);
  return `Exported ${n} usage records (${format.toUpperCase()}) to: ${file}
Contains token counts and metadata only \u2014 no prompts, responses or file contents.`;
}
function cmdReset(p) {
  allowFlags(p, ["confirm", "keep-config"]);
  return withStore((s) => {
    const n = s.listUsage().length;
    const e = s.listEvents().length;
    if (!p.flags.confirm) {
      return [
        `TokenStock reset preview: this would delete ${n} usage records and ${e} events from the local ledger.`,
        "A backup is created automatically first. Your mode, budgets and settings are kept; usage already in current transcripts is not re-counted.",
        "To proceed, run: tokenstock reset --confirm"
      ].join("\n");
    }
    const backup = backupLedger(s, "pre-reset");
    s.resetAll();
    const now = Date.now();
    s.addEvent({ ts: now, day: localDay(now), sessionId: "cli", kind: "reset", mode: loadConfig().mode, estSaved: 0, overheadTokens: 0, detail: { usage: n, events: e } });
    return `TokenStock statistics reset (${n} usage records, ${e} events removed).
Backup saved to: ${backup}`;
  });
}
function cmdImport(p) {
  allowFlags(p, ["dir"]);
  const dir = flagStr(p, "dir") ?? claudeProjectsDir();
  if (!path12.isAbsolute(dir)) throw new ValidationError("--dir must be an absolute path");
  if (!fs11.existsSync(dir)) return `No Claude Code transcripts found at ${dir}.`;
  const r = withStore((s) => {
    const res = importAllTranscripts(s, dir);
    const now = Date.now();
    s.addEvent({ ts: now, day: localDay(now), sessionId: "cli", kind: "import", mode: loadConfig().mode, estSaved: 0, overheadTokens: 0, detail: { files: res.files, inserted: res.inserted } });
    return res;
  });
  return `Imported usage from ${r.files} transcript file(s): ${r.inserted} new requests, ${r.updated} already known (deduplicated).
Only token counts, model ids, timestamps and project folders were read.`;
}
function cmdConfig(p) {
  allowFlags(p, []);
  const [sub = "list", key, value] = p.pos;
  if (sub === "set") {
    if (value === void 0) throw new ValidationError("Usage: config set <key> <value>");
    saveConfig(setConfigValue(loadConfig(), key, value));
  } else if (sub !== "list" && sub !== "get") {
    throw new ValidationError("Usage: config [list] | set <key> <value>");
  }
  const c = loadConfig();
  return `TokenStock config (${paths.config}):
${JSON.stringify(c, null, 2)}

Settable keys: ${SETTABLE_KEYS.join(", ")}`;
}
function cmdSimulate(p) {
  allowFlags(p, ["allowance", "max", "expiry", "enable", "disable"]);
  if (p.flags.allowance || p.flags.max || p.flags.expiry || p.flags.enable || p.flags.disable) {
    updateConfig((c2) => {
      if (flagStr(p, "allowance")) c2.simulator.dailyAllowance = toNonNegInt(flagStr(p, "allowance"), "allowance");
      if (flagStr(p, "max")) c2.simulator.maxBank = toNonNegInt(flagStr(p, "max"), "max");
      if (flagStr(p, "expiry")) c2.simulator.expiryDays = toNonNegInt(flagStr(p, "expiry"), "expiry", 3650);
      if (p.flags.enable) c2.simulator.enabled = true;
      if (p.flags.disable) c2.simulator.enabled = false;
    });
  }
  const c = loadConfig();
  if (!c.simulator.dailyAllowance) {
    return "HYPOTHETICAL rollover simulator \u2014 not configured.\nExample: tokenstock simulate --allowance 2m --max 10m --expiry 30 --enable\nThe allowance is a number YOU choose; Anthropic does not publish per-day token allowances and does not offer rollover.";
  }
  return withStore((s) => {
    const m = buildSummary(s, { ...c, simulator: { ...c.simulator, enabled: true } }, { days: 30 });
    if (!m.simulator) return "HYPOTHETICAL simulator: no usage history to replay yet.";
    const last = m.simulator.days.slice(-10).map((d) => [d.day, fmtTokens(d.allowance), fmtTokens(d.used), fmtTokens(d.deposited), fmtTokens(d.withdrawn), fmtTokens(d.expired), fmtTokens(d.balance)]);
    return [
      "\u26A0 HYPOTHETICAL SIMULATION \u2014 not real tokens, not redeemable, does not affect your Claude limits.",
      `Assumed allowance ${fmtTokens(c.simulator.dailyAllowance)}/day \xB7 cap ${c.simulator.maxBank ? fmtTokens(c.simulator.maxBank) : "none"} \xB7 lots expire after ${c.simulator.expiryDays} days`,
      "",
      table(["Day", "Allowance", "Used", "Deposit", "Withdraw", "Expired", "Balance"], last),
      "",
      `Hypothetical bank balance: ${fmtTokens(m.simulator.final.balance)} \xB7 usage beyond allowance not covered by bank: ${fmtTokens(m.simulator.uncovered)}`,
      `Dashboard display: ${c.simulator.enabled ? "enabled" : "disabled (add --enable)"}`
    ].join("\n");
  });
}
function cmdBackup() {
  return withStore((s) => `Ledger backup written to: ${backupLedger(s, "manual")}`);
}
function cmdAliases(p) {
  allowFlags(p, []);
  const sub = p.pos[0] ?? "status";
  if (sub === "install") {
    const r = installAliases();
    return `Short aliases installed as personal skills: ${r.installed.map((x) => "/" + x).join(" ") || "(none)"}${r.skipped.length ? `
Skipped (a skill with that name already exists and was not created by TokenStock): ${r.skipped.join(", ")}` : ""}
Run /reload-plugins or restart Claude Code to pick them up. Remove with: tokenstock aliases remove`;
  }
  if (sub === "remove") {
    const r = removeAliases();
    return `Removed TokenStock aliases: ${r.join(", ") || "(none installed)"}`;
  }
  return aliasesStatus().map((a) => `/${a.name}: ${a.state}`).join("\n");
}
function httpGetJson(port, pathName, timeoutMs = 800) {
  return new Promise((resolve) => {
    const req = http2.get({ host: "127.0.0.1", port, path: pathName, timeout: timeoutMs, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      let data = "";
      res.on("data", (c) => data += c);
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve(null);
        }
      });
    });
    req.on("error", () => resolve(null));
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
  });
}
function openBrowser(url) {
  const [cmd, args] = process.platform === "win32" ? ["explorer.exe", [url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } catch {
  }
}
async function cmdDashboard(p) {
  allowFlags(p, ["port", "no-open", "foreground", "stop", "demo"]);
  const demo = !!p.flags.demo;
  if (demo && !p.flags.foreground && !p.flags.stop) generateDemo();
  if (demo) process.env.TOKENSTOCK_HOME = demoHome();
  const c = loadConfig();
  const port = flagStr(p, "port") ? parsePort(flagStr(p, "port")) : demo ? c.dashboardPort + 1 : c.dashboardPort;
  const url = `http://127.0.0.1:${port}/`;
  const staticDir = path12.join(DIST_DIR, "dashboard");
  if (p.flags.stop) {
    const h = await httpGetJson(port, "/api/health");
    if (!h || h.app !== "tokenstock") return `No TokenStock dashboard running on port ${port}.`;
    let rec = null;
    try {
      rec = JSON.parse(fs11.readFileSync(paths.dashboardPid, "utf8"));
    } catch {
    }
    if (!rec || Number(rec.pid) !== Number(h.pid) || Number(rec.port) !== port) return `Refusing to stop pid ${h.pid}: it does not match TokenStock's own dashboard record (${paths.dashboardPid}).`;
    try {
      process.kill(Number(h.pid));
    } catch {
      return `Could not stop dashboard (pid ${h.pid}).`;
    }
    return `Stopped TokenStock dashboard (pid ${h.pid}).`;
  }
  if (p.flags.foreground) {
    const { createDashboardServer: createDashboardServer2 } = await Promise.resolve().then(() => (init_server(), server_exports));
    const { server } = createDashboardServer2({ port, staticDir, demo });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => resolve());
    });
    ensureHome();
    writeFileAtomic(paths.dashboardPid, JSON.stringify({ pid: process.pid, port, demo, startedAt: (/* @__PURE__ */ new Date()).toISOString() }));
    const cleanup = () => {
      try {
        fs11.unlinkSync(paths.dashboardPid);
      } catch {
      }
      process.exit(0);
    };
    process.on("SIGINT", cleanup);
    process.on("SIGTERM", cleanup);
    console.log(`TokenStock dashboard${demo ? " (DEMO DATA)" : ""} listening on ${url} (localhost only). Ctrl+C to stop.`);
    return new Promise(() => {
    });
  }
  if (!fs11.existsSync(path12.join(staticDir, "index.html"))) {
    return `Dashboard assets not found in ${staticDir}. If you are developing TokenStock, run: npm run build:dashboard`;
  }
  const existing = await httpGetJson(port, "/api/health");
  if (existing?.app === "tokenstock" && !!existing.demo === demo) {
    if (!p.flags["no-open"]) openBrowser(url);
    return `TokenStock dashboard already running: ${url}`;
  }
  if (existing) return `Port ${port} is in use by another program. Choose another: tokenstock dashboard --port 4800`;
  const args = [fileURLToPath(import.meta.url), "dashboard", "--foreground", "--port", String(port)];
  if (demo) args.push("--demo");
  const child = spawn(process.execPath, args, { detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env } });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 125));
    const h = await httpGetJson(port, "/api/health", 300);
    if (h?.app === "tokenstock") {
      if (!p.flags["no-open"]) openBrowser(url);
      return `TokenStock dashboard${demo ? " (synthetic DEMO data)" : ""} running at ${url} (bound to 127.0.0.1 only, pid ${h.pid}).
Stop it with: tokenstock dashboard --stop${demo ? " --demo" : ""}`;
    }
  }
  return `Dashboard did not start within 5 s. Try in the foreground to see errors: tokenstock dashboard --foreground`;
}
function cmdDoctor() {
  const checks = [];
  const major = Number(process.versions.node.split(".")[0]);
  checks.push(["Node.js", major >= 18 ? "ok" : "fail", `v${process.versions.node}${major < 18 ? " (TokenStock needs Node 18.18+)" : ""}`]);
  const sqlite = loadSqlite();
  checks.push(["Storage backend", "ok", sqlite ? "SQLite (node:sqlite)" : "JSONL fallback (Node < 22.13 has no built-in SQLite; fully supported)"]);
  try {
    ensureHome();
    const probe = path12.join(homeDir(), `.probe-${process.pid}`);
    fs11.writeFileSync(probe, "x");
    fs11.unlinkSync(probe);
    checks.push(["Data directory", "ok", `${homeDir()} (writable)`]);
  } catch (e) {
    checks.push(["Data directory", "fail", `${homeDir()} not writable: ${e.message}`]);
  }
  try {
    const raw = fs11.existsSync(paths.config) ? JSON.parse(fs11.readFileSync(paths.config, "utf8")) : null;
    checks.push(["Config", "ok", raw ? `valid (mode ${loadConfig().mode})` : "defaults (no config file yet)"]);
  } catch {
    checks.push(["Config", "warn", "config.json is not valid JSON \u2014 defaults are used; fix or delete it"]);
  }
  try {
    withStore((s) => {
      checks.push(["Ledger", "ok", `${s.backend} schema v${s.schemaVersion}, ${s.listUsage().length} usage records`]);
      const hooks = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"];
      const seen = hooks.filter((h) => s.getMeta(`lastHook:${h}`));
      checks.push(["Hooks firing", seen.length ? "ok" : "warn", seen.length ? `seen: ${seen.join(", ")}` : "no hook activity recorded yet \u2014 start a new Claude Code session with the plugin enabled"]);
      const perf = s.perfStats(Date.now() - 7 * 864e5);
      if (perf.length) checks.push(["Hook overhead (7d)", "ok", perf.map((x) => `${x.event} avg ${x.avgMs}ms`).join(", ")]);
    });
  } catch (e) {
    checks.push(["Ledger", "fail", e.message]);
  }
  const need = ["cli.mjs", "hook.mjs"].filter((f) => !fs11.existsSync(path12.join(DIST_DIR, f)));
  checks.push(["Plugin files", need.length ? "fail" : "ok", need.length ? `missing: ${need.join(", ")}` : `${PLUGIN_ROOT}`]);
  checks.push(["Plugin manifest", fs11.existsSync(path12.join(PLUGIN_ROOT, ".claude-plugin", "plugin.json")) ? "ok" : "warn", path12.join(PLUGIN_ROOT, ".claude-plugin", "plugin.json")]);
  checks.push(["Dashboard assets", fs11.existsSync(path12.join(DIST_DIR, "dashboard", "index.html")) ? "ok" : "warn", fs11.existsSync(path12.join(DIST_DIR, "dashboard", "index.html")) ? "present" : "missing (CLI still works)"]);
  const tdir = claudeProjectsDir();
  checks.push(["Claude transcripts", fs11.existsSync(tdir) ? "ok" : "warn", fs11.existsSync(tdir) ? tdir : `${tdir} not found \u2014 usage cannot be observed until Claude Code writes transcripts`]);
  let rootRec = "";
  try {
    rootRec = JSON.parse(fs11.readFileSync(paths.pluginRoot, "utf8")).root;
  } catch {
  }
  checks.push(["Launcher", rootRec ? "ok" : "warn", rootRec ? `${shimPath()} \u2192 ${rootRec}` : "not set up yet (created on the first Claude Code session)"]);
  const al = aliasesStatus();
  const inst = al.filter((a) => a.state === "installed").length;
  checks.push(["Short aliases", "ok", inst ? `${inst}/${al.length} installed` : "not installed (optional: tokenstock aliases install)"]);
  const icon = { ok: "\u2714", warn: "!", fail: "\u2718" };
  const failed = checks.filter((c) => c[1] === "fail").length;
  return [
    `TokenStock doctor \u2014 ${VERSION}`,
    "",
    ...checks.map(([n, st, d]) => `${icon[st]} ${n.padEnd(20)} ${d}`),
    "",
    failed ? `${failed} problem(s) found.` : "No blocking problems found."
  ].join("\n");
}
var HELP = `TokenStock ${VERSION} \u2014 token conservation & usage analytics for Claude Code
Save Today. Build More Tomorrow.   (independent project, not affiliated with Anthropic)

Slash commands (plugin):              CLI equivalent (node <plugin>/dist/cli.mjs \u2026)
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

More CLI: import (backfill local history) \xB7 simulate (HYPOTHETICAL rollover) \xB7 config [set k v] \xB7 backup \xB7 aliases [install|remove] \xB7 version
Short aliases (/stock, /balance, \u2026): run "aliases install" once.`;
async function run(argv) {
  try {
    const p = parseArgs(argv);
    const noFlags = () => allowFlags(p, []);
    switch (p.cmd) {
      case "stock":
        noFlags();
        return { code: 0, out: cmdMode("stock") };
      case "unstock":
        noFlags();
        return { code: 0, out: cmdMode("unstock") };
      case "auto":
      case "smart":
        noFlags();
        return { code: 0, out: cmdMode("auto") };
      case "mode": {
        const m = oneOf(p.pos[0], MODES, "mode");
        return { code: 0, out: cmdMode(m) };
      }
      case "status":
        noFlags();
        return { code: 0, out: cmdStatus() };
      case "balance":
        noFlags();
        return { code: 0, out: cmdBalance() };
      case "history":
        return { code: 0, out: cmdHistory(p) };
      case "report":
        return { code: 0, out: cmdReport(p) };
      case "budget":
        return { code: 0, out: cmdBudget(p) };
      case "export":
        return { code: 0, out: cmdExport(p) };
      case "reset":
        return { code: 0, out: cmdReset(p) };
      case "import":
        return { code: 0, out: cmdImport(p) };
      case "config":
        return { code: 0, out: cmdConfig(p) };
      case "simulate":
        return { code: 0, out: cmdSimulate(p) };
      case "backup":
        noFlags();
        return { code: 0, out: cmdBackup() };
      case "aliases":
        return { code: 0, out: cmdAliases(p) };
      case "dashboard":
        return { code: 0, out: await cmdDashboard(p) };
      case "doctor":
        noFlags();
        {
          const out = cmdDoctor();
          return { code: out.includes("problem(s) found") ? 1 : 0, out };
        }
      case "setup": {
        noFlags();
        recordPluginRoot(PLUGIN_ROOT);
        installShim();
        return { code: 0, out: `TokenStock launcher ready: node "${shimPath()}" <command>
${cmdDoctor()}` };
      }
      case "demo-data":
        noFlags();
        return { code: 0, out: `Synthetic demo ledger written to ${generateDemo()}` };
      case "version":
      case "--version":
      case "-v":
        return { code: 0, out: VERSION };
      case "help":
      case "--help":
      case "-h":
        return { code: 0, out: HELP };
      default:
        return { code: 2, out: `Unknown command "${p.cmd}".

${HELP}` };
    }
  } catch (err) {
    if (err instanceof ValidationError) return { code: 2, out: `Error: ${err.message}` };
    return { code: 1, out: `TokenStock error: ${err.message}` };
  }
}

// src/cli/entry.ts
run(process.argv.slice(2)).then(({ code, out }) => {
  if (out) process.stdout.write(out.endsWith("\n") ? out : out + "\n");
  process.exitCode = code;
});
