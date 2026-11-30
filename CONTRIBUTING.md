# Contributing to TokenStock

Thanks for helping. By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Four principles guide every change:

1. **Honesty over impressiveness.** Never present an estimate as observed data, and never invent a number. Label anything hypothetical.
2. **Privacy by default.** No network calls, and no storage of prompts, responses or file contents.
3. **Fail open.** Hooks must never block Claude Code because of a TokenStock bug.
4. **Documented mechanisms only.** Use only documented Claude Code extension points.

## Development

```bash
npm ci
npm run verify                       # typecheck + build (CLI, hooks, dashboard) + all tests
claude --plugin-dir .                # try it in a real session
node dist/cli.mjs dashboard --demo   # dashboard with synthetic demo data
npm run dev:dashboard                # Vite dev server (proxies /api to a running dashboard on 4777)
node benchmarks/run.mjs              # synthetic benchmarks
```

- `dist/` is committed because plugins install without `npm install`. Run `npm run build:all` and commit the output together with your source change. CI fails if `dist/` is stale.
- Skills are generated. Edit `scripts/gen-skills.mjs` and re-run it, keeping it in sync with `ALIASES` in `src/cli/shim.ts` (a test enforces this).
- Add tests for behaviour changes. Storage changes must pass against **both** backends.
- Schema changes go in a new `MIGRATIONS` entry. Never edit an existing one.

## Pull requests

- Use Conventional Commit titles (`feat:`, `fix:`, `docs:`, …).
- Add user-visible changes to `CHANGELOG.md` under "Unreleased".
- For performance or savings claims, include before/after numbers and say how you measured them.
