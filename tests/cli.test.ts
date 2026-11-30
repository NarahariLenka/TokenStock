import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runCli, tempDir, transcriptLines } from './helpers';

describe('CLI commands (built dist/cli.mjs, separate processes)', () => {
  let env: Record<string, string>;
  beforeEach(() => { env = { TOKENSTOCK_HOME: tempDir() }; });

  it('help lists every advertised command', () => {
    const r = runCli(['help'], env);
    expect(r.code).toBe(0);
    for (const c of ['stock', 'unstock', 'balance', 'stock-status', 'stock-auto', 'stock-history', 'stock-report', 'stock-budget', 'stock-dashboard', 'stock-reset', 'stock-export', 'stock-doctor', 'stock-help']) {
      expect(r.out).toContain(`/tokenstock:${c}`);
    }
  });

  it('mode persists across processes (restart)', () => {
    expect(runCli(['stock'], env).out).toMatch(/Stock mode ON/);
    expect(runCli(['status'], env).out).toMatch(/mode: STOCK/);
    expect(runCli(['auto'], env).out).toMatch(/Smart \(auto\) mode ON \(was stock\)/);
    expect(runCli(['unstock'], env).out).toMatch(/Statistics are preserved/);
    expect(runCli(['status'], env).out).toMatch(/mode: UNSTOCK/);
  });

  it('balance shows an honest empty state, then real imported data', () => {
    expect(runCli(['balance'], env).out).toMatch(/no usage recorded yet/);
    const projects = tempDir();
    fs.mkdirSync(path.join(projects, 'proj'));
    fs.writeFileSync(path.join(projects, 'proj', 'abc.jsonl'), transcriptLines([{ id: 'x1', output: 1234 }, { id: 'x2', lines: 2 }]));
    const imp = runCli(['import', '--dir', projects], env);
    expect(imp.out).toMatch(/2 new requests/);
    expect(runCli(['import', '--dir', projects], env).out).toMatch(/0 new requests/);
    const bal = runCli(['balance'], env).out;
    expect(bal).toMatch(/OBSERVED USAGE/);
    expect(bal).toMatch(/1,334/); // 1234 + 100 output tokens
    expect(bal).toMatch(/not spendable credit/);
  });

  it('budget set/show/clear with validation', () => {
    expect(runCli(['budget', 'set', 'daily', '2m'], env).out).toMatch(/daily .* \/ 2\.00M/);
    expect(runCli(['budget', 'set', 'hourly', '5'], env).code).toBe(2);
    expect(runCli(['budget', 'set', 'daily', '5;rm -rf /'], env).code).toBe(2);
    expect(runCli(['budget', 'clear', 'all'], env).out).toMatch(/daily\s+not set/);
  });

  it('history, report and export write real files', () => {
    expect(runCli(['history', '--days', '3', '--by', 'week'], env).code).toBe(0);
    const rep = runCli(['report', '--period', 'all'], env);
    expect(rep.code).toBe(0);
    const file = /written to: (.+)$/m.exec(rep.out)![1].trim();
    expect(fs.readFileSync(file, 'utf8')).toMatch(/# TokenStock usage report/);
    const ex = runCli(['export', '--format', 'csv', '--out', 'x.csv'], env);
    expect(ex.code).toBe(0);
    expect(fs.existsSync(path.join(env.TOKENSTOCK_HOME, 'exports', 'x.csv'))).toBe(true);
    expect(runCli(['export', '--out', '../../escape.json'], env).code).toBe(2);
  });

  it('reset needs --confirm and backs up first', () => {
    runCli(['stock'], env);
    const preview = runCli(['reset'], env);
    expect(preview.out).toMatch(/reset preview/);
    const done = runCli(['reset', '--confirm'], env);
    expect(done.out).toMatch(/Backup saved to: (.+)/);
    const backup = /Backup saved to: (.+)/.exec(done.out)![1].trim();
    expect(fs.existsSync(backup)).toBe(true);
    expect(runCli(['status'], env).out).toMatch(/mode: STOCK/); // settings kept
  });

  it('rejects unknown commands and options', () => {
    expect(runCli(['frobnicate'], env).code).toBe(2);
    expect(runCli(['balance', '--evil'], env).code).toBe(2);
    expect(runCli(['history', '--days', 'abc'], env).code).toBe(2);
  });

  it('doctor runs all checks', () => {
    const r = runCli(['doctor'], env);
    expect(r.out).toMatch(/TokenStock doctor/);
    expect(r.out).toMatch(/Storage backend/);
    expect(r.out).toMatch(/Plugin files\s+.*/);
  });

  it('simulate is clearly labelled hypothetical', () => {
    expect(runCli(['simulate'], env).out).toMatch(/HYPOTHETICAL/);
    expect(runCli(['simulate', '--allowance', '1m', '--enable'], env).out).toMatch(/HYPOTHETICAL/);
  });
});
