import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
export const CLI = path.join(ROOT, 'dist', 'cli.mjs');
export const HOOK = path.join(ROOT, 'dist', 'hook.mjs');

export function tempDir(prefix = 'tokenstock-test-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** Point TokenStock at a fresh, isolated data directory. */
export function useTempHome(): string {
  const d = tempDir();
  process.env.TOKENSTOCK_HOME = d;
  return d;
}

export interface FakeMsg {
  id: string;
  ts?: string;
  model?: string;
  input?: number;
  output?: number;
  cacheCreation?: number;
  cacheRead?: number;
  sessionId?: string;
  cwd?: string;
  /** Number of transcript lines to emit for this message (Claude Code writes one per content block). */
  lines?: number;
}

/** Build transcript JSONL text in the same shape Claude Code writes. */
export function transcriptLines(msgs: FakeMsg[]): string {
  const out: string[] = [];
  out.push(JSON.stringify({ type: 'user', message: { role: 'user', content: 'SECRET PROMPT TEXT' }, sessionId: 's1' }));
  for (const m of msgs) {
    for (let i = 0; i < (m.lines ?? 1); i++) {
      out.push(JSON.stringify({
        type: 'assistant',
        sessionId: m.sessionId ?? 's1',
        cwd: m.cwd ?? '/work/demo-project',
        timestamp: m.ts ?? new Date().toISOString(),
        requestId: `req_${m.id}`,
        message: {
          id: m.id, model: m.model ?? 'claude-sonnet-5-5', role: 'assistant',
          content: [{ type: 'text', text: 'SECRET RESPONSE TEXT' }],
          usage: { input_tokens: m.input ?? 10, output_tokens: m.output ?? 100, cache_creation_input_tokens: m.cacheCreation ?? 1000, cache_read_input_tokens: m.cacheRead ?? 5000 },
        },
      }));
    }
  }
  return out.join('\n') + '\n';
}

export function runCli(args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 30000 });
  return { code: r.status ?? -1, out: r.stdout ?? '', err: r.stderr ?? '' };
}

export function runHook(event: string, input: unknown, env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [HOOK, event], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env }, timeout: 30000 });
  return { code: r.status ?? -1, out: r.stdout ?? '', err: r.stderr ?? '' };
}

export function runHookAsync(event: string, input: unknown, env: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [HOOK, event], { env: { ...process.env, ...env } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code: code ?? -1, out }));
    p.stdin.end(JSON.stringify(input));
  });
}
