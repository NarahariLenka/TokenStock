<p align="center">
  <img src="assets/banner.png" alt="TokenStock — Save Today. Build More Tomorrow." width="100%">
</p>

<p align="center">
  <b>An intelligent, privacy-first token conservation and usage analytics engine for Claude Code.</b><br>
  Save context, reduce waste, and build more.
</p>

<p align="center">
  <a href="https://github.com/NarahariLenka/TokenStock/actions/workflows/ci.yml"><img src="https://github.com/NarahariLenka/TokenStock/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/NarahariLenka/TokenStock/releases/latest"><img src="https://img.shields.io/github/v/release/NarahariLenka/TokenStock" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/NarahariLenka/TokenStock" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D18.18-339933" alt="Node.js 18.18 or newer">
</p>

<p align="center"><b>Quick install:</b> <code>claude plugin marketplace add NarahariLenka/TokenStock</code> then <code>claude plugin install tokenstock@tokenstock</code></p>

<p align="center">
  <a href="LICENSE">MIT License</a> · <a href="docs/INSTALL.md">Install</a> · <a href="docs/COMMANDS.md">Commands</a> · <a href="docs/ARCHITECTURE.md">Architecture</a> · <a href="docs/METHODOLOGY.md">Methodology</a> · <a href="PRIVACY.md">Privacy</a> · <a href="SECURITY.md">Security</a>
</p>

> **Independent project.** TokenStock is not affiliated with, endorsed by, or sponsored by Anthropic. "Claude" and "Claude Code" are trademarks of Anthropic.

---

## What TokenStock is — and what it is not

TokenStock started from the idea of a *token bank*: unused allowance piling up so you could withdraw it later. **That is not possible today.** Subscription limits are enforced on Anthropic's servers, and no API exists to bank or roll over usage. TokenStock does **not** fake it, bypass rate limits, touch authentication, or present estimates as credits.

Here is what it does instead, using only documented Claude Code plugin mechanisms (skills and hooks):

| | Capability | How | Type |
|---|---|---|---|
| 📒 | **Persistent usage ledger.** Input, output, cache-write and cache-read tokens, per model, project, session, day and mode. | Reads the `usage` numbers Claude Code writes to local transcripts. De-duplicated by message id. | **Observed** |
| 🛡️ | **Duplicate-read guard.** Blocks an identical re-read of an *unchanged* file that is already in context. The first block is a nudge, and the identical retry is always allowed. | `PreToolUse` hook (`permissionDecision: "deny"`) plus a content fingerprint (size, mtime and SHA-1). The cache is cleared on compaction. | **Enforced** |
| 🧭 | **Stock / Smart / Unstock modes.** Concise-work guidance in Stock; effort that scales with task complexity, budget pressure and context size in Smart; standard behaviour in Unstock. | `SessionStart` / `UserPromptSubmit` `additionalContext` | **Advisory** |
| ⚠️ | **Context and budget warnings.** Warns at a configurable share of the context window and at 80% / 100% of personal daily, weekly or monthly budgets. | `UserPromptSubmit` `systemMessage` | **Advisory** |
| 📦 | **Large-output advisory and repeated-command detection.** | `PostToolUse` | **Advisory** / analytics |
| 🗂️ | **Working-set checkpoint.** At the next session start, lists the files used last time and flags which changed (paths only). | `PostToolUse` + `SessionStart` | **Advisory** |
| 📊 | **Local dashboard.** Trends, mix, cache, models, projects, budgets, efficiency score, history, settings and export. | React + Vite static build, served on `127.0.0.1` only | Observed + labelled estimates |
| 🏦 | **Hypothetical banking simulator.** Shows how an *official* rollover feature might behave. | Replays your observed usage against an allowance **you** choose | **Hypothetical** |

Every figure is labelled **observed**, **estimate** or **hypothetical**. If data is missing, TokenStock shows that it is missing; it does not invent numbers. [Methodology →](docs/METHODOLOGY.md)

## Screenshots

These are actual dashboard screenshots. They use the **synthetic demo dataset** from `tokenstock dashboard --demo`, which shows a "DEMO DATA" banner, so that no real user's projects or usage are published.

