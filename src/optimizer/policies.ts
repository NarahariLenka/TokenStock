import type { Config } from '../core/config';
import type { Mode } from '../core/types';

/**
 * Advisory guidance injected into Claude's context (via SessionStart / UserPromptSubmit
 * `additionalContext`). These are instructions to the model, NOT enforcement.
 * They explicitly forbid trading correctness, security or tests for token savings.
 * Kept short on purpose: every word here is plugin overhead and is measured.
 */
export function stockGuidance(config: Config): string {
  const lines = [
    'TokenStock conservation mode is ON (enabled by the user). Save tokens without lowering quality:',
    '- Prefer Grep/Glob and targeted Read (offset/limit) over reading whole files; do not re-read unchanged files already in context.',
    '- Keep tool output small: filter long command output (quiet flags, head/tail, grep) when the full output is not needed.',
    '- Batch independent tool calls; avoid repeating searches or commands whose results you already have.',
    config.verbosity === 'concise'
      ? '- Be concise: lead with the answer, skip restating the request and long recaps; keep code complete.'
      : '- Keep responses focused; avoid unnecessary recaps.',
    '- Never skip needed tests, security checks or warnings, and never truncate information the user needs, to save tokens.',
  ];
  return lines.join('\n');
}

export function autoGuidance(): string {
  return [
    'TokenStock adaptive mode is ON (enabled by the user). Scale effort to the task: brief, direct handling for simple requests;',
    'full context and reasoning for complex ones. Prefer targeted searches over whole-file reads and avoid re-reading unchanged files.',
    'Never trade correctness, security, or required tests for token savings.',
  ].join(' ');
}

export function guidanceFor(mode: Mode, config: Config): string | null {
  if (mode === 'stock') return stockGuidance(config);
  if (mode === 'auto') return autoGuidance();
  return null;
}

export const MODE_DESCRIPTIONS: Record<Mode, string> = {
  stock: 'Conservation ON — guidance injected, duplicate unchanged reads blocked once, large-output and context warnings.',
  auto: 'Adaptive — effort hints scale with task complexity, budget pressure and context size; duplicate-read guard on.',
  unstock: 'Standard Claude Code behaviour — no guidance or blocking; usage tracking and budget warnings only.',
};
