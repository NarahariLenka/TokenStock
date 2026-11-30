import path from 'node:path';

/** Strict validators. Every value that enters TokenStock from the CLI, the dashboard API or a hook passes through here. */

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export function toNonNegInt(v: unknown, name: string, max = 1e12): number {
  if (typeof v === 'string' && v.trim() !== '') {
    const s = v.trim().toLowerCase().replace(/_/g, '');
    const m = /^(\d+(?:\.\d+)?)([km]?)$/.exec(s);
    if (!m) throw new ValidationError(`${name} must be a non-negative number (e.g. 500000, 500k, 2m)`);
    const mult = m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1;
    v = Number(m[1]) * mult;
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) {
    throw new ValidationError(`${name} must be a number between 0 and ${max}`);
  }
  return Math.round(v);
}

/** Sanitize a token count read from a transcript. Invalid → 0 (never throws, never fabricates). */
export function safeCount(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  return Math.min(Math.floor(v), 1e9);
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw new ValidationError(`${name} must be one of: ${allowed.join(', ')}`);
  }
  return v as T;
}

/** Safe identifier (session ids, agent ids, message ids). */
export function safeId(v: unknown, fallback = 'unknown'): string {
  if (typeof v !== 'string') return fallback;
  const s = v.slice(0, 128);
  return /^[A-Za-z0-9_\-.:]+$/.test(s) ? s : fallback;
}

/** Model names like `claude-opus-5-5`, `claude-sonnet-4-5-20250929`. */
export function safeModel(v: unknown): string {
  if (typeof v !== 'string') return 'unknown';
  const s = v.slice(0, 80);
  return /^[A-Za-z0-9_\-.:\[\]@/]+$/.test(s) ? s : 'unknown';
}

/**
 * Resolve an output path for exports/reports. Always inside `baseDir`; never follows `..` or absolute escapes.
 */
export function resolveOutputPath(baseDir: string, requested: string | undefined, defaultName: string): string {
  const name = requested && requested.trim() ? requested.trim() : defaultName;
  if (/[\0\r\n]/.test(name)) throw new ValidationError('Invalid characters in output path');
  const ext = path.extname(name).toLowerCase();
  if (!['.json', '.csv', '.md', '.txt'].includes(ext)) throw new ValidationError('Output file must end in .json, .csv, .md or .txt');
  // Output is confined to the exports directory so a command (possibly run by the model) can never
  // overwrite files elsewhere, e.g. ~/.claude/CLAUDE.md.
  const resolved = path.resolve(baseDir, name);
  const rel = path.relative(baseDir, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new ValidationError(`Output files are written inside ${baseDir}; give a file name, not a path outside it`);
  return resolved;
}

/** Ensure `child` resolves inside `root` (path traversal guard for static file serving). */
export function isInside(root: string, child: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function parsePort(v: unknown): number {
  const n = toNonNegInt(v, 'port', 65535);
  if (n < 1024) throw new ValidationError('port must be between 1024 and 65535');
  return n;
}
