# Privacy

TokenStock is **local-first**. Everything it stores stays on your computer.

## What is stored (in `~/.tokenstock/`)

| Data | Why |
|---|---|
| Per-request token counts (input, output, cache write, cache read), model id, timestamp, session id, agent id | Usage ledger |
| Project folder **name** and a SHA-256 hash of its path (the full path is not stored) | Per-project statistics. Hide names with `config set showProjectNames false`. |
| Relative paths of files read or edited within a project, and file fingerprints (size, mtime and hash, not content) | Duplicate-read guard and working-set checkpoint. Read-cache entries are removed at session end; turn the checkpoint off with `config set workingSet false`. |
| Hashes of Bash commands (not the commands) | Repeated-command analytics |
| Events (e.g. "duplicate read blocked, ~1.2k tokens, .ts"), mode history, hook timings | Savings and overhead accounting |
| Your settings and budgets | Configuration |

## What is never stored or sent

- Prompts, model responses, file contents or tool output. In Smart mode the prompt is classified in memory and then discarded.
- API keys, OAuth tokens, credentials or environment files. TokenStock never reads them.
- Anything over the network. TokenStock makes **no network requests**. The dashboard binds to `127.0.0.1` only, rejects foreign `Host` headers and requires a per-run token.
- No telemetry, no analytics beacons, no external fonts or CDNs.

## What TokenStock reads

- Claude Code transcripts in `~/.claude/projects/` (or under `CLAUDE_CONFIG_DIR`). From these, **only the `usage` numbers, model, timestamp, session id and working directory** are extracted.
- Files Claude reads or edits, by **metadata and fingerprint only**, for change detection and estimates. Content is never stored.

## Your controls

- `tokenstock export` — get all your data as JSON or CSV.
- `tokenstock reset --confirm` — wipe the statistics. A backup is made first; delete `~/.tokenstock/backups` to remove backups too.
- Delete `~/.tokenstock` to remove everything.

Exports contain project names and session ids. Review them before sharing.
