import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { openStore } from '../src/storage/index';
import { ingestSession, parseUsageLines } from '../src/tracker/transcript';
import { handleHook } from '../src/hooks/handler';
import { DEFAULT_CONFIG, Config } from '../src/core/config';
import { resolveOutputPath, ValidationError } from '../src/security/validate';
import { withLock } from '../src/storage/lock';
import { JsonlStore } from '../src/storage/jsonl';
import { ROOT, tempDir, transcriptLines, useTempHome, runCli } from './helpers';

const cfg = (over: Partial<Config> = {}): Config => ({ ...JSON.parse(JSON.stringify(DEFAULT_CONFIG)), onboarded: true, ...over });

describe('regressions from the v1.0.0 independent review', () => {
  beforeEach(() => useTempHome());

  it('reset does not resurrect already-counted usage from current transcripts', () => {
    const t = path.join(tempDir(), 's.jsonl');
    fs.writeFileSync(t, transcriptLines([{ id: 'a', sessionId: 's' }]));
    const s = openStore();
    ingestSession(s, { transcriptPath: t, sessionId: 's' });
    s.addModeChange(1, 'stock');
    s.resetAll();
    ingestSession(s, { transcriptPath: t, sessionId: 's' });
    expect(s.listUsage()).toHaveLength(0);
    expect(s.modeHistory().map((m) => m.mode)).toEqual(['stock']);
    fs.appendFileSync(t, transcriptLines([{ id: 'b', sessionId: 's' }]));
    ingestSession(s, { transcriptPath: t, sessionId: 's' });
    expect(s.listUsage().map((r) => r.messageId)).toEqual(['b']);
    s.close();
  });

  it('skips lines without a timestamp when no fallback time is known', () => {
    const line = JSON.stringify({ type: 'assistant', message: { id: 'x', model: 'm', usage: { output_tokens: 5 } } });
    expect(parseUsageLines(line, { modeAt: () => 'unstock' })).toHaveLength(0);
    expect(parseUsageLines(line, { modeAt: () => 'unstock', fallbackTs: 1000 })[0].ts).toBe(1000);
  });

  it('confines every export path to the exports directory (no absolute escapes)', () => {
    const base = tempDir();
    expect(() => resolveOutputPath(base, path.join(tempDir(), 'CLAUDE.md'), 'r.md')).toThrow(ValidationError);
    expect(resolveOutputPath(base, 'sub/r.md', 'r.md')).toBe(path.join(base, 'sub', 'r.md'));
  });

  it('clears the read cache on resume and per-agent on compaction', () => {
    const store = openStore();
    const work = tempDir();
    const f = path.join(work, 'a.ts');
    fs.writeFileSync(f, 'x\n');
    const c = cfg({ mode: 'stock' });
    const read = (agent?: string) => {
      const input = { session_id: 's', cwd: work, tool_name: 'Read', tool_input: { file_path: f }, agent_id: agent };
      const pre = handleHook('PreToolUse', input, { store, config: c });
      if (!pre) handleHook('PostToolUse', input, { store, config: c });
      return pre;
    };
    read();
    handleHook('SessionStart', { session_id: 's', source: 'resume', cwd: work }, { store, config: c });
    expect(read()).toBeNull();
    read('sub-1');
    handleHook('PreCompact', { session_id: 's', agent_id: 'sub-1', trigger: 'auto' }, { store, config: c });
    expect(read('sub-1')).toBeNull();
    store.close();
  });

  it('a lock holder never deletes a lock it does not own', () => {
    const dir = path.join(tempDir(), '.lock');
    withLock(dir, () => {
      fs.writeFileSync(path.join(dir, 'owner'), 'someone-else'); // simulate a stale-break + re-acquire by another process
    });
    expect(fs.existsSync(dir)).toBe(true);
  });

  it('keeps a copy of a corrupt JSONL state file', () => {
    const dir = tempDir();
    const s = new JsonlStore(dir);
    fs.writeFileSync(path.join(dir, 'state.json'), '{ torn');
    s.setMeta('k', 'v');
    expect(fs.readdirSync(dir).some((f) => f.startsWith('state.json.corrupt-'))).toBe(true);
  });

  it('skills never pre-approve arbitrary node commands', () => {
    for (const d of fs.readdirSync(path.join(ROOT, 'skills'))) {
      const text = fs.readFileSync(path.join(ROOT, 'skills', d, 'SKILL.md'), 'utf8');
      expect(text).not.toMatch(/allowed-tools: Bash\(node \*\)/);
      const grant = /allowed-tools: Bash\((.+)\)\n/.exec(text);
      if (grant) expect(text).toContain(`!\`${grant[1]}\``); // grant == exactly the injected command
    }
  });

  it('dashboard --stop refuses to kill a process it did not start', () => {
    const r = runCli(['dashboard', '--stop', '--port', '4999']);
    expect(r.out).toMatch(/No TokenStock dashboard|Refusing/);
  });
});
