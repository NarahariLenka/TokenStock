import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const sab = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms: number) {
  Atomics.wait(sab, 0, 0, ms);
}

function readOwner(lockDir: string): string | null {
  try { return fs.readFileSync(path.join(lockDir, 'owner'), 'utf8'); } catch { return null; }
}

/**
 * Cross-process lock using atomic `mkdir` (Windows, macOS, Linux, network drives).
 *
 * - Each holder writes a unique owner token; release only removes a lock whose
 *   token still matches, so a holder can never delete someone else's lock.
 * - A stale lock (crashed holder, older than `staleMs`) is broken by atomically
 *   renaming it to a unique name first, so two waiters cannot both break it and
 *   then delete each other's fresh lock.
 */
export function withLock<T>(lockDir: string, fn: () => T, timeoutMs = 10_000, staleMs = 30_000): T {
  const token = `${process.pid}:${crypto.randomBytes(8).toString('hex')}`;
  const start = Date.now();
  for (;;) {
    try {
      fs.mkdirSync(lockDir);
      fs.writeFileSync(path.join(lockDir, 'owner'), token);
      break;
    } catch (err: any) {
      if (err?.code !== 'EEXIST') throw err;
      try {
        const st = fs.statSync(lockDir);
        const ownerAge = (() => { try { return Date.now() - fs.statSync(path.join(lockDir, 'owner')).mtimeMs; } catch { return Date.now() - st.mtimeMs; } })();
        if (ownerAge > staleMs) {
          const grave = `${lockDir}.stale-${token.replace(':', '-')}`;
          fs.renameSync(lockDir, grave); // atomic: only one breaker can win
          fs.rmSync(grave, { recursive: true, force: true });
          continue;
        }
      } catch { /* lock vanished or another process broke it: retry */ }
      if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for lock ${lockDir}`);
      sleepSync(15 + Math.floor(Math.random() * 25));
    }
  }
  try {
    return fn();
  } finally {
    try {
      if (readOwner(lockDir) === token) fs.rmSync(lockDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  }
}
