# Changelog

All notable changes are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- Stock and Smart guidance is now about 60% shorter (≈55–70 tokens instead of ≈150). It is re-sent with every request, and the live A/B benchmark showed the longer wording cost more than it saved on small tasks.

## [1.0.0] — 2026-11-30

### Added
- Claude Code plugin with 13 namespaced commands (`/tokenstock:stock` … `/tokenstock:stock-help`) and optional short aliases.
- Persistent local usage ledger (SQLite via `node:sqlite`, with a JSONL fallback) featuring schema migrations, backups, and idempotent, concurrency-safe ingestion of Claude Code transcripts, including subagents.
- Stock, Smart (auto) and Unstock modes. Duplicate-read guard. Context, budget and large-output warnings. Working-set checkpoint. Repeated-command analytics.
- Personal daily, weekly and monthly budgets with forecasts.
- Reports (Markdown/JSON), exports (JSON/CSV), history, doctor and import (backfill).
- Local React dashboard (dark/light, responsive, keyboard-accessible) with a hypothetical rollover simulator.
- Measurement of TokenStock's own overhead (hook latency and injected tokens).
- Banking provider interface with a disabled official provider and a hypothetical simulation provider.
- Test suite, synthetic benchmarks, and CI for Windows, macOS and Linux.
