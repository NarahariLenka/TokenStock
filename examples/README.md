# Examples

## Typical workflows

```text
/tokenstock:stock-auto                       # adaptive conservation for everyday work
/tokenstock:stock-budget set daily 3m        # personal daily budget (excludes cache reads by default)
/tokenstock:balance                          # where do I stand?
/tokenstock:stock-report --period week       # weekly Markdown report in ~/.tokenstock/exports
/tokenstock:stock-dashboard                  # charts at http://127.0.0.1:4777
/tokenstock:unstock                          # need maximum performance for a hard task
```

From a terminal (macOS/Linux):

```bash
node ~/.tokenstock/bin/tokenstock.mjs import                 # backfill history from local transcripts
node ~/.tokenstock/bin/tokenstock.mjs history --days 30 --by week
node ~/.tokenstock/bin/tokenstock.mjs export --format csv --out usage.csv
node ~/.tokenstock/bin/tokenstock.mjs simulate --allowance 2m --max 10m --expiry 30 --enable   # HYPOTHETICAL
```

In PowerShell, write the launcher path as `"$HOME\.tokenstock\bin\tokenstock.mjs"`.

## sample-project/

This is a tiny Node project with one intentional bug. The opt-in live benchmark (`benchmarks/live-ab.mjs`) uses it, and you can also use it to try TokenStock safely:

```bash
cd examples/sample-project
claude --plugin-dir ../..
```
