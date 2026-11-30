---
name: stock-report
description: Generate a detailed TokenStock usage report (Markdown or JSON) in ~/.tokenstock/exports.
disable-model-invocation: true
argument-hint: "[--period today|week|month|all] [--format md|json]"
---
Run this TokenStock command with the Bash tool and show the output to the user in a code block, without extra commentary:

`node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" report <options>`

Options requested by the user: "$ARGUMENTS"

Allowed options: `[--period today|week|month|all] [--format md|json]`. Pass through only options that match this syntax (if none were given, run without options). Never add shell operators, redirects or other commands. Do not run any other tools.
