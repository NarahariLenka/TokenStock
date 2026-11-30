import type { Mode } from '../core/types';
import { updateConfig } from '../core/config';
import { withStore } from '../storage/index';
import { localDay } from '../core/time';

/** Persist a mode change (config + history used to attribute usage to modes). */
export function setMode(mode: Mode, via: 'cli' | 'dashboard' = 'cli'): { previous: Mode; mode: Mode } {
  let previous: Mode = 'unstock';
  updateConfig((c) => { previous = c.mode; c.mode = mode; });
  const ts = Date.now();
  withStore((s) => {
    s.addModeChange(ts, mode);
    s.addEvent({ ts, day: localDay(ts), sessionId: 'cli', kind: 'mode_change', mode, estSaved: 0, overheadTokens: 0, detail: { from: previous, via } });
  });
  return { previous, mode };
}
