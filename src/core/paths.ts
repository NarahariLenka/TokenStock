import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * TokenStock keeps all state in one local directory (default `~/.tokenstock`).
 * It lives outside the plugin install folder so it survives plugin upgrades,
 * restarts and reinstalls. Override with the TOKENSTOCK_HOME env var.
 */
export function homeDir(): string {
  const override = process.env.TOKENSTOCK_HOME;
  if (override && override.trim()) {
    const p = override.trim();
    if (!path.isAbsolute(p)) throw new Error('TOKENSTOCK_HOME must be an absolute path');
    return path.resolve(p);
  }
  return path.join(os.homedir(), '.tokenstock');
}

export const paths = {
  get home() { return homeDir(); },
  get config() { return path.join(homeDir(), 'config.json'); },
  get db() { return path.join(homeDir(), 'ledger.db'); },
  get jsonlDir() { return path.join(homeDir(), 'ledger-jsonl'); },
  get backups() { return path.join(homeDir(), 'backups'); },
  get logs() { return path.join(homeDir(), 'logs'); },
  get exports() { return path.join(homeDir(), 'exports'); },
  get pluginRoot() { return path.join(homeDir(), 'plugin-root.json'); },
  get dashboardPid() { return path.join(homeDir(), 'dashboard.json'); },
  get bin() { return path.join(homeDir(), 'bin'); },
};

export function ensureHome(): string {
  const h = homeDir();
  for (const d of [h, paths.backups, paths.logs, paths.exports]) {
    fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  }
  return h;
}

/** Atomic write: temp file in same directory + rename. Private file permissions. */
export function writeFileAtomic(file: string, data: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, data, { mode: 0o600 });
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    // Windows can transiently refuse a rename when another process has the target open.
    try { fs.copyFileSync(tmp, file); } finally { try { fs.unlinkSync(tmp); } catch { /* ignore */ } }
    if (!fs.existsSync(file)) throw err;
  }
}

/** Append a line to the private error log. Never logs prompts or file contents. */
export function logError(context: string, err: unknown): void {
  try {
    fs.mkdirSync(paths.logs, { recursive: true, mode: 0o700 });
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    const file = path.join(paths.logs, 'errors.log');
    try {
      if (fs.statSync(file).size > 1_000_000) fs.renameSync(file, `${file}.1`);
    } catch { /* no file yet */ }
    fs.appendFileSync(file, `${new Date().toISOString()} [${context}] ${msg.slice(0, 500)}\n`, { mode: 0o600 });
  } catch { /* logging must never throw */ }
}
