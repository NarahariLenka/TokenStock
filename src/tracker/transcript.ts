import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Mode, UsageRecord } from '../core/types';
import { localDay } from '../core/time';
import { safeCount, safeId, safeModel } from '../security/validate';
import { projectIdentity } from './project';
import type { Store } from '../storage/store';

export interface ParseContext {
  /** Timestamp used when a line has none (e.g. the transcript file's mtime). */
  fallbackTs?: number;
  sessionId?: string;
  agentId?: string;
  cwd?: string;
  modeAt: (ts: number) => Mode;
}

/**
 * Extract usage from Claude Code transcript JSONL text.
 *
 * Only `type: "assistant"` entries with a `message.usage` object are used. Claude
 * Code writes one line per content block, all sharing the same `message.id` and
 * usage — callers must merge by messageId (the stores do, with MAX).
 * Only numeric usage fields and identifiers are read; message content is ignored.
 */
export function parseUsageLines(text: string, ctx: ParseContext): UsageRecord[] {
  const byId = new Map<string, UsageRecord>();
  for (const line of text.split('\n')) {
    if (!line || line.indexOf('"usage"') < 0) continue; // fast path: skip non-usage lines without JSON.parse
    let o: any;
    try { o = JSON.parse(line); } catch { continue; }
    if (o?.type !== 'assistant' || !o.message || typeof o.message !== 'object') continue;
    const m = o.message;
    const u = m.usage;
    if (!u || typeof u !== 'object') continue;
    if (m.model === '<synthetic>') continue; // locally generated placeholder, not an API call
    const model = safeModel(m.model);
    const id = safeId(m.id, '');
    if (!id) continue;
    const parsed = Date.parse(o.timestamp);
    const ts = Number.isFinite(parsed) ? parsed : ctx.fallbackTs;
    if (ts === undefined) continue; // no reliable time: skip rather than misdate
    const cwd = typeof o.cwd === 'string' ? o.cwd : ctx.cwd;
    const proj = projectIdentity(cwd);
    const rec: UsageRecord = {
      messageId: id,
      sessionId: safeId(o.sessionId ?? o.session_id ?? ctx.sessionId),
      agentId: safeId(o.agentId ?? ctx.agentId ?? (o.isSidechain ? 'sidechain' : 'main'), 'main'),
      projectHash: proj.hash,
      projectName: proj.name,
      model,
      ts,
      day: localDay(ts),
      input: safeCount(u.input_tokens),
      output: safeCount(u.output_tokens),
      cacheCreation: safeCount(u.cache_creation_input_tokens),
      cacheRead: safeCount(u.cache_read_input_tokens),
      mode: ctx.modeAt(ts),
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

export function modeLookup(history: { ts: number; mode: Mode }[], fallback: Mode = 'unstock'): (ts: number) => Mode {
  return (ts: number) => {
    let mode = fallback;
    for (const h of history) {
      if (h.ts <= ts) mode = h.mode; else break;
    }
    return mode;
  };
}

const MAX_CHUNK = 64 * 1024 * 1024;

/**
 * Incrementally ingest one transcript file from the last committed byte offset.
 * Only complete lines are consumed, so a line being written concurrently is
 * picked up next time. Safe to call repeatedly and concurrently: records are
 * upserted idempotently by messageId.
 */
export function ingestFile(store: Store, file: string, ctx: Omit<ParseContext, 'modeAt'> & { modeAt?: ParseContext['modeAt'] }): { inserted: number; updated: number; bytes: number } {
  if (typeof file !== 'string' || !file.toLowerCase().endsWith('.jsonl')) return { inserted: 0, updated: 0, bytes: 0 };
  let fd: number;
  try { fd = fs.openSync(file, 'r'); } catch { return { inserted: 0, updated: 0, bytes: 0 }; }
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return { inserted: 0, updated: 0, bytes: 0 };
    const key = path.resolve(file);
    const cur = store.getCursor(key);
    let offset = cur && cur.offset <= st.size ? cur.offset : 0; // file shrank/rotated → rescan (dedupe makes this safe)
    const modeAt = ctx.modeAt ?? modeLookup(store.modeHistory());
    let inserted = 0, updated = 0, bytes = 0;
    while (offset < st.size) {
      const len = Math.min(MAX_CHUNK, st.size - offset);
      const buf = Buffer.allocUnsafe(len);
      const n = fs.readSync(fd, buf, 0, len, offset);
      if (n <= 0) break;
      const lastNl = buf.lastIndexOf(0x0a, n - 1);
      if (lastNl < 0) {
        if (n >= MAX_CHUNK) { offset += n; bytes += n; continue; } // pathological >64MB line: skip it instead of stalling
        break; // no complete line yet
      }
      const text = buf.subarray(0, lastNl + 1).toString('utf8');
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
    fs.closeSync(fd);
  }
}

/** Ingest a session's main transcript plus any subagent transcripts stored next to it. */
export function ingestSession(store: Store, opts: { transcriptPath?: string; sessionId?: string; cwd?: string; agentTranscriptPath?: string; agentId?: string }) {
  const total = { inserted: 0, updated: 0, bytes: 0, files: 0 };
  const add = (r: { inserted: number; updated: number; bytes: number }) => {
    total.inserted += r.inserted; total.updated += r.updated; total.bytes += r.bytes; total.files++;
  };
  const modeAt = modeLookup(store.modeHistory());
  if (opts.transcriptPath) {
    add(ingestFile(store, opts.transcriptPath, { sessionId: opts.sessionId, cwd: opts.cwd, agentId: 'main', modeAt }));
    const sid = safeId(opts.sessionId, '');
    if (sid) {
      const subDir = path.join(path.dirname(opts.transcriptPath), sid, 'subagents');
      let entries: string[] = [];
      try { entries = fs.readdirSync(subDir); } catch { /* none */ }
      for (const f of entries) {
        if (!/^agent-[\w-]+\.jsonl$/i.test(f)) continue;
        add(ingestFile(store, path.join(subDir, f), { sessionId: opts.sessionId, cwd: opts.cwd, agentId: f.slice(6, -6), modeAt }));
      }
    }
  }
  if (opts.agentTranscriptPath) {
    add(ingestFile(store, opts.agentTranscriptPath, { sessionId: opts.sessionId, cwd: opts.cwd, agentId: opts.agentId ?? 'subagent', modeAt }));
  }
  return total;
}

/** Locate Claude Code's projects directory (honours CLAUDE_CONFIG_DIR). */
export function claudeProjectsDir(): string {
  const base = process.env.CLAUDE_CONFIG_DIR && path.isAbsolute(process.env.CLAUDE_CONFIG_DIR)
    ? process.env.CLAUDE_CONFIG_DIR
    : path.join(os.homedir(), '.claude');
  return path.join(base, 'projects');
}

/**
 * Opt-in backfill of historical usage from all local transcripts. Reads only
 * usage numbers, model ids, timestamps and working directories.
 */
export function importAllTranscripts(store: Store, root = claudeProjectsDir()): { files: number; inserted: number; updated: number } {
  const res = { files: 0, inserted: 0, updated: 0 };
  const modeAt = modeLookup(store.modeHistory());
  const walk = (dir: string, depth: number) => {
    if (depth > 4) return;
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith('.jsonl')) {
        const agent = /^agent-([\w-]+)\.jsonl$/.exec(e.name)?.[1];
        const sid = agent ? path.basename(path.dirname(path.dirname(p))) : e.name.slice(0, -6);
        const r = ingestFile(store, p, { sessionId: sid, agentId: agent ?? 'main', modeAt });
        res.files++; res.inserted += r.inserted; res.updated += r.updated;
      }
    }
  };
  walk(root, 0);
  return res;
}
