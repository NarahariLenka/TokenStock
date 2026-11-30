/**
 * Token banking provider abstraction — prepared for a FUTURE official rollover API.
 *
 * IMPORTANT: Anthropic does not currently offer subscription allowance rollover.
 * Nothing here can create, store, or redeem real Claude usage. The only provider
 * that does anything is the clearly-labelled HypotheticalSimulationProvider.
 * See docs/PROPOSAL-token-banking.md.
 */

export type ProviderKind = 'official' | 'simulation';

export interface BankBalance {
  /** Always true for simulation results. UIs must display this label. */
  hypothetical: boolean;
  balance: number;
  unit: 'tokens';
  asOf: string;
  /** Tokens that expired (simulation) or would expire per the provider's policy. */
  expired: number;
  /** Lots ordered oldest first (for expiry). */
  lots: { depositedOn: string; amount: number; expiresOn: string }[];
}

export interface ExpiryPolicy {
  /** Days after which a deposited lot expires. */
  expiryDays: number;
}

export interface AccumulationLimit {
  /** Maximum bank balance; deposits beyond this are discarded. */
  maxBalance: number;
}

export interface DepositRequest { amount: number; day: string; }
export interface WithdrawalRequest { amount: number; day: string; }

export interface BalanceProvider {
  readonly id: string;
  readonly kind: ProviderKind;
  readonly label: string;
  /** False unless the provider is genuinely usable. */
  isAvailable(): boolean;
  getBalance(): BankBalance;
}

export interface DepositCapable { deposit(req: DepositRequest): BankBalance; }
export interface WithdrawalCapable { withdraw(req: WithdrawalRequest): BankBalance; }

export class NotSupportedError extends Error {
  constructor(feature: string) {
    super(`${feature} is not supported: Anthropic does not currently provide an official token rollover API. TokenStock will not simulate this as real functionality.`);
    this.name = 'NotSupportedError';
  }
}

/**
 * Placeholder for a future official provider. Disabled by design: every method
 * throws NotSupportedError until Anthropic publishes a documented API and this
 * class is implemented against it (with server-verified balances only).
 */
export class OfficialRolloverProvider implements BalanceProvider, DepositCapable, WithdrawalCapable {
  readonly id = 'anthropic-official';
  readonly kind = 'official' as const;
  readonly label = 'Official rollover (not available)';
  isAvailable() { return false; }
  getBalance(): BankBalance { throw new NotSupportedError('Official token balance'); }
  deposit(): BankBalance { throw new NotSupportedError('Token deposit'); }
  withdraw(): BankBalance { throw new NotSupportedError('Token withdrawal'); }
}
