---
name: stock-status
description: Show the current TokenStock operating mode, settings, budgets and hook health.
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" status)
---
!`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" status`

Show the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.
