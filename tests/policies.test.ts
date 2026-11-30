import { describe, it, expect } from 'vitest';
import { stockGuidance, autoGuidance } from '../src/optimizer/policies';
import { DEFAULT_CONFIG } from '../src/core/config';
import { estimateTokens } from '../src/cache/fingerprint';

describe('injected guidance stays small (it is re-sent with every request)', () => {
  it('keeps Stock and Smart guidance under ~90 estimated tokens and keeps the safety clause', () => {
    for (const verbosity of ['concise', 'normal'] as const) {
      const g = stockGuidance({ ...DEFAULT_CONFIG, verbosity });
      expect(estimateTokens(g.length)).toBeLessThanOrEqual(90);
      expect(g).toMatch(/Never skip needed tests, security checks or warnings/);
    }
    expect(estimateTokens(autoGuidance().length)).toBeLessThanOrEqual(90);
    expect(autoGuidance()).toMatch(/Never trade correctness, security or tests/);
  });
});
