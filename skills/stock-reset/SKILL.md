---
name: stock-reset
description: Reset TokenStock statistics after explicit confirmation (a backup is made first).
disable-model-invocation: true
argument-hint: "[--confirm]"
---
The user wants to reset TokenStock statistics. Arguments: "$ARGUMENTS"

1. Run with the Bash tool: `node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" reset` (no flags) and show the preview output in a code block.
2. Unless the arguments above are exactly `--confirm` AND the user clearly asked to reset, ask the user to confirm before continuing. Do not assume consent.
3. Only after explicit confirmation, run `node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" reset --confirm` and show its output.

Never delete files under ~/.tokenstock by any other means.
