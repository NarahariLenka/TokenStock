import type { BalanceProvider, BankBalance, DepositCapable, WithdrawalCapable, DepositRequest, WithdrawalRequest } from './provider';
import { addDays, daysBetween, dayRange } from '../core/time';

export interface SimulationParams {
  /** Hypothetical allowance per day, chosen by the user. Not a real Anthropic quota. */
  dailyAllowance: number;
  maxBank: number;
  expiryDays: number;
}

export interface SimulationDay {
  day: string;
  allowance: number;
  used: number;
  deposited: number;
  withdrawn: number;
  expired: number;
  balance: number;
}

/**
 * HYPOTHETICAL rollover simulator. Replays observed daily usage against a
 * user-chosen allowance to illustrate what an official banking feature could
 * look like. Output is always flagged `hypothetical: true` and must never be
 * presented as spendable Claude usage.
 *
 * Rules (documented in docs/METHODOLOGY.md):
 *  - Each day, unused allowance (allowance − used, if positive) is deposited as a lot.
 *  - Usage above the allowance withdraws from the oldest lots first (FIFO).
 *  - Lots expire `expiryDays` after deposit. Balance is capped at `maxBank` (0 = no cap).
 */
export class HypotheticalSimulationProvider implements BalanceProvider, DepositCapable, WithdrawalCapable {
  readonly id = 'hypothetical-simulation';
  readonly kind = 'simulation' as const;
  readonly label = 'Hypothetical simulation (not real tokens)';
  private lots: { depositedOn: string; amount: number; expiresOn: string }[] = [];
  private expiredTotal = 0;
  private asOf = '';

  constructor(private params: SimulationParams) {}

  isAvailable() { return this.params.dailyAllowance > 0; }

  private expire(day: string): number {
    let expired = 0;
    this.lots = this.lots.filter((l) => {
      if (daysBetween(l.expiresOn, day) >= 0) { expired += l.amount; return false; }
      return true;
    });
    this.expiredTotal += expired;
    return expired;
  }

  private balanceNow() { return this.lots.reduce((a, l) => a + l.amount, 0); }

  deposit(req: DepositRequest): BankBalance {
    this.asOf = req.day;
    let amount = Math.max(0, Math.floor(req.amount));
    if (this.params.maxBank > 0) amount = Math.min(amount, Math.max(0, this.params.maxBank - this.balanceNow()));
    if (amount > 0) this.lots.push({ depositedOn: req.day, amount, expiresOn: addDays(req.day, this.params.expiryDays) });
    return this.getBalance();
  }

  withdraw(req: WithdrawalRequest): BankBalance {
    this.asOf = req.day;
    let need = Math.max(0, Math.floor(req.amount));
    for (const l of this.lots) {
      if (need <= 0) break;
      const take = Math.min(l.amount, need);
      l.amount -= take;
      need -= take;
    }
    this.lots = this.lots.filter((l) => l.amount > 0);
    return this.getBalance();
  }

  getBalance(): BankBalance {
    return { hypothetical: true, balance: this.balanceNow(), unit: 'tokens', asOf: this.asOf, expired: this.expiredTotal, lots: this.lots.map((l) => ({ ...l })) };
  }

  /** Replay a range of days. `usedByDay` holds observed usage (missing day = 0 = inactive). */
  run(from: string, to: string, usedByDay: Map<string, number>): { days: SimulationDay[]; final: BankBalance; uncovered: number } {
    const days: SimulationDay[] = [];
    let uncovered = 0;
    for (const day of dayRange(from, to)) {
      const expired = this.expire(day);
      const used = usedByDay.get(day) ?? 0;
      const allowance = this.params.dailyAllowance;
      let deposited = 0, withdrawn = 0;
      if (used <= allowance) {
        const before = this.balanceNow();
        this.deposit({ amount: allowance - used, day });
        deposited = this.balanceNow() - before;
      } else {
        const before = this.balanceNow();
        this.withdraw({ amount: used - allowance, day });
        withdrawn = before - this.balanceNow();
        uncovered += used - allowance - withdrawn;
      }
      days.push({ day, allowance, used, deposited, withdrawn, expired, balance: this.balanceNow() });
    }
    this.asOf = to;
    return { days, final: this.getBalance(), uncovered };
  }
}
