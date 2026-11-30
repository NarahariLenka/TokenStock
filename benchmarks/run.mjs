// Reproducible SYNTHETIC benchmarks. No network, no Claude API calls, no allowance used.
//   npm run build && node benchmarks/run.mjs
// Results: benchmarks/results/synthetic-latest.json (+ printed Markdown).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOK = path.join(ROOT, 'dist', 'hook.mjs');
const CLI = path.join(ROOT, 'dist', 'cli.mjs');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const stats = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  return { n: s.length, median: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), min: +s[0].toFixed(1), max: +s[s.length - 1].toFixed(1) };
};
const hook = (event, input, env) => {
  const t = performance.now();
  const r = spawnSync(process.execPath, [HOOK, event], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
  return { ms: performance.now() - t, out: r.stdout };
};
const cli = (args, env) => spawnSync(process.execPath, [CLI, ...args], { env: { ...process.env, ...env }, encoding: 'utf8' }).stdout;

const results = { generatedAt: new Date().toISOString(), node: process.version, platform: `${process.platform} ${os.release()}`, cpu: os.cpus()[0]?.model, kind: 'SYNTHETIC', benchmarks: {} };

// 1. Baseline: bare Node process start (the floor for any command hook)
const base = [];
for (let i = 0; i < 20; i++) { const t = performance.now(); spawnSync(process.execPath, ['-e', '0']); base.push(performance.now() - t); }
results.benchmarks.nodeStartupMs = stats(base);

// 2. Hook wall-clock latency per event (includes Node startup)
const env = { TOKENSTOCK_HOME: tmp('ts-bench-') };
cli(['stock'], env);
const work = tmp('ts-work-');
const file = path.join(work, 'module.ts');
fs.writeFileSync(file, 'export function f(x: number) { return x * 2; }\n'.repeat(400));
const lat = {};
for (const [event, input] of [
  ['PreToolUse', { session_id: 'b', cwd: work, tool_name: 'Read', tool_input: { file_path: file } }],
  ['PostToolUse', { session_id: 'b2', cwd: work, tool_name: 'Read', tool_input: { file_path: file } }],
  ['UserPromptSubmit', { session_id: 'b', prompt: 'fix the typo in README' }],
  ['Stop', { session_id: 'b' }],
]) {
  const arr = [];
  for (let i = 0; i < 20; i++) arr.push(hook(event, input, env).ms);
  lat[event] = stats(arr);
}
results.benchmarks.hookLatencyMs = lat;

// 3. Transcript ingestion throughput (5,000 messages, 3 lines each, like Claude Code writes)
const msgs = 5000;
const tfile = path.join(tmp('ts-tr-'), 'sess.jsonl');
const lines = [];
for (let i = 0; i < msgs; i++) {
  for (let b = 0; b < 3; b++) {
    lines.push(JSON.stringify({ type: 'assistant', sessionId: 'sess', cwd: work, timestamp: new Date().toISOString(), message: { id: `msg_${i}`, model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'x'.repeat(400) }], usage: { input_tokens: 5, output_tokens: 200, cache_creation_input_tokens: 800, cache_read_input_tokens: 20000 } } }));
  }
}
fs.writeFileSync(tfile, lines.join('\n') + '\n');
const ienv = { TOKENSTOCK_HOME: tmp('ts-ing-') };
const first = hook('Stop', { session_id: 'sess', transcript_path: tfile }, ienv).ms;
const again = hook('Stop', { session_id: 'sess', transcript_path: tfile }, ienv).ms;
const imported = JSON.parse(cli(['report', '--format', 'json', '--stdout'], ienv)).lifetime.messages;
results.benchmarks.ingestion = { messages: msgs, lines: lines.length, bytes: fs.statSync(tfile).size, recordedMessages: imported, firstIngestMs: +first.toFixed(1), incrementalNoopMs: +again.toFixed(1) };

// 4. Synthetic duplicate-read workflow: identical scripted tool sequence, Unstock vs Stock
const workflow = JSON.parse(fs.readFileSync(path.join(ROOT, 'benchmarks', 'workflow.json'), 'utf8'));
const runWorkflow = (mode) => {
  const e = { TOKENSTOCK_HOME: tmp(`ts-wf-${mode}-`) };
  cli([mode], e);
  const wdir = tmp('ts-wfw-');
  for (const [name, n] of Object.entries(workflow.files)) fs.writeFileSync(path.join(wdir, name), `// ${name}\n` + 'const value = compute(input, options);\n'.repeat(n));
  let blocked = 0, readsExecuted = 0;
  const t = performance.now();
  for (const step of workflow.steps) {
    const fp = path.join(wdir, step.file ?? 'x');
    if (step.op === 'read') {
      const input = { session_id: 'wf', cwd: wdir, tool_name: 'Read', tool_input: { file_path: fp } };
      const pre = hook('PreToolUse', input, e).out;
      if (pre && JSON.parse(pre).hookSpecificOutput?.permissionDecision === 'deny') { blocked++; continue; }
      readsExecuted++;
      hook('PostToolUse', input, e);
    } else if (step.op === 'edit') {
      fs.appendFileSync(fp, '// edited\n');
      hook('PostToolUse', { session_id: 'wf', cwd: wdir, tool_name: 'Edit', tool_input: { file_path: fp } }, e);
    } else if (step.op === 'compact') {
      hook('PreCompact', { session_id: 'wf', trigger: 'manual' }, e);
    }
  }
  const hookTimeMs = performance.now() - t;
  const s = JSON.parse(cli(['report', '--format', 'json', '--stdout'], e)).savings;
  return { mode, readsRequested: workflow.steps.filter((x) => x.op === 'read').length, readsExecuted, blocked, estTokensKeptOut: s.grossEstimated, overheadTokens: s.overhead, netEstimated: s.netEstimated, totalHookTimeMs: Math.round(hookTimeMs) };
};
results.benchmarks.duplicateReadWorkflow = { description: workflow.description, unstock: runWorkflow('unstock'), stock: runWorkflow('stock') };

fs.mkdirSync(path.join(ROOT, 'benchmarks', 'results'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'benchmarks', 'results', 'synthetic-latest.json'), JSON.stringify(results, null, 2) + '\n');

const b = results.benchmarks;
console.log(`# TokenStock synthetic benchmarks (${results.platform}, Node ${results.node})\n`);
console.log(`Bare Node startup: median ${b.nodeStartupMs.median} ms\n`);
console.log('| Hook | median ms | p95 ms |\n|---|---:|---:|');
for (const [k, v] of Object.entries(b.hookLatencyMs)) console.log(`| ${k} | ${v.median} | ${v.p95} |`);
console.log(`\nIngestion: ${b.ingestion.messages} messages / ${b.ingestion.lines} lines / ${(b.ingestion.bytes / 1e6).toFixed(1)} MB -> recorded ${b.ingestion.recordedMessages}; first ${b.ingestion.firstIngestMs} ms, incremental re-run ${b.ingestion.incrementalNoopMs} ms`);
const w = b.duplicateReadWorkflow;
console.log(`\nDuplicate-read workflow (${w.description})\n`);
console.log('| Mode | reads requested | executed | blocked | est. tokens kept out | overhead | net est. | hook time ms |\n|---|---:|---:|---:|---:|---:|---:|---:|');
for (const m of [w.unstock, w.stock]) console.log(`| ${m.mode} | ${m.readsRequested} | ${m.readsExecuted} | ${m.blocked} | ${m.estTokensKeptOut} | ${m.overheadTokens} | ${m.netEstimated} | ${m.totalHookTimeMs} |`);
