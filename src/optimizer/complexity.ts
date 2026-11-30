export type Complexity = 'simple' | 'moderate' | 'complex';

const COMPLEX_WORDS = /\b(refactor|architect|architecture|design|migrat\w*|implement|build|rewrite|debug|investigate|optimi[sz]e|security|audit|performance|concurren\w*|race condition|end[- ]to[- ]end|integration|across|entire|whole (?:project|codebase|repo)|multiple files|all files|from scratch)\b/gi;
const SIMPLE_WORDS = /\b(what is|what's|explain|rename|typo|quick|small|simple|one[- ]line|format|list|show|where is|which file|how do i|fix the import|bump|version)\b/gi;

/**
 * Heuristic task-complexity classifier for Smart (auto) mode. Deterministic and
 * local; the prompt is analysed in memory and never stored.
 */
export function classifyPrompt(prompt: string): { level: Complexity; score: number; signals: string[] } {
  const p = (prompt || '').slice(0, 20_000);
  const signals: string[] = [];
  let score = 0;
  const words = p.split(/\s+/).filter(Boolean).length;
  if (words > 150) { score += 2; signals.push('long prompt'); } else if (words > 50) { score += 1; signals.push('medium prompt'); } else if (words < 15) { score -= 1; signals.push('short prompt'); }
  const complexHits = new Set((p.match(COMPLEX_WORDS) ?? []).map((w) => w.toLowerCase()));
  if (complexHits.size) { score += Math.min(3, complexHits.size); signals.push(`complex terms: ${[...complexHits].slice(0, 3).join(', ')}`); }
  const simpleHits = (p.match(SIMPLE_WORDS) ?? []).length;
  if (simpleHits) { score -= Math.min(2, simpleHits); signals.push('simple-task phrasing'); }
  if (/```/.test(p)) { score += 1; signals.push('code block'); }
  const fileRefs = (p.match(/[\w./\\-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|cs|rb|php|c|cpp|h|md|json|ya?ml)\b/gi) ?? []).length;
  if (fileRefs >= 3) { score += 1; signals.push(`${fileRefs} file references`); }
  const level: Complexity = score >= 3 ? 'complex' : score <= 0 ? 'simple' : 'moderate';
  return { level, score, signals };
}

export function autoHint(level: Complexity, budgetPressure: boolean): string | null {
  if (budgetPressure) {
    return level === 'complex'
      ? 'TokenStock: the user is near a personal token budget. Complete this task properly, but keep exploration targeted and responses brief.'
      : 'TokenStock: the user is near a personal token budget and this looks like a simple task — answer directly with minimal tool use.';
  }
  if (level === 'simple') return 'TokenStock: this looks like a simple task — answer directly, avoid broad exploration, keep the response brief.';
  return null; // moderate/complex: no restriction — give the task the context it needs
}
