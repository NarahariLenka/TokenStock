import type { Summary } from '../../src/ledger/types';

export interface ConfigView {
  mode: 'stock' | 'auto' | 'unstock';
  budgets: { daily: number | null; weekly: number | null; monthly: number | null };
  budgetMetric: 'total' | 'excludeCacheRead';
  verbosity: 'concise' | 'normal';
  contextWindow: number;
  contextWarnPct: number;
  readGuard: boolean;
  largeOutputChars: number;
  workingSet: boolean;
  showProjectNames: boolean;
  simulator: { enabled: boolean; dailyAllowance: number; maxBank: number; expiryDays: number };
}

export interface Payload { summary: Summary; config: ConfigView; demo: boolean; }

const token = () => document.querySelector<HTMLMetaElement>('meta[name="tokenstock-token"]')?.content ?? '';
export const isDemo = () => document.querySelector<HTMLMetaElement>('meta[name="tokenstock-demo"]')?.content === '1';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'X-TokenStock-Token': token(), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}

export const api = {
  summary: (days: number) => call<Payload>(`/api/summary?days=${days}`),
  setMode: (mode: ConfigView['mode']) => call('/api/mode', { method: 'POST', body: JSON.stringify({ mode }) }),
  setBudget: (period: 'daily' | 'weekly' | 'monthly', amount: string | null) => call('/api/budget', { method: 'POST', body: JSON.stringify({ period, amount }) }),
  setConfig: (key: string, value: unknown) => call('/api/config', { method: 'POST', body: JSON.stringify({ key, value }) }),
  exportUrl: (format: 'json' | 'csv') => `/api/export?format=${format}&token=${encodeURIComponent(token())}`,
};
