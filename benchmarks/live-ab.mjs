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

const results = [];
for (const task of tasks) {
  for (const mode of ['unstock', 'stock']) {
    for (let r = 0; r < repeats; r++) {
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-live-'));
      fs.cpSync(sample, work, { recursive: true });
      const env = { ...process.env, TOKENSTOCK_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'ts-live-home-')) };
      spawnSync(process.execPath, [path.join(ROOT, 'dist', 'cli.mjs'), mode], { env });
      const t0 = Date.now();
      const out = spawnSync('claude', ['-p', task.prompt, '--plugin-dir', ROOT, '--model', model, '--output-format', 'json', '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Grep,Glob,Edit,Write,Bash(node *)'], { cwd: work, env, encoding: 'utf8', shell: process.platform === 'win32', timeout: 600_000 });
      let j = {};
      try { j = JSON.parse(out.stdout); } catch { /* keep empty */ }
      const test = spawnSync(process.execPath, ['test.mjs'], { cwd: work, encoding: 'utf8' });
      const u = j.usage ?? {};
      results.push({ task: task.id, mode, repeat: r, seconds: (Date.now() - t0) / 1000, passed: test.status === 0,
        input: u.input_tokens ?? null, output: u.output_tokens ?? null, cacheCreation: u.cache_creation_input_tokens ?? null, cacheRead: u.cache_read_input_tokens ?? null, turns: j.num_turns ?? null });
      console.log(JSON.stringify(results[results.length - 1]));
    }
  }
}
fs.mkdirSync(path.join(ROOT, 'benchmarks', 'results'), { recursive: true });
const file = path.join(ROOT, 'benchmarks', 'results', `live-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify({ model, repeats, kind: 'LIVE (observed)', results }, null, 2));
console.log(`\nSaved ${file}`);
