---
name: stock-auto
description: Enable TokenStock adaptive (smart) optimization that scales effort to task complexity, budget pressure and context size.
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" auto)
---
!`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" auto`

Show the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.
