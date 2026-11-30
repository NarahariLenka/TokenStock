---
name: unstock
description: Disable TokenStock conservation and restore standard Claude Code behaviour. Statistics are preserved.
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" unstock)
---
!`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" unstock`

Show the TokenStock output above to the user exactly as printed, inside a code block. Do not add commentary, do not summarise, and do not run any other tools.
