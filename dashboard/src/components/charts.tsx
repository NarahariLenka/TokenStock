import { useMemo, useRef, useState } from 'react';
import { fmtTokens } from '../../../src/core/format';

export interface Series { key: string; label: string; color: string; }

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

const shortDay = (d: string) => {
  const [, m, day] = d.split('-');
  return `${Number(day)} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]}`;
};

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs muted" aria-label="Legend">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/** Stacked daily bars with a per-bar hover tooltip. One y-axis; 2px surface gap between segments. */
export function StackedBars({ rows, series, height = 240, label }: { rows: ({ day: string } & Record<string, number | string>)[]; series: Series[]; height?: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const W = 760, H = height, padL = 52, padR = 8, padT = 10, padB = 26;
  const totals = rows.map((r) => series.reduce((a, s) => a + (Number(r[s.key]) || 0), 0));
  const max = niceMax(Math.max(0, ...totals));
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const step = innerW / Math.max(1, rows.length);
  const bw = Math.max(2, Math.min(28, step * 0.62));
  const y = (v: number) => padT + innerH - (v / max) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelEvery = Math.ceil(rows.length / 8);

  return (
    <div ref={wrap} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} strokeWidth={1} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)" className="num">{fmtTokens(t)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const cx = padL + step * i + step / 2;
          let acc = 0;
          const segs = series.map((s) => {
            const v = Number(r[s.key]) || 0;
            const y0 = y(acc), y1 = y(acc + v);
            acc += v;
            return { s, v, y0, y1 };
          }).filter((g) => g.v > 0);
          return (
            <g key={r.day} opacity={hover === null || hover === i ? 1 : 0.45} style={{ transition: 'opacity .15s' }}>
              {segs.map((g, j) => {
                const top = j === segs.length - 1;
                const h = Math.max(0, g.y0 - g.y1 - (j > 0 ? 2 : 0));
                const yTop = g.y1;
                return top
                  ? <path key={g.s.key} d={roundedTop(cx - bw / 2, yTop, bw, h, Math.min(4, bw / 2, h))} fill={g.s.color} />
                  : <rect key={g.s.key} x={cx - bw / 2} y={yTop} width={bw} height={h} fill={g.s.color} />;
              })}
              {i % labelEvery === 0 && <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--text-3)">{shortDay(r.day)}</text>}
              <rect x={padL + step * i} y={padT} width={step} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && rows[hover] && (
        <div className="pointer-events-none absolute top-2 z-10 rounded-xl border px-3 py-2 text-xs shadow-xl" role="status"
          style={{ left: `${Math.min(70, Math.max(2, ((padL + step * hover + step / 2) / W) * 100 - 10))}%`, background: 'var(--surface)', borderColor: 'var(--border)' }}>
          <div className="mb-1 font-semibold">{rows[hover].day}</div>
          {totals[hover] === 0 && <div className="muted">No recorded activity</div>}
          {series.map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-6">
              <span className="flex items-center gap-1.5 muted"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label}</span>
              <span className="num">{fmtTokens(Number(rows[hover][s.key]) || 0)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-6 border-t pt-1 font-medium" style={{ borderColor: 'var(--border)' }}><span>Total</span><span className="num">{fmtTokens(totals[hover])}</span></div>
        </div>
      )}
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return '';
  r = Math.max(0, r);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/** Single-series area/line with crosshair tooltip (used by the hypothetical simulator). */
export function AreaLine({ points, color, label, valueLabel }: { points: { x: string; y: number }[]; color: string; label: string; valueLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 200, padL = 52, padR = 8, padT = 10, padB = 26;
  const max = niceMax(Math.max(0, ...points.map((p) => p.y)));
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const x = (i: number) => padL + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => padT + innerH - (v / max) * innerH;
  const d = useMemo(() => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.y)}`).join(' '), [points, max]);
  const area = points.length ? `${d} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : '';
  const labelEvery = Math.ceil(points.length / 8);
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - padL) / innerW) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={label} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t * max)} y2={y(t * max)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} />
            <text x={padL - 8} y={y(t * max) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)" className="num">{fmtTokens(t * max)}</text>
          </g>
        ))}
        <path d={area} fill="url(#areaFill)" />
        <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
        {points.map((p, i) => i % labelEvery === 0 && <text key={p.x} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--text-3)">{shortDay(p.x)}</text>)}
        {hover !== null && points[hover] && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke="var(--axis)" strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(points[hover].y)} r={5} fill={color} stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {hover !== null && points[hover] && (
        <div className="pointer-events-none absolute top-2 rounded-xl border px-3 py-2 text-xs shadow-xl" style={{ left: `${Math.min(72, Math.max(2, (x(hover) / W) * 100 - 10))}%`, background: 'var(--surface)', borderColor: 'var(--border)' }}>
          <div className="font-semibold">{points[hover].x}</div>
          <div className="muted">{valueLabel}: <span className="num" style={{ color: 'var(--text-1)' }}>{fmtTokens(points[hover].y)}</span></div>
        </div>
      )}
    </div>
  );
}

/** Ranked horizontal bars with direct value labels (magnitude by entity). */
export function RankBars({ items, color, empty }: { items: { label: string; value: number; sub?: string }[]; color: string; empty: string }) {
  if (!items.length) return <p className="text-sm muted py-6 text-center">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-3">
      {items.map((it) => (
        <li key={it.label} title={`${it.label}: ${fmtTokens(it.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{it.label}</span>
            <span className="num muted shrink-0">{fmtTokens(it.value)}{it.sub ? <span className="faint"> · {it.sub}</span> : null}</span>
          </div>
          <div className="h-2 rounded-full" style={{ background: 'var(--surface-2)' }}>
            <div className="h-2 rounded-full" style={{ width: `${Math.max(1.5, (it.value / max) * 100)}%`, background: color, transition: 'width .5s ease' }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Part-to-whole as a single segmented bar with a legend + values (instead of a pie). */
export function SegmentBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${fmtTokens(p.value)}`).join(', ')}>
        {total === 0 ? <div className="h-full w-full" style={{ background: 'var(--surface-2)' }} /> : parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.label} style={{ width: `${Math.max(0.8, (p.value / total) * 100)}%`, background: p.color }} title={`${p.label}: ${fmtTokens(p.value)}`} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 muted"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} />{p.label}</span>
            <span className="num">{fmtTokens(p.value)} <span className="faint">{total ? `${((p.value / total) * 100).toFixed(1)}%` : ''}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Meter({ pct, label }: { pct: number; label: string }) {
  const color = pct >= 1 ? 'var(--critical)' : pct >= 0.8 ? 'var(--warning)' : 'var(--accent)';
  const state = pct >= 1 ? 'Over budget' : pct >= 0.8 ? 'Near limit' : 'Within budget';
  return (
    <div>
      <div className="h-2.5 rounded-full" style={{ background: 'var(--surface-2)' }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)} aria-label={label}>
        <div className="h-2.5 rounded-full" style={{ width: `${Math.min(100, pct * 100)}%`, background: color, transition: 'width .5s ease' }} />
      </div>
      <div className="mt-1 text-xs muted">{pct >= 0.8 ? '⚠ ' : '✓ '}{state}</div>
    </div>
  );
}
