# Roadmap

These are ideas, not commitments. Items that depend on Anthropic are marked as such.

- **Causal savings measurement.** Volunteers run the opt-in A/B harness (`benchmarks/live-ab.mjs`), and the results are published with their methodology.
- **Lighter hooks.** Combine work across events and evaluate `http` hooks to cut Node start-up overhead.
- **Smarter read guard.** Detect overlapping ranges, for example a full read after a partial read.
- **Tokenizer-accurate estimates**, if an offline token counter becomes available.
- **Per-project budgets and reports.**
- **Dashboard.** Custom date ranges, per-session drill-down.
- **Official rollover provider** *(depends on Anthropic)*. Implement `OfficialRolloverProvider` if a documented API ships. See [the proposal](docs/PROPOSAL-token-banking.md).
- **Plan-quota display** *(depends on Claude Code exposing it to plugins)*.
