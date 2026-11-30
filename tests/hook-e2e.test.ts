import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runHook, runHookAsync, runCli, tempDir, transcriptLines } from './helpers';

describe('hook process (dist/hook.mjs) end to end', () => {
  let env: Record<string, string>;
  let work: string;
  beforeEach(() => {
    env = { TOKENSTOCK_HOME: tempDir() };
    work = tempDir();
  });

  it('records usage on Stop and the CLI sees it', () => {
    const t = path.join(work, 'sess.jsonl');
    fs.writeFileSync(t, transcriptLines([{ id: 'e2e1', sessionId: 'sess', output: 4321 }]));
    const r = runHook('Stop', { session_id: 'sess', transcript_path: t, cwd: work, hook_event_name: 'Stop' }, env);
    expect(r.code).toBe(0);
    expect(r.out).toBe('');
    expect(runCli(['balance'], env).out).toMatch(/4,321/);
  });

  it('blocks a duplicate read across separate hook processes (real Claude Code flow)', () => {
    runCli(['stock'], env);
    const f = path.join(work, 'a.txt');
    fs.writeFileSync(f, 'hello\n'.repeat(100));
    const input = { session_id: 'sess', cwd: work, tool_name: 'Read', tool_input: { file_path: f } };
    expect(runHook('PreToolUse', input, env).out).toBe('');
    runHook('PostToolUse', input, env);
    const deny = JSON.parse(runHook('PreToolUse', input, env).out);
    expect(deny.hookSpecificOutput).toMatchObject({ hookEventName: 'PreToolUse', permissionDecision: 'deny' });
    expect(runHook('PreToolUse', input, env).out).toBe(''); // retry allowed
  });

  it('fails open on garbage input and unknown events', () => {
    expect(runHook('Stop', '{{{not json', env)).toMatchObject({ code: 0, out: '' });
    expect(runHook('NotAnEvent', {}, env)).toMatchObject({ code: 0, out: '' });
    expect(runHook('PreToolUse', { tool_name: 'Read', tool_input: { file_path: 42 } }, env)).toMatchObject({ code: 0, out: '' });
  });

  it('fails open when the data directory is unusable', () => {
    const bad = path.join(tempDir(), 'file-not-dir');
    fs.writeFileSync(bad, 'x');
    const r = runHook('Stop', { session_id: 's' }, { TOKENSTOCK_HOME: bad });
    expect(r).toMatchObject({ code: 0, out: '' });
  });

  it('emits SessionStart guidance as documented JSON', () => {
    runCli(['stock'], env);
    const r = runHook('SessionStart', { session_id: 's', source: 'startup', cwd: work }, env);
    const j = JSON.parse(r.out);
    expect(j.hookSpecificOutput.hookEventName).toBe('SessionStart');
    expect(j.hookSpecificOutput.additionalContext).toMatch(/TokenStock conservation mode is ON/);
  });

  it('measures its own overhead', async () => {
    await runHookAsync('Stop', { session_id: 's' }, env);
    expect(runCli(['doctor'], env).out).toMatch(/Hook overhead \(7d\)\s+Stop avg/);
  });
});
