---
name: stock-history
description: Show TokenStock historical token consumption by day, week or month.
disable-model-invocation: true
argument-hint: "[--days N] [--by day|week|month]"
---
Run this TokenStock command with the Bash tool and show the output to the user in a code block, without extra commentary:

`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" history <options>`

Options requested by the user: "$ARGUMENTS"

Allowed options: `[--days N] [--by day|week|month]`. Pass through only options that match this syntax (if none were given, run without options). Never add shell operators, redirects or other commands. Do not run any other tools.
