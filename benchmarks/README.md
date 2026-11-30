# Benchmarks

There are two kinds of benchmark, and they are reported separately.

## 1. Synthetic (no API calls, reproducible): `node benchmarks/run.mjs`

These measure TokenStock's **own** behaviour and overhead on your machine:

- bare Node start-up (the floor for any command hook);
- per-hook wall-clock latency (median and p95 over 20 runs);
- transcript ingestion throughput (5,000 messages × 3 lines) and the incremental no-op re-run;
- a **scripted** duplicate-read workflow ([workflow.json](workflow.json): 29 reads, 2 edits, 1 compaction), run through the real hook processes in Unstock and Stock modes.

Latest results are in [results/synthetic-latest.json](results/synthetic-latest.json) (Windows 11, Node 24.21):

| Hook | median ms | p95 ms |
|---|---:|---:|
| PreToolUse | 77.0 | 85.9 |
| PostToolUse | 79.9 | 93.3 |
| UserPromptSubmit | 80.9 | 105.4 |
| Stop | 76.1 | 82.1 |

Bare Node start-up: 51.3 ms median. Ingestion of 11.2 MB took 231 ms on the first pass and 81 ms for the incremental re-run.

| Mode | reads requested | executed | blocked | est. kept out | overhead | net est. |
|---|---:|---:|---:|---:|---:|---:|
| unstock | 29 | 29 | 0 | 0 | 0 | 0 |
| stock | 29 | 18 | 11 | 17,290 | 793 | 7,019 |

The gap between 17,290 and the 7,019 net comes from the retry rule. In this script, some files are read again after a block, and TokenStock counts those later identical reads as retries (the saving did not happen). This is deliberate, conservative accounting.

**Limits:** the workflow is scripted, not observed. It shows that the guard works and how it accounts; it does not predict savings in your sessions.

## 2. Live A/B (opt-in, uses your allowance): `node benchmarks/live-ab.mjs --yes-spend-allowance`

This runs the [tasks](tasks.json) against a fresh copy of [examples/sample-project](../examples/sample-project) with `claude -p` in Unstock and Stock mode. It records the **observed** usage Claude Code reports and checks correctness with the project's test (`node test.mjs`). Results go to `results/live-*.json`, which is git-ignored by default.

**It has not been run for v1.0.0**, because it spends real Claude usage and needs the maintainer's approval. No live savings figures are claimed anywhere in this repository.
