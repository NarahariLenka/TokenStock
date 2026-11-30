---
name: stock-export
description: Export TokenStock usage data as JSON or CSV to ~/.tokenstock/exports.
disable-model-invocation: true
argument-hint: "[--format json|csv]"
---
Run this TokenStock command with the Bash tool and show the output to the user in a code block, without extra commentary:

`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" export <options>`

Options requested by the user: "$ARGUMENTS"

Allowed options: `[--format json|csv]`. Pass through only options that match this syntax (if none were given, run without options). Never add shell operators, redirects or other commands. Do not run any other tools.
