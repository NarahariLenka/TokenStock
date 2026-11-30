import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import type { Config } from '../core/config';
import { updateConfig } from '../core/config';
import type { Store } from '../storage/store';
import type { EventKind, LedgerEvent, Mode } from '../core/types';
import { localDay, weekStart, monthStart } from '../core/time';
import { fmtTokens, fmtPct } from '../core/format';
import { safeId } from '../security/validate';
import { ingestSession } from '../tracker/transcript';
import { projectIdentity } from '../tracker/project';
import { fingerprintFile, normalizePath, estimateReadTokens, estimateTokens } from '../cache/fingerprint';
import { guidanceFor } from '../optimizer/policies';
import { classifyPrompt, autoHint } from '../optimizer/complexity';
import { buildBudgetStatus } from '../optimizer/budget';

/** Subset of the documented hook stdin payload that TokenStock reads. */
export interface HookInput {
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  hook_event_name?: string;
  source?: string; // SessionStart
  prompt?: string; // UserPromptSubmit (analysed in memory, never stored)
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: unknown;
  agent_id?: string;
  agent_transcript_path?: string;
  trigger?: string; // PreCompact
  reason?: string; // SessionEnd
}

export interface HookOutput {
  systemMessage?: string;
  suppressOutput?: boolean;
  hookSpecificOutput?: {
    hookEventName: string;
    additionalContext?: string;
    permissionDecision?: 'allow' | 'deny' | 'ask';
    permissionDecisionReason?: string;
  };
}

export interface HookDeps {
  store: Store;
  config: Config;
  now?: number;
  pluginRoot?: string;
}

const READ_TOOLS = new Set(['Read']);
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

function ev(deps: HookDeps, sessionId: string, kind: EventKind, mode: Mode, estSaved = 0, overheadTokens = 0, detail: Record<string, unknown> = {}): LedgerEvent {
  const ts = deps.now ?? Date.now();
  const e: LedgerEvent = { ts, day: localDay(ts), sessionId, kind, mode, estSaved, overheadTokens, detail };
  deps.store.addEvent(e);
  return e;
}

function readKey(input: Record<string, unknown>, cwd?: string): { abs: string; key: string; offset?: number; limit?: number } | null {
  const fp = input.file_path;
  if (typeof fp !== 'string' || !fp || fp.length > 4096) return null;
  const abs = path.resolve(cwd && !path.isAbsolute(fp) ? path.join(cwd, fp) : fp);
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : undefined);
  const offset = num(input.offset), limit = num(input.limit);
  const pages = typeof input.pages === 'string' ? input.pages.slice(0, 32) : '';
  return { abs, key: `${normalizePath(abs)}|o=${offset ?? ''}|l=${limit ?? ''}|p=${pages}`, offset, limit };
}

