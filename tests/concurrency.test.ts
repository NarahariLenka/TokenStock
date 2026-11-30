import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runHookAsync, runCli, tempDir, transcriptLines } from './helpers';

/**
 * Several Claude Code sessions (and Stop / SubagentStop / UserPromptSubmit hooks)
 * can ingest at the same moment. Totals must be exact: no lost writes, no duplicates.
 */
describe.each(['sqlite', 'jsonl'])('concurrent ingestion (%s backend)', (backend) => {
  it('8 parallel hook processes over the same transcripts produce exact totals', async () => {
    const env = { TOKENSTOCK_HOME: tempDir(), TOKENSTOCK_BACKEND: backend };
    const work = tempDir();
    const files = [0, 1].map((i) => {
      const f = path.join(work, `sess${i}.jsonl`);
      const msgs = Array.from({ length: 150 }, (_, k) => ({ id: `m${i}_${k}`, sessionId: `sess${i}`, input: 1, output: 10, cacheCreation: 0, cacheRead: 0, lines: 2 }));
      fs.writeFileSync(f, transcriptLines(msgs));
      return f;
    });
    const jobs = Array.from({ length: 8 }, (_, k) => runHookAsync(k % 2 ? 'Stop' : 'UserPromptSubmit', { session_id: `sess${k % 2}`, transcript_path: files[k % 2], prompt: 'x' }, env));
    const res = await Promise.all(jobs);
    expect(res.every((r) => r.code === 0)).toBe(true);
    const out = runCli(['export', '--format', 'json', '--out', 'c.json'], env);
    expect(out.code).toBe(0);
    const data = JSON.parse(fs.readFileSync(path.join(env.TOKENSTOCK_HOME, 'exports', 'c.json'), 'utf8'));
    expect(data.usage).toHaveLength(300);
    expect(new Set(data.usage.map((u: any) => u.messageId)).size).toBe(300);
    expect(data.summary.lifetime.output).toBe(3000);
  }, 60000);
});
