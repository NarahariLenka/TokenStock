import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { handleHook } from '../src/hooks/handler';
import { openStore } from '../src/storage/index';
import { DEFAULT_CONFIG, Config, loadConfig } from '../src/core/config';
import type { Store } from '../src/storage/store';
import { transcriptLines, tempDir, useTempHome } from './helpers';

const cfg = (over: Partial<Config> = {}): Config => ({ ...JSON.parse(JSON.stringify(DEFAULT_CONFIG)), onboarded: true, ...over });

describe('hook handler', () => {
  let store: Store;
  let work: string;
  let file: string;
  beforeEach(() => {
    useTempHome();
    store = openStore();
    work = tempDir();
    file = path.join(work, 'src.ts');
    fs.writeFileSync(file, 'export const x = 1;\n'.repeat(200));
  });

  const read = (config: Config, extra: Record<string, unknown> = {}, agent?: string) => {
    const base = { session_id: 'sess', cwd: work, tool_name: 'Read', tool_input: { file_path: file, ...extra }, agent_id: agent };
    const pre = handleHook('PreToolUse', base, { store, config });
    if (!pre) handleHook('PostToolUse', base, { store, config });
    return pre;
  };

  it('blocks an identical re-read of an unchanged file once, then allows the retry', () => {
    const c = cfg({ mode: 'stock' });
    expect(read(c)).toBeNull(); // first read allowed + recorded
    const second = read(c);
    expect(second?.hookSpecificOutput?.permissionDecision).toBe('deny');
    expect(second?.hookSpecificOutput?.permissionDecisionReason).toMatch(/unchanged/);
    expect(read(c)).toBeNull(); // safety valve: identical retry allowed
    const ev = store.listEvents();
    const blocked = ev.find((e) => e.kind === 'duplicate_read_blocked')!;
    const allowed = ev.find((e) => e.kind === 'duplicate_read_allowed')!;
    expect(blocked.estSaved).toBeGreaterThan(0);
    expect(allowed.estSaved).toBe(-blocked.estSaved);
  });

  it('allows re-reads after the file changes, for different ranges, and for other agents', () => {
    const c = cfg({ mode: 'stock' });
    read(c);
    expect(read(c, { offset: 10, limit: 5 })).toBeNull();
    expect(read(c, {}, 'subagent-1')).toBeNull();
    fs.appendFileSync(file, 'export const y = 2;\n');
    expect(read(c)).toBeNull();
  });

  it('does nothing in unstock mode or when readGuard is off', () => {
    for (const c of [cfg({ mode: 'unstock' }), cfg({ mode: 'stock', readGuard: false })]) {
      read(c);
      expect(read(c)).toBeNull();
    }
    expect(store.listEvents({ kinds: ['duplicate_read_blocked'] })).toHaveLength(0);
  });

  it('clears the read cache on compaction so content can be re-read', () => {
    const c = cfg({ mode: 'stock' });
    read(c);
    handleHook('PreCompact', { session_id: 'sess', trigger: 'auto' }, { store, config: c });
    expect(read(c)).toBeNull();
  });

  it('injects mode guidance and onboarding at session start', () => {
    useTempHome();
    const s = openStore();
    const out = handleHook('SessionStart', { session_id: 'n', source: 'startup', cwd: work }, { store: s, config: { ...cfg({ mode: 'stock' }), onboarded: false } });
    expect(out?.hookSpecificOutput?.additionalContext).toMatch(/conservation mode is ON/);
    expect(out?.systemMessage).toMatch(/TokenStock is installed/);
    expect(loadConfig().onboarded).toBe(true);
    const none = handleHook('SessionStart', { session_id: 'n2', source: 'startup', cwd: work }, { store: s, config: cfg({ mode: 'unstock' }) });
    expect(none).toBeNull();
    s.close();
  });

  it('reports the working-set checkpoint at the next session start', () => {
    const c = cfg({ mode: 'stock' });
    read(c);
    const out = handleHook('SessionStart', { session_id: 'next', source: 'startup', cwd: work }, { store, config: c });
    expect(out?.hookSpecificOutput?.additionalContext).toMatch(/src\.ts/);
  });

  it('ingests the transcript on Stop and warns once per budget threshold', () => {
    const t = path.join(tempDir(), 'sess.jsonl');
    fs.writeFileSync(t, transcriptLines([{ id: 'a', sessionId: 'sess', input: 0, output: 900, cacheCreation: 0, cacheRead: 0 }]));
    const c = cfg({ mode: 'unstock', budgets: { daily: 1000, weekly: null, monthly: null } });
    handleHook('Stop', { session_id: 'sess', transcript_path: t }, { store, config: c });
    expect(store.listUsage()).toHaveLength(1);
    const first = handleHook('UserPromptSubmit', { session_id: 'sess', transcript_path: t, prompt: 'hi' }, { store, config: c });
    expect(first?.systemMessage).toMatch(/90% of your daily token budget/);
    expect(handleHook('UserPromptSubmit', { session_id: 'sess', transcript_path: t, prompt: 'hi' }, { store, config: c })).toBeNull();
  });

  it('warns about large context in stock mode only', () => {
    const t = path.join(tempDir(), 'sess.jsonl');
    fs.writeFileSync(t, transcriptLines([{ id: 'big', sessionId: 'sess', input: 5, cacheCreation: 10_000, cacheRead: 150_000 }]));
    const off = handleHook('UserPromptSubmit', { session_id: 'sess', transcript_path: t, prompt: 'x' }, { store, config: cfg({ mode: 'unstock' }) });
    expect(off).toBeNull();
    const on = handleHook('UserPromptSubmit', { session_id: 'sess', transcript_path: t, prompt: 'x' }, { store, config: cfg({ mode: 'stock' }) });
    expect(on?.systemMessage).toMatch(/context is ~160\.0k tokens \(80%/);
  });

  it('adds a brief hint for simple prompts in auto mode but not for complex ones', () => {
    const c = cfg({ mode: 'auto' });
    const simple = handleHook('UserPromptSubmit', { session_id: 's', prompt: 'what is this?' }, { store, config: c });
    expect(simple?.hookSpecificOutput?.additionalContext).toMatch(/simple task/);
    const complex = handleHook('UserPromptSubmit', { session_id: 's', prompt: 'Refactor the authentication architecture across the entire codebase and implement integration tests for the migration, then audit security and performance of src/a.ts src/b.ts src/c.ts' }, { store, config: c });
    expect(complex).toBeNull();
  });

  it('flags large Bash output and records repeated commands without blocking', () => {
    const c = cfg({ mode: 'stock', largeOutputChars: 1000 });
    const input = { session_id: 's', tool_name: 'Bash', tool_input: { command: 'npm test' }, tool_response: { stdout: 'x'.repeat(5000), stderr: '' } };
    const out = handleHook('PostToolUse', input, { store, config: c });
    expect(out?.hookSpecificOutput?.additionalContext).toMatch(/1,250 tokens/);
    handleHook('PostToolUse', input, { store, config: c });
    expect(store.listEvents({ kinds: ['repeat_command'] })).toHaveLength(1);
  });
});
