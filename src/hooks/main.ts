import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { handleHook, HookInput } from './handler';
import { openStore } from '../storage/index';
import { loadConfig } from '../core/config';
import { logError } from '../core/paths';
import { recordPluginRoot } from '../cli/shim';

const KNOWN = new Set(['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop', 'SubagentStop', 'PreCompact', 'SessionEnd']);

/**
 * Hook entry point: `node dist/hook.mjs <EventName>` with the hook JSON on stdin.
 * Fails open: any internal error is logged locally and the hook exits 0 with no
 * output, so TokenStock can never block Claude Code because of its own bug.
 */
function main() {
  const event = process.argv[2] ?? '';
  if (!KNOWN.has(event)) process.exit(0);
  let input: HookInput = {};
  try {
    const raw = fs.readFileSync(0, 'utf8');
    if (raw.trim()) input = JSON.parse(raw);
    if (!input || typeof input !== 'object') input = {};
  } catch (err) {
    logError(`hook:${event}:stdin`, err);
    process.exit(0);
  }
  let out: unknown = null;
  let store: ReturnType<typeof openStore> | null = null;
  try {
    store = openStore();
    if (event === 'SessionStart' && process.env.CLAUDE_PLUGIN_ROOT) recordPluginRoot(process.env.CLAUDE_PLUGIN_ROOT);
    out = handleHook(event, input, { store, config: loadConfig() });
    try { store.addPerf({ ts: Date.now(), event, ms: Math.round(performance.now() * 10) / 10 }); } catch { /* ignore */ }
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