| Dark | Light |
|---|---|
| <img src="assets/screenshots/dashboard-dark.png" alt="TokenStock dashboard, dark theme" width="480"> | <img src="assets/screenshots/dashboard-light.png" alt="TokenStock dashboard, light theme" width="480"> |

## Install

Requirements: Claude Code with plugin support, and **Node.js 18.18+** on your `PATH`. With Node 22.13 or later TokenStock uses the built-in SQLite. Older versions automatically use a JSONL ledger. There is no `npm install`, no native modules, and no network access.

**From GitHub (recommended).** Inside Claude Code:

```
/plugin marketplace add NarahariLenka/TokenStock
/plugin install tokenstock@tokenstock
```

Or from any terminal (PowerShell, macOS or Linux):

```bash
claude plugin marketplace add NarahariLenka/TokenStock
claude plugin install tokenstock@tokenstock
```

Start a new Claude Code session, or run `/reload-plugins`. Then run `/tokenstock:stock-doctor`.

**Local development:**

```bash
git clone https://github.com/NarahariLenka/TokenStock.git
claude --plugin-dir ./TokenStock          # session-only, nothing installed
```

Updating, uninstalling, Windows notes and troubleshooting are covered in **[docs/INSTALL.md](docs/INSTALL.md)**.

## Commands

Plugin commands are namespaced by Claude Code (`/tokenstock:<name>`). For short forms such as `/stock` and `/balance`, run the optional `aliases install` once. It creates personal skills, never overwrites existing ones, and is removable with `aliases remove`.

| Command | What it does |
|---|---|
| `/tokenstock:stock` | Turns on conservation mode. |
| `/tokenstock:unstock` | Restores standard behaviour. Statistics are kept. |
| `/tokenstock:balance` | Shows observed usage for today, the week, the month and lifetime, plus estimated savings. |
| `/tokenstock:stock-status` | Shows the mode, settings, budgets and hook health. |
| `/tokenstock:stock-auto` | Turns on Smart (adaptive) mode. |
| `/tokenstock:stock-history [--days N] [--by day\|week\|month]` | Shows historical consumption. |
| `/tokenstock:stock-report [--period …] [--format md\|json]` | Writes a detailed report to `~/.tokenstock/exports`. |
| `/tokenstock:stock-budget [set daily 2m \| clear all \| metric …]` | Configures personal budgets. |
| `/tokenstock:stock-dashboard` | Opens the local dashboard. |
| `/tokenstock:stock-reset` | Resets statistics after confirmation. A backup is made first. |
| `/tokenstock:stock-export [--format json\|csv]` | Exports usage data. |
| `/tokenstock:stock-doctor` | Diagnoses the installation. |
| `/tokenstock:stock-help` | Lists all commands. |

Every command is also available from a terminal as `node ~/.tokenstock/bin/tokenstock.mjs <command>`. That launcher is created at your first session. Extra CLI commands: `import` (backfill history from local transcripts), `simulate`, `config`, `backup` and `aliases`. → [Full reference](docs/COMMANDS.md)

**Dashboard:** run `/tokenstock:stock-dashboard`, or `node ~/.tokenstock/bin/tokenstock.mjs dashboard`. It serves `http://127.0.0.1:4777/` (localhost only). Stop it with `… dashboard --stop`.

## How it works

```mermaid
flowchart LR
  subgraph CC[Claude Code]
    T[(Local transcripts<br/>~/.claude/projects/*.jsonl)]
    H{{Plugin hooks}}
    S[/Skills: /tokenstock:*/]
  end
  H -- "Stop / SubagentStop / SessionEnd<br/>incremental, de-duplicated" --> L
  T -. "usage numbers only" .-> H
  H -- "PreToolUse(Read): fingerprint check" --> G[Duplicate-read guard]
  H -- "SessionStart / UserPromptSubmit" --> P[Policy engine<br/>modes · complexity · budgets · context]
  S --> C[CLI dist/cli.mjs]
  C --> L[(Ledger<br/>~/.tokenstock<br/>SQLite or JSONL)]
  G --> L
  P --> L
  C --> D[Dashboard server<br/>127.0.0.1 only]
  D --> L
  L --> B[[Banking providers<br/>Hypothetical sim ✔ · Official ✖ disabled]]
```

More detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Verification

All results below were produced by commands in this repository; none are hand-entered.

- **Tests:** `npm test` runs 90 tests in 13 files (Vitest). They cover unit, integration, CLI end-to-end, hook-process end-to-end, both storage backends, schema migration, concurrent ingestion (8 parallel processes, exact totals), security (path traversal, Host and token checks, CSV formula injection, config hardening), alias install/uninstall, and `claude plugin validate`.
- **Live check:** in a real Claude Code 2.1.332 session (`claude -p --plugin-dir`), the skill ran its CLI and the `SessionStart`, `UserPromptSubmit`, `Stop` and `SessionEnd` hooks fired and recorded the session's real usage.
- **Synthetic benchmarks** (`node benchmarks/run.mjs`, Windows 11, Node 24, [raw JSON](benchmarks/results/synthetic-latest.json)):

| Measurement | Result |
|---|---|
| Bare Node.js process start (floor for any command hook) | ~51 ms median |
| Hook latency, median / p95 (PreToolUse · PostToolUse · UserPromptSubmit · Stop) | 77/86 · 80/93 · 81/105 · 76/82 ms |
| Ingesting a 5,000-message (11.2 MB) transcript | 231 ms first pass; 81 ms incremental re-run |
| Scripted 29-read workflow, Unstock → Stock | 29 → 18 reads executed; 11 blocked; ~17.3k tokens kept out (est.), −9.5k retried, −0.8k overhead = **~7.0k net (est.)** |

**Live A/B (real Claude Code, Haiku, 18 runs):** all runs passed. On small tasks Stock mode used **0.6–0.9% more** tokens than Unstock, because guidance overhead exceeded the savings and no duplicate reads occurred. Bug-fix output was shorter (median 949 → 665 tokens). Gains, if any, are expected only in long, re-read-heavy sessions; see [benchmarks/README.md](benchmarks/README.md). TokenStock does not promise any savings percentage.

## Privacy

TokenStock is local-only. It sends no telemetry and makes no network requests (the dashboard binds to 127.0.0.1). It never reads API keys or credentials. It stores **no** prompts, responses or file contents: only token counts, model ids, timestamps, session ids, project folder names and hashes, and relative file paths for the working-set checkpoint. Read [PRIVACY.md](PRIVACY.md).

## Limitations (read before relying on it)

- **No real token banking.** Rollover requires an official Anthropic feature. A provider interface is ready but disabled; see [the proposal](docs/PROPOSAL-token-banking.md).
- **Usage is only as complete as Claude Code's transcripts.** Claude Code activity outside this machine (other devices, claude.ai) is not visible. Subscription quota percentages are not exposed to plugins, so TokenStock cannot show "% of your plan".
- **Guidance is advisory.** Stock and Smart guidance changes how the model is *asked* to behave. The model may not follow it, and its effect on tokens is not measured causally. Per-mode statistics are observational only.
- **Savings are estimates** (≈4 characters per token). They count only interventions TokenStock actually made, and are net of retries and of TokenStock's own injected text.
- **The read guard can misjudge context.** If Claude Code clears old tool results on its own (micro-compaction) or you `/rewind`, a block can be wrong. The model then repeats the Read, which is always allowed, so the cost is one extra round trip. Files over 2 MB are compared by size and mtime only.
- **Overhead is real.** Each hook spawns Node (about 75–105 ms per hook on Windows, most of it Node start-up; usually less on macOS and Linux), and Stock/Smart guidance adds about 60 tokens per session (re-sent with each request, mostly as cheap cache reads). Both are measured and shown on the dashboard.
- **Commands are namespaced** (`/tokenstock:stock`). Short aliases are opt-in personal skills.
- **Model and effort cannot be switched by a plugin.** Smart mode can only *recommend* them.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the [ROADMAP](ROADMAP.md).

## License

[MIT](LICENSE)
