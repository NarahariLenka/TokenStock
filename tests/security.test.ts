import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { toNonNegInt, safeId, safeModel, resolveOutputPath, isInside, parsePort, ValidationError, oneOf } from '../src/security/validate';
import { sanitizeConfig, setConfigValue, DEFAULT_CONFIG, loadConfig } from '../src/core/config';
import { usageToCsv } from '../src/analytics/report';
import { classifyPrompt } from '../src/optimizer/complexity';
import { useTempHome, tempDir } from './helpers';
import { paths } from '../src/core/paths';

describe('input validation', () => {
  it('parses token amounts strictly', () => {
    expect(toNonNegInt('500k', 'x')).toBe(500_000);
    expect(toNonNegInt('2m', 'x')).toBe(2_000_000);
    expect(toNonNegInt('1_000', 'x')).toBe(1000);
    for (const bad of ['-1', '1e9999', 'abc', '5; rm -rf /', '$(whoami)', -5, NaN, Infinity]) {
      expect(() => toNonNegInt(bad, 'x')).toThrow(ValidationError);
    }
  });

  it('rejects unsafe identifiers and model names', () => {
    expect(safeId('abc-123_x.y:z')).toBe('abc-123_x.y:z');
    expect(safeId('../../etc/passwd')).toBe('unknown');
    expect(safeId('a;b')).toBe('unknown');
    expect(safeModel('claude-opus-5-5')).toBe('claude-opus-5-5');
    expect(safeModel('<script>')).toBe('unknown');
  });

  it('enforces enumerations and port ranges', () => {
    expect(() => oneOf('root', ['stock', 'auto'] as const, 'mode')).toThrow(ValidationError);
    expect(() => parsePort('80')).toThrow(ValidationError);
    expect(parsePort('4777')).toBe(4777);
  });

  it('blocks path traversal for relative output paths and odd extensions', () => {
    const base = tempDir();
    expect(resolveOutputPath(base, undefined, 'r.md')).toBe(path.join(base, 'r.md'));
    expect(() => resolveOutputPath(base, '../../evil.md', 'r.md')).toThrow(ValidationError);
    expect(() => resolveOutputPath(base, 'x.sh', 'r.md')).toThrow(ValidationError);
    expect(() => resolveOutputPath(base, 'a\0b.md', 'r.md')).toThrow(ValidationError);
    expect(isInside(base, path.join(base, 'a', 'b'))).toBe(true);
    expect(isInside(base, path.join(base, '..', 'x'))).toBe(false);
  });
});

describe('config hardening', () => {
  beforeEach(() => useTempHome());

  it('drops invalid or hostile config values', () => {
    const c = sanitizeConfig({ mode: 'root', budgets: { daily: '1; rm -rf', weekly: 5000 }, contextWindow: -1, dashboardPort: 22, __proto__: { polluted: true }, simulator: { enabled: 'yes' } });
    expect(c.mode).toBe(DEFAULT_CONFIG.mode);
    expect(c.budgets.daily).toBeNull();
    expect(c.budgets.weekly).toBe(5000);
    expect(c.contextWindow).toBe(DEFAULT_CONFIG.contextWindow);
    expect(c.dashboardPort).toBe(DEFAULT_CONFIG.dashboardPort);
    expect(c.simulator.enabled).toBe(false);
    expect(({} as any).polluted).toBeUndefined();
  });

  it('recovers from a corrupt config file and keeps a copy', () => {
    fs.mkdirSync(paths.home, { recursive: true });
    fs.writeFileSync(paths.config, '{ this is not json');
    expect(loadConfig().mode).toBe('unstock');
    expect(fs.readdirSync(paths.home).some((f) => f.startsWith('config.json.corrupt-'))).toBe(true);
  });

  it('only allows known keys to be set', () => {
    expect(() => setConfigValue(DEFAULT_CONFIG, 'mode', 'stock')).toThrow(ValidationError);
    expect(() => setConfigValue(DEFAULT_CONFIG, 'constructor', '1')).toThrow(ValidationError);
    expect(setConfigValue(DEFAULT_CONFIG, 'readGuard', 'off').readGuard).toBe(false);
  });
});

describe('export safety', () => {
  it('neutralises spreadsheet formula injection in CSV', () => {
    const csv = usageToCsv([{ messageId: 'm', sessionId: 's', agentId: 'main', projectHash: 'h', projectName: '=HYPERLINK("http://x")', model: 'm', ts: 0, day: 'd', input: 1, output: 1, cacheCreation: 0, cacheRead: 0, mode: 'stock' }]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
  });
});

describe('prompt classification is local and bounded', () => {
  it('handles very large prompts quickly', () => {
    const t = Date.now();
    classifyPrompt('refactor '.repeat(200_000));
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
