// OPT-IN live A/B benchmark: runs the same coding tasks with Claude Code in Unstock
// and Stock mode, recording OBSERVED usage reported by `claude -p --output-format json`.
//
// ⚠ This consumes your real Claude allowance / API credit. It refuses to run
//   without --yes-spend-allowance. Nothing in CI runs it.
//
//   node benchmarks/live-ab.mjs --yes-spend-allowance [--model haiku] [--repeats 3]
//
// Methodology: each (task, mode, repeat) runs in a fresh copy of examples/sample-project
// with an isolated TOKENSTOCK_HOME; correctness = the project's own test command passes.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
if (!args.includes('--yes-spend-allowance')) {
  console.error('Refusing to run: this benchmark makes real Claude Code calls. Re-run with --yes-spend-allowance.');
  process.exit(2);
}
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const model = opt('--model', 'haiku');
const repeats = Math.max(1, Math.min(10, Number(opt('--repeats', '2'))));
const sample = path.join(ROOT, 'examples', 'sample-project');
const tasks = JSON.parse(fs.readFileSync(path.join(ROOT, 'benchmarks', 'tasks.json'), 'utf8'));
// --use-installed: rely on the installed plugin instead of loading this checkout with --plugin-dir
// (avoids running two copies of the hooks when TokenStock is already installed).
const useInstalled = args.includes('--use-installed');

/** Spawn `claude` without a shell (args are passed verbatim); fall back to a quoted shell call for npm .cmd shims. */
function runClaude(cargs, opts) {
  const base = { ...opts, encoding: 'utf8', timeout: 600_000 };
  const r = spawnSync('claude', cargs, base);
  if (!(r.error && r.error.code === 'ENOENT' && process.platform === 'win32')) return r;
  const q = (a) => `"${String(a).replace(/"/g, '\\"')}"`;
  return spawnSync(['claude', ...cargs.map(q)].join(' '), { ...base, shell: true });
}

const results = [];
for (const task of tasks) {
  for (const mode of ['unstock', 'stock']) {
    for (let r = 0; r < repeats; r++) {
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-live-'));
      fs.cpSync(sample, work, { recursive: true });
      const env = { ...process.env, TOKENSTOCK_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'ts-live-home-')) };
      spawnSync(process.execPath, [path.join(ROOT, 'dist', 'cli.mjs'), mode], { env });
      const t0 = Date.now();
      const claudeArgs = ['-p', task.prompt, ...(useInstalled ? [] : ['--plugin-dir', ROOT]), '--model', model, '--output-format', 'json', '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Grep,Glob,Edit,Write,Bash(node *)'];
      const out = runClaude(claudeArgs, { cwd: work, env });
      let j = {};
      try { j = JSON.parse(out.stdout); } catch { /* keep empty */ }
      // Per-task correctness check (each task is judged on its own goal).
      const checkScript = {
        tests: ['test.mjs'],
        median: ['--input-type=module', '-e', "import { median } from './src/stats.js'; if (median([3,1,2]) !== 2 || median([4,1,3,2]) !== 2.5) process.exit(1);"],
      }[task.check];
      const test = checkScript
        ? spawnSync(process.execPath, checkScript, { cwd: work, encoding: 'utf8' })
        : { status: out.status === 0 && typeof j.result === 'string' && j.result.trim().length > 20 ? 0 : 1 };
      const u = j.usage ?? {};
      // Cross-check with what TokenStock itself recorded for this isolated run (observed, via hooks).
      let ledger = null;
      try { ledger = JSON.parse(spawnSync(process.execPath, [path.join(ROOT, 'dist', 'cli.mjs'), 'report', '--format', 'json', '--stdout'], { env, encoding: 'utf8' }).stdout); } catch { /* none */ }
      results.push({ task: task.id, mode, repeat: r, seconds: (Date.now() - t0) / 1000, passed: test.status === 0, exitCode: out.status,
        input: u.input_tokens ?? null, output: u.output_tokens ?? null, cacheCreation: u.cache_creation_input_tokens ?? null, cacheRead: u.cache_read_input_tokens ?? null, turns: j.num_turns ?? null,
        costUsd: j.total_cost_usd ?? null,
        ledgerTotal: ledger?.lifetime?.total ?? null, ledgerRequests: ledger?.lifetime?.messages ?? null, blockedReads: ledger?.savings?.blockedReads ?? null });
      console.log(JSON.stringify(results[results.length - 1]));
    }
  }
}
fs.mkdirSync(path.join(ROOT, 'benchmarks', 'results'), { recursive: true });
const file = path.join(ROOT, 'benchmarks', 'results', `live-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify({ model, repeats, kind: 'LIVE (observed)', results }, null, 2));
console.log(`\nSaved ${file}`);
