---
name: stock-doctor
description: Diagnose the TokenStock installation: Node version, storage, hooks, data directory, dashboard assets.
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" doctor)
---
!`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" doctor`

Show the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.
