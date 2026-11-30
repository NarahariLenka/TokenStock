# Proposal: official token rollover ("token banking") for Claude subscriptions

> **Status: PROPOSED FUTURE CAPABILITY. This is not current functionality.** Anthropic has not announced or provided anything described here. This is a community design sketch from the TokenStock project, which is not affiliated with Anthropic. TokenStock contains a *disabled* provider interface (`src/banking/provider.ts`) prepared for such an API, plus a clearly labelled hypothetical simulator.

## Problem

Subscription usage limits reset on fixed windows. Light weeks leave capacity unused, and heavy weeks (launches, deadlines) hit limits. Developers with bursty workloads would value carrying part of that unused capacity forward.

## Goals

1. Let subscribers accumulate a **bounded** amount of unused allowance.
2. Keep accounting **entirely server-side** and verifiable.
3. Preserve capacity planning: rollover must be capped, expiring and rate-limited on withdrawal.
4. Remain optional and transparent to users.

## Design

### Accounting (server-side only)

- An append-only ledger per account: `deposit`, `withdrawal`, `expiry` and `adjustment` entries, each with a server timestamp and signature.
- At each window reset, `deposit = min(unused_in_window × rollover_rate, cap − balance)`.
- Clients (Claude Code, plugins) can **read** a signed balance. They can never write to it.

### Parameters (illustrative)

| Parameter | Example | Purpose |
|---|---|---|
| `rollover_rate` | 25–50% of unused | Limits stockpiling. |
| `cap` | 1–2 windows' worth | Bounds liability. |
| `expiry` | 30 days, FIFO lots | Prevents indefinite accumulation. |
| `withdrawal_rate_limit` | ≤ 1 extra window per day | Protects capacity. |
| Inactivity accrual | Same rules: inactivity deposits only what the rules allow | No unbounded growth from dormancy. |

### Interfaces

- `GET /v1/me/allowance/bank` → `{ balance, lots[{amount, deposited_at, expires_at}], cap, policy, signature }`
- Withdrawal is **implicit**: when a window's limit is reached, requests draw from the bank (oldest lots first), subject to the withdrawal rate limit. An explicit opt-in toggle (`/bank on|off`) avoids surprises.
- Claude Code could expose `/bank status` and `/bank auto on|off`. A plugin such as TokenStock would only display verified values through `OfficialRolloverProvider`.

### Fraud and abuse prevention

- Balances are non-transferable and tied to one account. No pooling across accounts or organisations.
- Deposits are derived only from server-observed windows. Client claims are never trusted.
- Account sharing and automated multi-account switching remain prohibited. Anomaly detection runs on withdrawal patterns.
- Plan downgrades or refunds forfeit or prorate the balance. The balance has no cash value.

### Subscription compatibility

- Applies per plan tier, with tier-specific caps.
- Team and enterprise plans could pool at the organisation level with admin controls.
- API pay-as-you-go is unaffected (it has no allowance to roll over).

## What TokenStock does today instead

- Records **observed** usage locally and shows inactivity honestly (inactive days are *not* credits).
- Offers a **hypothetical** simulator that applies rules like the above to your own observed usage and an allowance you choose, always labelled "not real tokens".
- Ships `OfficialRolloverProvider`, which reports `isAvailable() === false` and refuses every operation until a documented official API exists.
