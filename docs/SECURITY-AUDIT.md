# Security and engineering audit: v1.0.0

**Date:** 2026-11-30
**Scope:** `src/**`, `hooks/hooks.json`, `skills/*`, `scripts/gen-skills.mjs`, dashboard server and client API.

The audit had two parts. The author did a review during development. Then an independent reviewer, working with no shared context, read the code and ran probes without modifying anything. Every finding below was fixed, with a regression test in `tests/review-fixes.test.ts`, or accepted and documented.

## Findings

| ID | Severity | Finding | Resolution |
|---|---|---|---|
| H1 | High | Skills pre-approved `Bash(node *)`. While a skill was active, a prompt-injected model could run arbitrary Node code, or write a report over an arbitrary absolute `.md` path such as `~/.claude/CLAUDE.md`, without a permission prompt. | **Fixed.** Each argument-less skill now pre-approves only its exact command (`Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" balance)`; verified working in a live session). Skills that take arguments pre-approve nothing. `stock-history` is user-only. All `--out` paths are confined to `~/.tokenstock/exports`. |
| M1 | Medium | `reset` wiped transcript cursors, so the next hook re-ingested the current transcript and brought back the reset usage, with mode history lost. | **Fixed.** Reset keeps cursors and mode history. |
| M2 | Medium | The read guard could deny a read whose earlier output had left the context: after resume, `/rewind`, or Claude Code's automatic clearing of old tool results. | **Partly fixed.** The cache is now cleared on `SessionStart` with source `resume`, `compact` or `clear`. Rewind and automatic clearing fire no hook, so they cannot be detected. These cases are **documented**; the always-allowed identical retry limits the cost to one round trip. |
| M3 | Medium | `PreCompact` cleared only the main agent's read cache. | **Fixed.** It now clears the compacting agent's cache. Subagent isolation still depends on Claude Code sending `agent_id`, which it documents for subagent hooks. |
| M4 | Medium | The JSONL lock could be held by two processes: a stale-break race, and release without an ownership check. | **Fixed.** Each holder writes a unique owner token, stale locks are broken by atomic rename, and a lock is released only by its owner. The stale threshold is now 30 s. |
| M5 | Medium | A corrupt JSONL `state.json` was silently replaced. | **Fixed.** A `state.json.corrupt-<ts>` copy is kept and the error is logged. |
| L1 | Low | A single line over 64 MB could stall ingestion forever. | **Fixed.** The line is skipped. |
| L2 | Low | Lines without a timestamp were dated "now". | **Fixed.** The file's mtime is used. |
| L3 | Low | A database write on every `PreToolUse`/`PostToolUse` added lock contention. | **Fixed.** The health marker is skipped on the per-tool path. |
| L4 | Low | The alias help text was built with a string replace that could corrupt the path. | **Fixed.** |
| L5 | Low | `dashboard --stop` would kill any pid reported by a local process. | **Fixed.** The pid must match TokenStock's own `dashboard.json` record. |
| L6 | Low | Files over 2 MB are fingerprinted by size and mtime only. | **Accepted, documented.** A same-size rewrite in the same millisecond is extremely unlikely, and the retry valve applies. |

## Verified sound (no issue found)

- Transcript cursor logic. This covers partial lines, multi-byte UTF-8 (`0x0A` never occurs inside a multi-byte sequence), truncation rescans and CRLF.
- MAX-merge de-duplication in both backends, including history copied by resume or fork.
- Day, week and month boundaries, and DST handling.
- The guard's handling of `offset`, `limit`, `pages`, images and PDFs.
- Fail-open hook entry point.
- `openBrowser` uses an argument array; no shell is involved.
- Dashboard server: loopback bind, exact `Host` check, constant-time token comparison, `Origin` and content-type checks, no CORS, strict CSP, 16 KB body cap, traversal guard (including `%5C`).
- No prototype pollution (whitelisted config keys).
- SQLite migrations run under `BEGIN IMMEDIATE`.
- CSV formula neutralisation.
- File permissions.
- No storage of prompts or contents.

## Repository hygiene

- The tree was scanned for credentials, personal names, e-mail addresses and private project names before the first commit; nothing was found.
- `.gitignore` excludes databases, transcripts (`*.jsonl` outside test fixtures), env files, keys and live benchmark outputs.
- Screenshots use the synthetic demo dataset only.
