---
name: stock-dashboard
description: Launch the local TokenStock analytics dashboard in the browser (localhost only).
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" dashboard)
---
!`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" dashboard`

Show the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.
