import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const HASH_LIMIT = 2 * 1024 * 1024;

export interface Fingerprint {
  fp: string;
  size: number;
}

/**
 * Content fingerprint used for change detection: size + mtime, plus a SHA-1 of
 * the content for files up to 2 MB (catches same-size edits with preserved mtime).
 * Returns null for anything that is not a readable regular file.
 */
export function fingerprintFile(file: string): Fingerprint | null {
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return null;
    let h = '';
    if (st.size <= HASH_LIMIT) h = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 20);
    return { fp: `${st.size}:${Math.floor(st.mtimeMs)}:${h}`, size: st.size };
  } catch {
    return null;
  }
}

/** Normalized absolute path used as a cache key (case-insensitive on Windows/macOS defaults). */
export function normalizePath(file: string, cwd?: string): string {
  const abs = path.resolve(cwd && !path.isAbsolute(file) ? path.join(cwd, file) : file);
  return process.platform === 'win32' || process.platform === 'darwin' ? abs.toLowerCase() : abs;
}

/** Rough token estimate: ≈ 4 characters per token (conservative for code/English). */
export function estimateTokens(chars: number): number {
  return Math.max(0, Math.ceil(chars / 4));
}

/** Estimate tokens for a Read of `file` with optional line window (Claude Code reads ≤ 2000 lines by default). */
export function estimateReadTokens(file: string, size: number, offset?: number, limit?: number): number {
  const DEFAULT_LINES = 2000;
  if (size <= 0) return 0;
  try {
    if (size > HASH_LIMIT * 4) return estimateTokens(Math.min(size, DEFAULT_LINES * 80));
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split('\n');
    const start = Math.max(0, (offset ?? 1) - 1);
    const count = limit ?? DEFAULT_LINES;
    const slice = lines.slice(start, start + count);
    // Claude Code prefixes each line with its number (~7 chars).
    return estimateTokens(slice.reduce((a, l) => a + Math.min(l.length, 2000) + 7, 0));
  } catch {
    return estimateTokens(size);
  }
}
