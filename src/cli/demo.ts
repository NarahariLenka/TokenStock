import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import type { UsageRecord, Mode } from '../core/types';
import { localDay } from '../core/time';
import { openStore } from '../storage/index';
import { saveConfig, DEFAULT_CONFIG } from '../core/config';

/**
 * SYNTHETIC demo dataset for screenshots and UI development. It is written to a
 * separate TOKENSTOCK_HOME (never your real ledger), every project is named
 * `demo-*`, and the dashboard shows a "Demo data" banner while it is in use.
 */
export function demoHome(): string {
  return path.join(os.tmpdir(), 'tokenstock-demo');
}

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function generateDemo(home = demoHome(), days = 75, now = Date.now()): string {
  fs.rmSync(home, { recursive: true, force: true });
  process.env.TOKENSTOCK_HOME = home;
  const cfg = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  cfg.mode = 'auto';
  cfg.onboarded = true;
  cfg.budgets = { daily: 2_500_000, weekly: 14_000_000, monthly: 50_000_000 };
  cfg.simulator = { enabled: true, dailyAllowance: 1_500_000, maxBank: 8_000_000, expiryDays: 14 };
  saveConfig(cfg);
  const store = openStore();
  const r = rng(42);
  const projects = [['demo-api', 'a1b2c3d4e5f60718'], ['demo-web', 'b2c3d4e5f6071829'], ['demo-cli', 'c3d4e5f60718293a']];
  const models = ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'];
  const today0 = new Date(now); today0.setHours(0, 0, 0, 0);
  const startTs = today0.getTime() - (days - 1) * 86400_000;
  const switchTs = now - 30 * 86400_000;
  store.addModeChange(startTs - 1000, 'unstock');
  store.addModeChange(switchTs, 'stock');
  store.addModeChange(now - 9 * 86400_000, 'auto');
  const modeAt = (ts: number): Mode => (ts < switchTs ? 'unstock' : ts < now - 9 * 86400_000 ? 'stock' : 'auto');
  const rows: UsageRecord[] = [];
  let n = 0;
  for (let d = 0; d < days; d++) {
    const dayTs = startTs + d * 86400_000;
    const dow = new Date(dayTs).getDay();
    const isToday = d === days - 1;
    if (!isToday && r() < (dow === 0 || dow === 6 ? 0.55 : 0.12)) continue; // inactive day
    const sessions = 1 + Math.floor(r() * 3);
    for (let s = 0; s < sessions; s++) {
      const p = projects[Math.floor(r() * projects.length)];
      const sid = `demo-session-${d}-${s}`;
      const turns = 8 + Math.floor(r() * 30);
      let ctx = 12_000;
      for (let t = 0; t < turns; t++) {
        const ts = Math.min(now - (turns - t) * 1000, dayTs + (8 + s * 3) * 3600_000 + t * 90_000);
        const mode = modeAt(ts);
        const model = models[r() < 0.6 ? 0 : r() < 0.7 ? 1 : 2];
        const growth = 1500 + r() * (mode === 'unstock' ? 6000 : 4200);
        ctx = Math.min(180_000, ctx + growth);
        const created = Math.round(growth);
        rows.push({
          messageId: `msg_demo_${n++}`, sessionId: sid, agentId: r() < 0.12 ? 'agent-demo' : 'main', projectHash: p[1], projectName: p[0], model,
          ts, day: localDay(ts), input: 3 + Math.floor(r() * 40), output: Math.round((mode === 'unstock' ? 900 : 620) + r() * 1400),
          cacheCreation: created, cacheRead: Math.round(ctx - created), mode,
        });
        if (mode !== 'unstock' && r() < 0.05) {
          const tokens = Math.round(800 + r() * 5000);
          store.addEvent({ ts, day: localDay(ts), sessionId: sid, kind: 'duplicate_read_blocked', mode, estSaved: tokens, overheadTokens: 70, detail: { tokens, ext: '.ts' } });
          if (r() < 0.15) store.addEvent({ ts: ts + 5000, day: localDay(ts), sessionId: sid, kind: 'duplicate_read_allowed', mode, estSaved: -tokens, overheadTokens: 0, detail: { tokens } });
        }
        if (mode !== 'unstock' && r() < 0.02) store.addEvent({ ts, day: localDay(ts), sessionId: sid, kind: 'large_output', mode, estSaved: 0, overheadTokens: 45, detail: { tokens: 9000 } });
      }
      store.addEvent({ ts: dayTs + (9 + s * 3) * 3600_000, day: localDay(dayTs), sessionId: sid, kind: 'session_start', mode: modeAt(dayTs), estSaved: 0, overheadTokens: modeAt(dayTs) === 'unstock' ? 0 : 190, detail: { source: 'startup' } });
    }
  }
  store.upsertUsage(rows);
  for (let i = 0; i < 400; i++) store.addPerf({ ts: now - i * 60_000, event: ['PreToolUse', 'PostToolUse', 'Stop', 'UserPromptSubmit'][i % 4], ms: 40 + r() * 60 });
  store.close();
  return home;
}
