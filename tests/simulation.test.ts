import { describe, it, expect } from 'vitest';
import { HypotheticalSimulationProvider } from '../src/banking/simulation';
import { OfficialRolloverProvider, NotSupportedError } from '../src/banking/provider';

describe('HypotheticalSimulationProvider', () => {
  it('deposits unused allowance, withdraws FIFO, caps and expires lots', () => {
    const sim = new HypotheticalSimulationProvider({ dailyAllowance: 100, maxBank: 150, expiryDays: 3 });
    const used = new Map([['2026-01-01', 20], ['2026-01-02', 0], ['2026-01-03', 160], ['2026-01-04', 100]]);
    const r = sim.run('2026-01-01', '2026-01-06', used);
    // day 2 capped at 150 total; days 5–6 are inactive (0 used) so the full allowance is deposited, again capped.
    expect(r.days.map((d) => d.deposited)).toEqual([80, 70, 0, 0, 100, 50]);
    expect(r.days[2]).toMatchObject({ withdrawn: 60, balance: 90 });
    // 2026-01-04: lot from 01-01 (20 left) expires (01-01 + 3 days)
    expect(r.days[3].expired).toBe(20);
    expect(r.final.hypothetical).toBe(true);
    expect(r.uncovered).toBe(0);
  });

  it('reports usage the hypothetical bank could not cover', () => {
    const sim = new HypotheticalSimulationProvider({ dailyAllowance: 10, maxBank: 0, expiryDays: 30 });
    const r = sim.run('2026-01-01', '2026-01-01', new Map([['2026-01-01', 50]]));
    expect(r.uncovered).toBe(40);
  });
});

describe('OfficialRolloverProvider', () => {
  it('is disabled and refuses every operation', () => {
    const p = new OfficialRolloverProvider();
    expect(p.isAvailable()).toBe(false);
    expect(() => p.getBalance()).toThrow(NotSupportedError);
    expect(() => p.deposit()).toThrow(NotSupportedError);
    expect(() => p.withdraw()).toThrow(NotSupportedError);
  });
});
