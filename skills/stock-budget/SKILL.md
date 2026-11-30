---
name: stock-budget
description: View or configure personal TokenStock token budgets (daily, weekly, monthly).
disable-model-invocation: true
argument-hint: "[show | set <daily|weekly|monthly> <tokens> | clear <period|all> | metric <total|excludeCacheRead>]"
---
Run this TokenStock command with the Bash tool and show the output to the user in a code block, without extra commentary:

`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" budget <options>`

Options requested by the user: "$ARGUMENTS"

Allowed options: `[show | set <daily|weekly|monthly> <tokens> | clear <period|all> | metric <total|excludeCacheRead>]`. Pass through only options that match this syntax (if none were given, run without options). Never add shell operators, redirects or other commands. Do not run any other tools.
