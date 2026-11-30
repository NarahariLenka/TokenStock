import crypto from 'node:crypto';
import path from 'node:path';

/** Stable, privacy-preserving project identity: a hash of the normalized path + its folder name. */
export function projectIdentity(cwd: string | undefined | null): { hash: string; name: string } {
  if (!cwd || typeof cwd !== 'string') return { hash: 'unknown', name: 'unknown' };
  let norm = path.resolve(cwd);
  if (process.platform === 'win32') norm = norm.toLowerCase();
  norm = norm.replace(/[\\/]+$/, '');
  const hash = crypto.createHash('sha256').update(norm).digest('hex').slice(0, 16);
  const name = (path.basename(norm) || norm).slice(0, 80).replace(/[^\w.\- ]/g, '_');
  return { hash, name };
}
