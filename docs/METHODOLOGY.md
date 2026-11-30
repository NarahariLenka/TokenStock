# Methodology — what every number means

TokenStock shows three kinds of numbers and labels each one in the CLI, reports, exports and dashboard.

| Label | Meaning | Source |
|---|---|---|
| **Observed** | Token counts the Claude API returned for a request, as written by Claude Code to its local transcript. | `message.usage` in `~/.claude/projects/**/*.jsonl` |
| **Estimate** | An approximation of tokens TokenStock kept out of context, or tokens it added. | TokenStock's own event log |
| **Hypothetical** | Output of the rollover simulator, based on an allowance *you* type in. | `simulate` / dashboard simulator |
| **Unknown** | Shown as `—`. TokenStock never fills gaps with guesses. | — |

## Observed usage

- For each assistant transcript entry with a `message.usage` object, TokenStock records `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, the model id, the timestamp, the session, the agent (main or subagent) and the project (a hash of the working directory plus its folder name).
- Claude Code writes **one line per content block**, each repeating the same `message.id` and usage. TokenStock merges by `message.id`, taking the MAX of each field, so streamed duplicates, re-ingestion, resumed or forked sessions that copy history, and concurrent hooks are never double-counted. This is tested by the concurrency tests: 8 parallel processes give exact totals.
- Ingestion is incremental: a byte cursor per transcript, consuming complete lines only. A truncated or rewritten file triggers a safe rescan.
- Entries from `<synthetic>` models and entries with all-zero usage are skipped.
- Subagent transcripts (`<session>/subagents/agent-*.jsonl`) are included and attributed to the subagent.
- **Total observed** = input + output + cache write + cache read. Cache reads usually dominate (they are cheap re-sends of cached context), so the dashboard defaults to a view that excludes them, and budgets default to `excludeCacheRead`.
- **Mode attribution**: each request is tagged with the mode that was active at its timestamp, according to the recorded mode history.

## Activity

- *Tracked days* run from the first recorded day to today. *Active days* are days with at least one recorded request. *Inactive days* = tracked − active.
- Inactivity **never** creates savings or credit. It only appears as zero-usage days and as hypothetical deposits in the simulator, which is labelled as such.

## Estimated savings

Only interventions TokenStock actually made are counted:

| Event | Estimate |
|---|---|
| Duplicate read blocked | Tokens of the content that would have been returned: characters of the requested line window, plus about 7 characters of line-number prefix per line, ÷ 4. Up to 2000 lines unless `offset`/`limit` were given, matching Claude Code's Read default. |
| Blocked read retried (identical Read after a block) | Subtracts the same amount (the saving did not happen). |
| Overhead | Characters of everything TokenStock injected (session guidance, hints, warnings, deny reasons) ÷ 4. |

**Net estimated** = blocked − retried − overhead. It can be negative.

"≈4 characters per token" is a rough, conservative rule of thumb for English and code. Claude's tokenizer is not available offline, so the estimate is labelled as an estimate.

What is **not** counted as savings: shorter answers in Stock mode, fewer tool calls, compaction, or "days not used". Their effect cannot be attributed without a controlled experiment. Per-mode averages are shown as **observational, not causal**.

## Efficiency score (0–100)

The score is a weighted mean of the components that have data. Weights are re-normalised over the available components, and the score is `—` if none are available.

| Component | Weight | Value |
|---|---|---|
| Cache reuse | 50% | cache_read ÷ (input + cache_write + cache_read) |
| Duplicate-read avoidance | 20% | blocked reads not retried ÷ blocked reads |
| Budget adherence | 30% | per budget: 1 if ≤ 100% of limit, falling linearly to 0 at 200%; averaged |

It is a heuristic for tracking your own trend, not a benchmark against other users.

## Forecasts

- *7-day average* = observed tokens over the last 7 calendar days ÷ 7 (inactive days count as 0). Shown only after 7 days of history.
- *Month projection* = month-to-date ÷ days elapsed × days in month. Shown from day 3 onward.
- *Budget projection* uses the same linear method within the budget period.

## Context utilisation

The context size of the latest main-agent request is input + cache_write + cache_read, compared against `contextWindow` (default 200k; set 1M for 1M-context models). TokenStock warns once per 10% band above `contextWarnPct`.

## Hypothetical rollover simulator

You choose a daily allowance, a cap and an expiry. For each day from your first recorded day (up to 365 days back):

1. Lots older than `expiryDays` expire.
2. If usage ≤ allowance, the unused amount is deposited as a lot, up to the cap.
3. If usage > allowance, the excess is withdrawn from the oldest lots first. Anything not covered is reported as "usage not covered".

Anthropic does not publish per-day token allowances for subscriptions, so the allowance is necessarily your assumption. The output is always marked `hypothetical: true`.

## Plugin overhead

Every hook invocation records its run time in the ledger, measured from process start to finish (includes module load). Averages and p95 values appear in `stock-doctor`, reports and the dashboard. Injected tokens are counted as overhead, as described above.

## Chart colours

The dashboard series colours were checked with a palette validator for lightness band, chroma, colour-vision-deficiency separation, normal-vision separation and contrast. Light mode was checked against `#ffffff` and dark mode against `#0f1a2e`. One light-mode orange is below 3:1 contrast, so every chart has a legend and the trend chart has a table view.
