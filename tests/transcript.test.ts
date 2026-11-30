import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseUsageLines, ingestFile, ingestSession, modeLookup } from '../src/tracker/transcript';
import { openStore } from '../src/storage/index';
import { transcriptLines, tempDir, useTempHome } from './helpers';

const unstock = () => 'unstock' as const;

describe('parseUsageLines', () => {
  it('merges the multiple lines Claude Code writes per message id', () => {
    const recs = parseUsageLines(transcriptLines([{ id: 'msg_1', lines: 3, output: 100 }, { id: 'msg_2' }]), { modeAt: unstock });
    expect(recs).toHaveLength(2);
    expect(recs[0]).toMatchObject({ messageId: 'msg_1', input: 10, output: 100, cacheCreation: 1000, cacheRead: 5000, model: 'claude-sonnet-5-5' });
  });

  it('never keeps prompt or response text', () => {
    const recs = parseUsageLines(transcriptLines([{ id: 'msg_1' }]), { modeAt: unstock });
    expect(JSON.stringify(recs)).not.toMatch(/SECRET/);
  });

  it('skips synthetic, zero-usage, malformed and non-assistant lines', () => {
    const text = [
      '{not json',
      JSON.stringify({ type: 'assistant', message: { id: 'syn', model: '<synthetic>', usage: { input_tokens: 5, output_tokens: 5 } } }),
      JSON.stringify({ type: 'assistant', message: { id: 'zero', model: 'm', usage: { input_tokens: 0, output_tokens: 0 } } }),
      JSON.stringify({ type: 'user', message: { id: 'u', usage: { input_tokens: 5 } } }),
      JSON.stringify({ type: 'assistant', message: { id: 'neg', model: 'm', usage: { input_tokens: -5, output_tokens: 'x', cache_read_input_tokens: 7 } } }),
    ].join('\n');
    const recs = parseUsageLines(text, { modeAt: unstock, fallbackTs: 1 });
    expect(recs.map((r) => r.messageId)).toEqual(['neg']);
    expect(recs[0]).toMatchObject({ input: 0, output: 0, cacheRead: 7 });
  });

  it('attributes the mode active at the message timestamp', () => {
    const at = modeLookup([{ ts: 1000, mode: 'stock' }, { ts: 3000, mode: 'auto' }]);
    expect([at(500), at(1000), at(2500), at(9999)]).toEqual(['unstock', 'stock', 'stock', 'auto']);
  });
});

describe('incremental ingestion', () => {
  beforeEach(() => useTempHome());

  it('ingests only new complete lines and never double counts on re-ingest', () => {
    const dir = tempDir();
    const f = path.join(dir, 's1.jsonl');
    const full = transcriptLines([{ id: 'a' }, { id: 'b' }]);
    const cut = full.lastIndexOf('\n', full.length - 2) + 20; // middle of the last line
    fs.writeFileSync(f, full.slice(0, cut));
    const s = openStore();
    ingestFile(s, f, { sessionId: 's1' });
    expect(s.listUsage().map((r) => r.messageId)).toEqual(['a']);
    fs.writeFileSync(f, full); // line completed
    ingestFile(s, f, { sessionId: 's1' });
    ingestFile(s, f, { sessionId: 's1' });
    expect(s.listUsage().map((r) => r.messageId).sort()).toEqual(['a', 'b']);
    s.close();
  });

  it('rescans safely when a transcript is truncated/rewritten', () => {
    const f = path.join(tempDir(), 's1.jsonl');
    fs.writeFileSync(f, transcriptLines([{ id: 'a' }, { id: 'b' }, { id: 'c' }]));
    const s = openStore();
    ingestFile(s, f, {});
    fs.writeFileSync(f, transcriptLines([{ id: 'a' }]));
    ingestFile(s, f, {});
    expect(s.listUsage()).toHaveLength(3);
    s.close();
  });

  it('picks up subagent transcripts stored next to the session', () => {
    const dir = tempDir();
    const main = path.join(dir, 'sess-1.jsonl');
    fs.writeFileSync(main, transcriptLines([{ id: 'm1', sessionId: 'sess-1' }]));
    fs.mkdirSync(path.join(dir, 'sess-1', 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'sess-1', 'subagents', 'agent-abc.jsonl'), transcriptLines([{ id: 'sub1', sessionId: 'sess-1' }]));
    const s = openStore();
    const r = ingestSession(s, { transcriptPath: main, sessionId: 'sess-1' });
    expect(r.files).toBe(2);
    const sub = s.listUsage().find((x) => x.messageId === 'sub1')!;
    expect(sub.agentId).toBe('abc');
    s.close();
  });

  it('ignores non-jsonl and missing paths', () => {
    const s = openStore();
    expect(ingestFile(s, '/etc/passwd', {})).toEqual({ inserted: 0, updated: 0, bytes: 0 });
    expect(ingestFile(s, path.join(tempDir(), 'missing.jsonl'), {})).toEqual({ inserted: 0, updated: 0, bytes: 0 });
    s.close();
  });
});
