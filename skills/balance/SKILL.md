---
name: balance
description: Show TokenStock token usage statistics (observed input/output/cache tokens, today/week/month/lifetime) and estimated savings. Use when the user asks how many tokens they have used.
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" balance)
---
!`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" balance`

Show the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.
