import type { Config } from '../core/config';
import type { Mode } from '../core/types';

/**
 * Advisory guidance injected into Claude's context (via SessionStart / UserPromptSubmit
 * `additionalContext`). These are instructions to the model, NOT enforcement.
 * They explicitly forbid trading correctness, security or tests for token savings.
 * Kept short on purpose: every word here is plugin overhead and is measured.
 */
export function stockGuidance(config: Config): string {
  // Deliberately terse: this text is re-sent with every request, and the live A/B
  // benchmark (benchmarks/README.md) showed the longer v1.0.0 wording cost more than it saved on small tasks.
  const style = config.verbosity === 'concise' ? 'answer concisely (keep code complete)' : 'keep answers focused';
  return `TokenStock conservation mode is ON (user-enabled): use Grep/Glob and targeted Read ranges; don't re-read unchanged files; filter long command output; batch tool calls; ${style}. Never skip needed tests, security checks or warnings to save tokens.`;
}

export function autoGuidance(): string {
  return 'TokenStock adaptive mode is ON (user-enabled): be brief on simple requests, thorough on complex ones; prefer targeted searches; don\'t re-read unchanged files. Never trade correctness, security or tests for savings.';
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
