// Dependency-free smoke test of the committed dist/ bundles (works on Node 18+).
// Exercises CLI commands, hooks and persistence in an isolated TOKENSTOCK_HOME.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tokenstock-smoke-'));
const env = { ...process.env, TOKENSTOCK_HOME: home };
let failed = 0;

const run = (file, args, input) => spawnSync(process.execPath, [path.join(ROOT, 'dist', file), ...args], { env, input, encoding: 'utf8' });
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : `\n     ${detail}`}`);
  if (!cond) failed++;
};

const t = path.join(home, 'sess.jsonl');
fs.writeFileSync(t, [1, 1, 2].map((i) => JSON.stringify({ type: 'assistant', sessionId: 'sess', timestamp: new Date().toISOString(), message: { id: `msg_${i}`, model: 'claude-test', usage: { input_tokens: 10, output_tokens: 1000 * i, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } })).join('\n') + '\n');

check('help', run('cli.mjs', ['help']).stdout.includes('/tokenstock:stock-help'));
check('stock persists', run('cli.mjs', ['stock']).status === 0 && run('cli.mjs', ['status']).stdout.includes('mode: STOCK'));
const stop = run('hook.mjs', ['Stop'], JSON.stringify({ session_id: 'sess', transcript_path: t }));
check('Stop hook exits 0 silently', stop.status === 0 && stop.stdout === '', stop.stderr);
const bal = run('cli.mjs', ['balance']).stdout;
check('usage recorded and de-duplicated (3,000 output)', /3,000/.test(bal), bal);
const f = path.join(home, 'file.txt');
fs.writeFileSync(f, 'x\n'.repeat(50));
const rd = JSON.stringify({ session_id: 's', cwd: home, tool_name: 'Read', tool_input: { file_path: f } });
run('hook.mjs', ['PostToolUse'], rd);
check('duplicate read blocked', run('hook.mjs', ['PreToolUse'], rd).stdout.includes('"deny"'));
check('garbage stdin fails open', run('hook.mjs', ['Stop'], '{{').status === 0);
check('budget validation', run('cli.mjs', ['budget', 'set', 'daily', 'abc']).status === 2);
check('export', run('cli.mjs', ['export', '--format', 'csv']).status === 0);
check('doctor', run('cli.mjs', ['doctor']).stdout.includes('Storage backend'));
console.log(`\nNode ${process.version} · backend: ${run('cli.mjs', ['status']).stdout.match(/Storage: (\w+)/)?.[1]}`);
fs.rmSync(home, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
