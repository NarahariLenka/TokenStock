/** Operating modes. `unstock` = tracking only, no optional optimizations. */
export type Mode = 'stock' | 'auto' | 'unstock';
export const MODES: readonly Mode[] = ['stock', 'auto', 'unstock'] as const;

/** One observed assistant API response, as recorded by Claude Code in a transcript. */
export interface UsageRecord {
  messageId: string;
  sessionId: string;
  agentId: string;
  projectHash: string;
  projectName: string;
  model: string;
  ts: number; // epoch ms
  day: string; // local YYYY-MM-DD
  input: number;
  output: number;
  cacheCreation: number;
  cacheRead: number;
  mode: Mode;
}

export type EventKind =
  | 'mode_change'
  | 'duplicate_read_blocked'
  | 'duplicate_read_allowed'
  | 'large_output'
  | 'repeat_command'
  | 'context_warning'
  | 'budget_warning'
  | 'compaction'
  | 'guidance_injected'
  | 'session_start'
  | 'session_end'
  | 'reset'
  | 'import';

/**
 * Optimization / lifecycle event. `estSaved` is an ESTIMATE (never observed usage);
 * `overheadTokens` is an estimate of tokens TokenStock itself added to the context.
 * `detail` never contains file contents or prompt text.
 */
export interface LedgerEvent {
  id?: number;
  ts: number;
  day: string;
  sessionId: string;
  kind: EventKind;
  mode: Mode;
  estSaved: number;
  overheadTokens: number;
  detail: Record<string, unknown>;
}

export interface ReadCacheEntry {
  sessionId: string;
  agentId: string;
  key: string;
  fp: string;
  deniedFp: string | null;
  estTokens: number;
  ts: number;
}

export interface PerfSample {
  ts: number;
  event: string;
  ms: number;
}

export interface WorkingSetEntry {
  projectHash: string;
  relPath: string;
  ts: number;
}

export interface Totals {
  input: number;
  output: number;
  cacheCreation: number;
  cacheRead: number;
  total: number;
  messages: number;
}
