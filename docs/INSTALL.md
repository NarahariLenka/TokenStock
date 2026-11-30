# Installing TokenStock

TokenStock is a standard Claude Code plugin. Installing it changes only Claude Code's plugin registry. It does not edit your `settings.json`, `CLAUDE.md` or other plugins. It writes its own data to `~/.tokenstock/` (override with the `TOKENSTOCK_HOME` environment variable, which must be an absolute path).

## Requirements

| | |
|---|---|
| Claude Code | A version with plugin support. Verified with 2.1.332. |
| Node.js | **18.18 or newer** on `PATH`. Hooks run `node`. Node ≥ 22.13 uses built-in SQLite; older versions use the JSONL ledger. |
| OS | Windows 10/11 (PowerShell or Git Bash), macOS, Linux |

Check with `node --version`.

## Install from GitHub

Inside Claude Code:

```
/plugin marketplace add NarahariLenka/TokenStock
/plugin install tokenstock@tokenstock
```

Or from a terminal. These commands are the same in PowerShell, zsh and bash:

```bash
claude plugin marketplace add NarahariLenka/TokenStock
claude plugin install tokenstock@tokenstock
```

Optional: install for one project only (shared via `.claude/settings.json`):

```bash
claude plugin install tokenstock@tokenstock --scope project
```

Then start a **new** session, or run `/reload-plugins`. On the first session TokenStock:

1. creates `~/.tokenstock/` and its ledger automatically;
2. shows a one-time welcome message;
3. writes a stable launcher, `~/.tokenstock/bin/tokenstock.mjs`, for terminal use.

Verify:

```
/tokenstock:stock-doctor
```

The default mode is **Unstock** (tracking only). Run `/tokenstock:stock` or `/tokenstock:stock-auto` to turn on conservation.

Optional extras:

```bash
node ~/.tokenstock/bin/tokenstock.mjs import            # backfill usage from existing local transcripts
node ~/.tokenstock/bin/tokenstock.mjs aliases install   # short /stock, /balance, ... commands
```

On Windows PowerShell, use `node "$HOME\.tokenstock\bin\tokenstock.mjs" import`.

## Local development install

```bash
git clone https://github.com/NarahariLenka/TokenStock.git
cd TokenStock
claude --plugin-dir .                # loads the plugin for this session only
```

To install from your local checkout as a marketplace:

```bash
claude plugin marketplace add /absolute/path/to/TokenStock
claude plugin install tokenstock@tokenstock
```

Building from source (only needed if you change code; `dist/` is committed):

```bash
npm ci
npm run verify     # typecheck, build CLI/hooks/dashboard, run all tests
```

## Update

```bash
claude plugin marketplace update tokenstock
claude plugin update tokenstock@tokenstock
```

Your ledger in `~/.tokenstock` is outside the plugin folder, so it survives updates. Schema migrations run automatically. A newer ledger is never opened by an older plugin.

## Uninstall

```bash
node ~/.tokenstock/bin/tokenstock.mjs aliases remove     # only if you installed aliases
node ~/.tokenstock/bin/tokenstock.mjs dashboard --stop   # if the dashboard is running
claude plugin uninstall tokenstock@tokenstock
claude plugin marketplace remove tokenstock
```

Uninstalling does **not** delete your statistics. To remove them too, delete the folder:

- macOS/Linux: `rm -rf ~/.tokenstock`
- PowerShell: `Remove-Item -Recurse -Force "$HOME\.tokenstock"`

## Troubleshooting

| Symptom | Fix |
|---|---|
| `/tokenstock:...` not found | Start a new session or run `/reload-plugins`; check `claude plugin list`. |
| `stock-doctor` says "no hook activity" | Hooks run from the next session after install. Confirm `node --version` works in the same shell that starts Claude Code. |
| Balance shows no usage | Usage is recorded when a turn finishes (`Stop`). Run `import` to backfill older history. |
| `node` not found on Windows | Install Node.js LTS from nodejs.org and restart the terminal. |
| `claude -p "/balance"` in Git Bash says it can't open `C:/Program Files/Git/balance` | Git Bash rewrites arguments that start with `/`. Prefix the command with `MSYS_NO_PATHCONV=1`, or use PowerShell. Typing commands interactively in Claude Code is unaffected. |
| Dashboard port busy | `tokenstock dashboard --port 4800` or `tokenstock config set dashboardPort 4800`. |
| Dashboard says "invalid token" | The server restarted. Reload the page. |
| Something odd | Check `~/.tokenstock/logs/errors.log` (it never contains prompts or file contents). TokenStock hooks fail open, so errors never block Claude Code. |
| Corrupt config | TokenStock falls back to defaults and keeps `config.json.corrupt-<timestamp>`. |
| Restore after reset | Backups are kept in `~/.tokenstock/backups/`. Stop Claude Code, then copy a backup `.db` file over `~/.tokenstock/ledger.db`. |
