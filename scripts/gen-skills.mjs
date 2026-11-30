// Generates skills/*/SKILL.md for every TokenStock slash command (kept in sync with src/cli/shim.ts ALIASES).
import fs from 'node:fs';
import path from 'node:path';

const CLI = 'node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs"';
const skills = [
  { name: 'stock', cli: 'stock', desc: 'Activate TokenStock intelligent token conservation mode (concise guidance, duplicate-read guard, large-output and context warnings).', side: true },
  { name: 'unstock', cli: 'unstock', desc: 'Disable TokenStock conservation and restore standard Claude Code behaviour. Statistics are preserved.', side: true },
  { name: 'balance', cli: 'balance', desc: 'Show TokenStock token usage statistics (observed input/output/cache tokens, today/week/month/lifetime) and estimated savings. Use when the user asks how many tokens they have used.' },
  { name: 'stock-status', cli: 'status', desc: 'Show the current TokenStock operating mode, settings, budgets and hook health.' },
  { name: 'stock-auto', cli: 'auto', desc: 'Enable TokenStock adaptive (smart) optimization that scales effort to task complexity, budget pressure and context size.', side: true },
  { name: 'stock-dashboard', cli: 'dashboard', desc: 'Launch the local TokenStock analytics dashboard in the browser (localhost only).', side: true },
  { name: 'stock-doctor', cli: 'doctor', desc: 'Diagnose the TokenStock installation: Node version, storage, hooks, data directory, dashboard assets.' },
  { name: 'stock-help', cli: 'help', desc: 'List all TokenStock commands and options.' },
  { name: 'stock-history', cli: 'history', desc: 'Show TokenStock historical token consumption by day, week or month.', side: true, args: '[--days N] [--by day|week|month]' },
  { name: 'stock-report', cli: 'report', desc: 'Generate a detailed TokenStock usage report (Markdown or JSON) in ~/.tokenstock/exports.', args: '[--period today|week|month|all] [--format md|json]', side: true },
  { name: 'stock-budget', cli: 'budget', desc: 'View or configure personal TokenStock token budgets (daily, weekly, monthly).', args: '[show | set <daily|weekly|monthly> <tokens> | clear <period|all> | metric <total|excludeCacheRead>]', side: true },
  { name: 'stock-export', cli: 'export', desc: 'Export TokenStock usage data as JSON or CSV to ~/.tokenstock/exports.', args: '[--format json|csv]', side: true },
  { name: 'stock-reset', cli: 'reset', desc: 'Reset TokenStock statistics after explicit confirmation (a backup is made first).', args: '[--confirm]', side: true },
];

for (const s of skills) {
  const fm = ['---', `name: ${s.name}`, `description: ${s.desc}`];
  if (s.side) fm.push('disable-model-invocation: true');
  if (s.args) fm.push(`argument-hint: "${s.args}"`);
  // Pre-approve only the exact argument-less command used by the injection line. Skills that take
  // arguments get no grant: Claude Code's normal permission prompt applies to them.
  if (!s.args) fm.push(`allowed-tools: Bash(${CLI} ${s.cli})`);
  fm.push('---', '');
  let body;
  if (!s.args) {
    body = `!\`${CLI} ${s.cli}\`\n\nShow the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.\n`;
  } else if (s.name === 'stock-reset') {
    body = `The user wants to reset TokenStock statistics. Arguments: "$ARGUMENTS"\n\n1. Run with the Bash tool: \`${CLI} reset\` (no flags) and show the preview output in a code block.\n2. Unless the arguments above are exactly \`--confirm\` AND the user clearly asked to reset, ask the user to confirm before continuing. Do not assume consent.\n3. Only after explicit confirmation, run \`${CLI} reset --confirm\` and show its output.\n\nNever delete files under ~/.tokenstock by any other means.\n`;
  } else {
    body = `Run this TokenStock command with the Bash tool and show the output to the user in a code block, without extra commentary:\n\n\`${CLI} ${s.cli} <options>\`\n\nOptions requested by the user: "$ARGUMENTS"\n\nAllowed options: \`${s.args}\`. Pass through only options that match this syntax (if none were given, run without options). Never add shell operators, redirects or other commands. Do not run any other tools.\n`;
  }
  const dir = path.join('skills', s.name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), fm.join('\n') + body);
}
console.log(`generated ${skills.length} skills`);
