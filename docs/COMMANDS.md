# Command reference

Slash commands are plugin skills, so Claude Code namespaces them as `/tokenstock:<name>`. Each one runs the bundled CLI (`dist/cli.mjs`). Commands without arguments run it directly through skill shell injection; commands with arguments are run by Claude with the Bash tool. You can run every command yourself from a terminal:

```bash
node ~/.tokenstock/bin/tokenstock.mjs <command> [options]      # stable launcher (created at first session)
node /path/to/TokenStock/dist/cli.mjs <command> [options]       # direct
```

Exit codes: `0` success, `1` error, `2` invalid input.

| Slash command | CLI | Options |
|---|---|---|
| `/tokenstock:stock` | `stock` | — |
| `/tokenstock:unstock` | `unstock` | — |
| `/tokenstock:stock-auto` | `auto` (alias `smart`) | — |
| `/tokenstock:stock-status` | `status` | — |
| `/tokenstock:balance` | `balance` | — |
| `/tokenstock:stock-history` | `history` | `--days 1..365` (default 14), `--by day\|week\|month` |
| `/tokenstock:stock-report` | `report` | `--period today\|week\|month\|all`, `--format md\|json`, `--out FILE`, `--stdout` |
| `/tokenstock:stock-budget` | `budget` | `show` · `set <daily\|weekly\|monthly> <tokens>` (accepts `500k`, `2m`) · `clear <period\|all>` · `metric <total\|excludeCacheRead>` |
| `/tokenstock:stock-dashboard` | `dashboard` | `--port N`, `--no-open`, `--stop`, `--foreground`, `--demo` |
| `/tokenstock:stock-reset` | `reset` | `--confirm` (without it, shows a preview only) |
| `/tokenstock:stock-export` | `export` | `--format json\|csv`, `--out FILE` |
| `/tokenstock:stock-doctor` | `doctor` | — |
| `/tokenstock:stock-help` | `help` | — |
| — | `import` | `--dir ABS_PATH` (default `~/.claude/projects`). Backfills history; idempotent. |
| — | `simulate` | `--allowance N --max N --expiry DAYS --enable/--disable`. **Hypothetical** only. |
| — | `config` | `list` · `set <key> <value>` |
| — | `backup` | Writes a consistent snapshot to `~/.tokenstock/backups`. |
| — | `aliases` | `install` · `remove` · `status`. Short `/stock`, `/balance`, … as personal skills. |
| — | `setup` | Writes the launcher manually and runs doctor. |
| — | `version` | — |

`--out` names a file **inside** `~/.tokenstock/exports` (subfolders allowed). Absolute paths and `..` are rejected, so a command can never overwrite files elsewhere. Only `.json`, `.csv`, `.md` and `.txt` files can be written.

## Config keys (`config set`)

| Key | Default | Meaning |
|---|---|---|
| `readGuard` | `true` | Duplicate-read guard in Stock/Smart mode. |
| `verbosity` | `concise` | Tone of Stock guidance (`concise` or `normal`). |
| `contextWindow` | `200000` | Used for context warnings (set `1000000` for 1M-context models). |
| `contextWarnPct` | `70` | Context warning threshold (%). |
| `largeOutputChars` | `20000` | Bash output size that triggers the advisory. |
| `workingSet` | `true` | Working-set checkpoint at session start. |
| `showProjectNames` | `true` | `false` shows anonymised project ids. |
| `budgetMetric` | `excludeCacheRead` | What counts against budgets. |
| `dashboardPort` | `4777` | Dashboard port (demo uses port + 1). |
| `simulator.*` | disabled | Hypothetical simulator parameters. |