function relInProject(abs: string, cwd?: string): string | null {
  if (!cwd) return null;
  const rel = path.relative(path.resolve(cwd), abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/').slice(0, 300);
}

function responseChars(resp: unknown): number {
  if (resp === null || resp === undefined) return 0;
  if (typeof resp === 'string') return resp.length;
  if (typeof resp === 'object') {
    const r = resp as Record<string, unknown>;
    let n = 0;
    for (const k of ['stdout', 'stderr', 'output', 'content']) if (typeof r[k] === 'string') n += (r[k] as string).length;
    if (n) return n;
    try { return JSON.stringify(resp).length; } catch { return 0; }
  }
  return 0;
}

export function handleHook(event: string, input: HookInput, deps: HookDeps): HookOutput | null {
  const { store, config } = deps;
  const mode = config.mode;
  const sid = safeId(input.session_id);
  const agent = safeId(input.agent_id, 'main');
  const now = deps.now ?? Date.now();
  // Cheap health marker; skipped on the hot per-tool-call path to keep hooks fast.
  if (event !== 'PreToolUse' && event !== 'PostToolUse') store.setMeta(`lastHook:${event}`, String(now));

  switch (event) {
    case 'SessionStart': {
      const out: HookOutput = {};
      // After compaction, /clear or a resume, earlier Read output may no longer be in context.
      if (input.source === 'compact' || input.source === 'clear' || input.source === 'resume') store.clearReadCache(sid);
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      if (!config.onboarded) {
        updateConfig((c) => { c.onboarded = true; });
        out.systemMessage = 'TokenStock is installed: usage tracking is on (stored locally in ~/.tokenstock). Run /tokenstock:stock to enable conservation, /tokenstock:balance for stats, /tokenstock:stock-help for all commands.';
      }
      const parts: string[] = [];
      const g = guidanceFor(mode, config);
      if (g) parts.push(g);
      if (mode !== 'unstock' && config.workingSet && input.cwd) {
        const proj = projectIdentity(input.cwd);
        const ws = store.getWorkingSet(proj.hash, 12);
        const items: string[] = [];
        for (const w of ws) {
          const abs = path.join(input.cwd, w.relPath);
          let st: fs.Stats | null = null;
          try { st = fs.statSync(abs); } catch { /* deleted */ }
          if (!st || !st.isFile()) continue;
          items.push(st.mtimeMs > w.ts ? `${w.relPath} (modified since)` : w.relPath);
        }
        if (items.length) parts.push(`TokenStock checkpoint — files recently used in this project (paths only, not loaded): ${items.join(', ')}. Read them only if the task needs them.`);
      }
      const ctx = parts.join('\n\n');
      ev(deps, sid, 'session_start', mode, 0, estimateTokens(ctx.length), { source: input.source ?? null });
      if (ctx) out.hookSpecificOutput = { hookEventName: 'SessionStart', additionalContext: ctx };
      return Object.keys(out).length ? out : null;
    }

    case 'UserPromptSubmit': {
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      const messages: string[] = [];
      const ctx: string[] = [];

      // Budget warnings (all modes — budgets are user-configured limits, not optimizations).
      const budgets = buildBudgetStatus(store, config, now);
      let pressure = false;
      const today = localDay(now);
      for (const b of budgets) {
        if (b.pct >= 0.8) pressure = true;
        const periodStart = b.period === 'daily' ? today : b.period === 'weekly' ? weekStart(today) : monthStart(today);
        for (const threshold of [1, 0.8]) {
          if (b.pct < threshold) continue;
          const key = `budgetwarn:${b.period}:${periodStart}:${threshold}`;
          if (!store.getMeta(key)) {
            store.setMeta(key, String(now));
            const msg = threshold >= 1
              ? `TokenStock: ${b.period} budget exceeded — ${fmtTokens(b.used)} of ${fmtTokens(b.limit)} (${fmtPct(b.pct)}). This is your personal budget, not an Anthropic limit.`
              : `TokenStock: ${fmtPct(b.pct)} of your ${b.period} token budget used (${fmtTokens(b.used)} / ${fmtTokens(b.limit)}).`;
            messages.push(msg);
            ev(deps, sid, 'budget_warning', mode, 0, 0, { period: b.period, pct: Math.round(b.pct * 100) });
          }
          break;
        }
      }

      if (mode !== 'unstock') {
        // Context utilization warning from the latest observed main-agent request of this session.
        const rows = store.listUsage({ sessionId: sid }).filter((r) => r.agentId === 'main');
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
              ev(deps, sid, 'context_warning', mode, 0, 0, { pct: Math.round(pct * 100) });
            }
          }
        }
        if (mode === 'auto') {
          const c = classifyPrompt(input.prompt ?? '');
          const hint = autoHint(c.level, pressure);
          if (hint) ctx.push(hint);
        } else if (pressure) {
          ctx.push('TokenStock: the user is near a personal token budget — keep exploration targeted and responses brief, without skipping necessary work.');
        }
      }

      const out: HookOutput = {};
      if (messages.length) out.systemMessage = messages.join('\n');
      if (ctx.length) {
        const text = ctx.join('\n');
        out.hookSpecificOutput = { hookEventName: 'UserPromptSubmit', additionalContext: text };
        ev(deps, sid, 'guidance_injected', mode, 0, estimateTokens(text.length), { hook: 'UserPromptSubmit' });
      }
      return Object.keys(out).length ? out : null;
    }

    case 'PreToolUse': {
      if (mode === 'unstock' || !config.readGuard) return null;
      if (!READ_TOOLS.has(input.tool_name ?? '') || !input.tool_input) return null;
      const k = readKey(input.tool_input, input.cwd);
      if (!k) return null;
      const entry = store.getReadCache(sid, agent, k.key);
      if (!entry) return null;
      const fp = fingerprintFile(k.abs);
      if (!fp || fp.fp !== entry.fp) return null; // changed or unreadable → normal read
      if (entry.deniedFp === fp.fp) {
        // Second identical attempt after a block: always allow (safety valve), and count it honestly.
        store.putReadCache({ ...entry, deniedFp: null, ts: now });
        ev(deps, sid, 'duplicate_read_allowed', mode, -entry.estTokens, 0, { tokens: entry.estTokens });
        return null;
      }
      const name = path.basename(k.abs);
      const reason = `TokenStock: ${name} is unchanged since you read it earlier in this conversation (same range), so its content is already in your context — use it instead of re-reading. If you genuinely need it again (e.g. it is no longer visible to you), repeat the identical Read and it will be allowed.`;
      store.putReadCache({ ...entry, deniedFp: fp.fp, ts: now });
      ev(deps, sid, 'duplicate_read_blocked', mode, entry.estTokens, estimateTokens(reason.length), { tokens: entry.estTokens, ext: path.extname(name).slice(0, 10) });
      return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
    }

    case 'PostToolUse': {
      if (mode === 'unstock') return null;
      const tool = input.tool_name ?? '';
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
        const f = typeof ti.file_path === 'string' ? ti.file_path : typeof ti.notebook_path === 'string' ? ti.notebook_path : null;
        if (f) {
          const abs = path.resolve(input.cwd && !path.isAbsolute(f) ? path.join(input.cwd, f) : f);
          const rel = relInProject(abs, input.cwd);
          if (rel) store.touchWorkingSet({ projectHash: projectIdentity(input.cwd).hash, relPath: rel, ts: now + 1 });
        }
        return null;
      }
      if (tool === 'Bash') {
        const cmd = typeof ti.command === 'string' ? ti.command : '';
        if (cmd) {
          const h = crypto.createHash('sha1').update(cmd.trim()).digest('hex').slice(0, 16);
          const key = `bash:${h}`;
          const seen = store.getReadCache(sid, agent, key);
          if (seen) ev(deps, sid, 'repeat_command', mode, 0, 0, { count: Number(seen.estTokens) + 1 });
          store.putReadCache({ sessionId: sid, agentId: agent, key, fp: h, deniedFp: null, estTokens: seen ? seen.estTokens + 1 : 1, ts: now });
        }
        const chars = responseChars(input.tool_response);
        if (chars >= config.largeOutputChars) {
          const text = `TokenStock: that command returned ~${fmtTokens(estimateTokens(chars))} tokens of output. For similar commands, filter output (quiet flags, | tail, grep) when the full text isn't needed — but keep anything required for correctness.`;
          ev(deps, sid, 'large_output', mode, 0, estimateTokens(text.length), { tokens: estimateTokens(chars) });
          return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } };
        }
      }
      return null;
    }

    case 'Stop': {
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      return null;
    }

    case 'SubagentStop': {
      ingestSession(store, { sessionId: input.session_id, cwd: input.cwd, agentTranscriptPath: input.agent_transcript_path, agentId: agent === 'main' ? 'subagent' : agent });
      if (agent !== 'main') store.clearReadCache(sid, agent);
      return null;
    }

    case 'PreCompact': {
      store.clearReadCache(sid, agent);
      ev(deps, sid, 'compaction', mode, 0, 0, { trigger: input.trigger === 'auto' ? 'auto' : 'manual' });
      return null;
    }

    case 'SessionEnd': {
      ingestSession(store, { transcriptPath: input.transcript_path, sessionId: input.session_id, cwd: input.cwd });
      store.clearReadCache(sid);
      store.pruneReadCache(now - 3 * 86400_000);
      ev(deps, sid, 'session_end', mode, 0, 0, { reason: typeof input.reason === 'string' ? input.reason.slice(0, 40) : null });
      return null;
    }

    default:
      return null;
  }
}
