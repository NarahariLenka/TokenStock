---
name: stock
description: Activate TokenStock intelligent token conservation mode (concise guidance, duplicate-read guard, large-output and context warnings).
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" stock)
---
!`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" stock`

Show the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.
