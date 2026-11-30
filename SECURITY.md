# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's **Report a vulnerability** button (Security → Advisories) on this repository, not in a public issue. We aim to acknowledge reports within 7 days.

## Design guarantees

TokenStock is built so that it:

- never bypasses, probes or manipulates Anthropic rate limits, authentication or accounts;
- makes no network requests (the dashboard is local-only);
- never executes content from transcripts, files or prompts; hooks only parse JSON and compare fingerprints;
- pre-approves (`allowed-tools`) only the exact argument-less CLI command each skill runs; never interpolates user arguments into skill shell-injection lines; and validates CLI input strictly (enumerations, bounded integers, no shell interpretation);
- confines every report and export path to `~/.tokenstock/exports` and writes only allow-listed file types;
- serves dashboard static files behind a path-traversal guard, and protects the API with a random per-process token, `Host` (DNS-rebinding) and `Origin` checks, `application/json`-only writes, a body-size cap and a strict CSP;
- writes private files atomically (`0600`/`0700` where the OS supports it);
- fails open, so a TokenStock error can never block Claude Code;
- neutralises CSV formula injection in exports.

See [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md) for the review performed for v1.0.0.

## Supported versions

Only the latest release receives fixes.
