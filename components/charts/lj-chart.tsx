'use client';
import { useMemo, useRef, useState } from 'react';
import { CartesianGrid, ComposedChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronLeft, ChevronRight, Download, Maximize2, Minimize2, Printer, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { LJEvent, LJPoint } from '@/lib/qc/series';
import { exportPng, printChart } from '@/lib/chart-export';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

export interface LJSeries { key: string; label: string; color: string; symbol: string; points: LJPoint[] }
interface Props {
  title: string; subtitle?: string; series: LJSeries[]; events?: LJEvent[]; mode: 'z' | 'value';
  mean?: number; sd?: number; unit?: string | null; decimals?: number; from: number; to: number;
  height?: number; compact?: boolean; onPointClick?: (p: LJPoint) => void; selectedId?: string | null;
}

const STATUS_COLOR = { ok: '#16A34A', warning: '#F59E0B', reject: '#DC2626', missing: '#94A3B8', qualitative: '#2563EB' } as const;
const STATUS_LABEL = { ok: 'Conforme', warning: 'Avertissement', reject: 'Rejet', missing: 'Contrôle manquant', qualitative: 'Qualitatif' } as const;
const EVENT_LETTER: Record<LJEvent['kind'], string> = { calibration: 'C', maintenance: 'M', reagent_lot: 'L', corrective: 'A', target: 'T' };

/** Marqueur : la forme encode le niveau (multiniveau) ou le statut (niveau unique) ; le statut est aussi porté par la couleur et un libellé. */
function Marker({ cx, cy, p, color, symbol, single, selected, size }: { cx: number; cy: number; p: LJPoint; color: string; symbol: string; single: boolean; selected: boolean; size: number }) {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  const r = size;
  const stat = STATUS_COLOR[p.status];
  const fill = p.status === 'missing' ? 'none' : single ? stat : p.status === 'ok' || p.status === 'qualitative' ? color : stat;
  const stroke = p.status === 'missing' ? STATUS_COLOR.missing : single ? '#fff' : p.status === 'ok' ? '#fff' : stat;
  const shape = single ? (p.status === 'reject' ? 'cross' : p.status === 'warning' ? 'triangle' : 'circle') : symbol;
  const common = { fill, stroke, strokeWidth: p.status === 'missing' ? 1.5 : 1.2, opacity: p.excluded ? 0.45 : 1 };
  let el;
  switch (shape) {
    case 'square': el = <rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} {...common} />; break;
    case 'diamond': el = <polygon points={`${cx},${cy - r * 1.3} ${cx + r * 1.3},${cy} ${cx},${cy + r * 1.3} ${cx - r * 1.3},${cy}`} {...common} />; break;
    case 'triangle': el = <polygon points={`${cx},${cy - r * 1.35} ${cx + r * 1.25},${cy + r} ${cx - r * 1.25},${cy + r}`} {...common} />; break;
    case 'cross': el = <path d={`M${cx - r},${cy - r}L${cx + r},${cy + r}M${cx + r},${cy - r}L${cx - r},${cy + r}`} stroke={single ? stat : fill} strokeWidth={2.6} opacity={common.opacity} />; break;
    case 'star': el = <polygon points={Array.from({ length: 10 }, (_, i) => { const a = (Math.PI / 5) * i - Math.PI / 2, rr = i % 2 ? r * 0.55 : r * 1.4; return `${cx + rr * Math.cos(a)},${cy + rr * Math.sin(a)}`; }).join(' ')} {...common} />; break;
    case 'wye': el = <path d={`M${cx},${cy}L${cx},${cy + r * 1.3}M${cx},${cy}L${cx - r * 1.1},${cy - r * 0.8}M${cx},${cy}L${cx + r * 1.1},${cy - r * 0.8}`} stroke={fill} strokeWidth={2.4} />; break;
    default: el = <circle cx={cx} cy={cy} r={r} {...common} />;
  }
  return (
    <g style={{ cursor: 'pointer' }}>
      {p.repeat && <circle cx={cx} cy={cy} r={r + 3.5} fill="none" stroke={color} strokeDasharray="2 2" />}
      {!single && p.status === 'reject' && <circle cx={cx} cy={cy} r={r + 3} fill="none" stroke={STATUS_COLOR.reject} strokeWidth={1.5} />}
      {selected && <circle cx={cx} cy={cy} r={r + 6} fill="none" stroke="#102A43" strokeWidth={1.5} />}
      {el}
    </g>
  );
}

export function LJChart({ title, subtitle, series, events = [], mode, mean, sd, unit, decimals = 2, from, to, height = 340, compact, onPointClick, selectedId }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [domain, setDomain] = useState<[number, number] | null>(null);
  const [full, setFull] = useState(false);
  const single = series.length === 1;
  const xd = useMemo<[number, number]>(() => domain ?? [from, to], [domain, from, to]);
  const all = series.flatMap((s) => s.points).filter((p) => p.status !== 'missing');
  const toZ = (y: number) => (mode === 'z' ? y : sd ? (y - (mean ?? 0)) / sd : 0);
  // Échelle adaptative : les points au-delà de ±3 ET restent entièrement visibles.
  const limit = Math.max(3.6, ...all.map((p) => Math.abs(toZ(p.y)) + 0.4));
  const yz = (z: number) => (mode === 'z' ? z : (mean ?? 0) + z * (sd ?? 1));
  const yDomain: [number, number] = [yz(-limit), yz(limit)];
  const missingY = yz(-limit + 0.15);
  const pts = useMemo(() => series.map((s) => ({ ...s, points: s.points.map((p) => (p.status === 'missing' ? { ...p, y: missingY } : p)).filter((p) => p.t >= xd[0] && p.t <= xd[1]) })), [series, xd, missingY]);
  const span = xd[1] - xd[0];
  const zoom = (f: number) => { const c = (xd[0] + xd[1]) / 2, h = Math.max(86400000, (span * f) / 2); setDomain([Math.max(from, c - h), Math.min(to, c + h)]); };
  const pan = (dir: number) => { const d = span * 0.4 * dir; let a = xd[0] + d, b = xd[1] + d; if (a < from) { b += from - a; a = from; } if (b > to) { a -= b - to; b = to; } setDomain([Math.max(from, a), b]); };
  const fmtY = (v: number) => (mode === 'z' ? v.toFixed(1) : v.toFixed(Math.min(decimals, 3)));
  const sdLine = (k: number, color: string, dash?: string) => <ReferenceLine key={k} y={yz(k)} stroke={color} strokeDasharray={dash} strokeWidth={k === 0 ? 1.6 : 1.1}
    label={compact ? undefined : { value: k === 0 ? (mode === 'z' ? 'Moy.' : `Moy. ${fmtY(yz(0))}`) : `${k > 0 ? '+' : '−'}${Math.abs(k)} ET`, position: 'right', fontSize: 10, fill: color }} />;
  const toggleFull = async () => {
    if (!document.fullscreenElement) { await box.current?.requestFullscreen?.(); setFull(true); } else { await document.exitFullscreen(); setFull(false); }
  };
  const fileBase = title.replace(/[^\p{L}\p{N}]+/gu, '_');

  return (
    <div ref={box} className={cn('relative', full && 'overflow-auto bg-[var(--surface)] p-6')}>
      {!compact && (
        <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {single ? (['ok', 'warning', 'reject', 'missing'] as const).map((s) => (
              <span key={s} className="inline-flex items-center gap-1"><svg width="14" height="14"><Marker cx={7} cy={7} p={{ status: s } as LJPoint} color="#2563EB" symbol="circle" single selected={false} size={4} /></svg>{STATUS_LABEL[s]}</span>
            )) : series.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1"><svg width="14" height="14"><Marker cx={7} cy={7} p={{ status: 'ok' } as LJPoint} color={s.color} symbol={s.symbol} single={false} selected={false} size={4} /></svg>{s.label}</span>
            ))}
            <span className="inline-flex items-center gap-1 text-medical"><span className="inline-block h-3 border-l-2 border-dashed border-medical" />Événement</span>
            <span className="text-muted">◌ répétition · contour rouge = rejet</span>
          </div>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" onClick={() => pan(-1)} aria-label="Période précédente"><ChevronLeft /></Button>
            <Button size="icon" variant="ghost" onClick={() => zoom(0.5)} aria-label="Zoom avant"><ZoomIn /></Button>
            <Button size="icon" variant="ghost" onClick={() => zoom(2)} aria-label="Zoom arrière"><ZoomOut /></Button>
            <Button size="icon" variant="ghost" onClick={() => pan(1)} aria-label="Période suivante"><ChevronRight /></Button>
            <Button size="icon" variant="ghost" onClick={() => setDomain(null)} aria-label="Réinitialiser le zoom"><RotateCcw /></Button>
            <Button size="icon" variant="ghost" onClick={() => box.current && exportPng(box.current, `${title}${subtitle ? ' — ' + subtitle : ''}`, `${fileBase}.png`)} aria-label="Exporter en PNG"><Download /></Button>
            <Button size="icon" variant="ghost" onClick={() => box.current && printChart(box.current, title, subtitle)} aria-label="Imprimer ou exporter en PDF"><Printer /></Button>
            <Button size="icon" variant="ghost" onClick={toggleFull} aria-label="Plein écran">{full ? <Minimize2 /> : <Maximize2 />}</Button>
          </div>
        </div>
      )}
      <div style={{ height: full ? 'calc(100vh - 120px)' : height }} role="img" aria-label={`Carte de Levey-Jennings ${title}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart margin={{ top: 8, right: compact ? 8 : 48, bottom: 4, left: compact ? -18 : 0 }}>
            <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
            <ReferenceArea y1={yz(-1)} y2={yz(1)} fill="#16A34A" fillOpacity={0.04} />
            <XAxis type="number" dataKey="t" domain={xd} scale="time" allowDataOverflow tick={{ fontSize: compact ? 9 : 11, fill: 'var(--chart-axis)' }}
              tickFormatter={(t: number) => new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} tickCount={compact ? 4 : 8} />
            <YAxis type="number" dataKey="y" domain={yDomain} allowDataOverflow tick={{ fontSize: compact ? 9 : 11, fill: 'var(--chart-axis)' }} tickFormatter={fmtY}
              ticks={[-3, -2, -1, 0, 1, 2, 3].map(yz)} width={compact ? 46 : 60} />
            {sdLine(3, '#DC2626')}{sdLine(-3, '#DC2626')}{sdLine(2, '#F59E0B', '6 3')}{sdLine(-2, '#F59E0B', '6 3')}{sdLine(1, '#94A3B8', '2 4')}{sdLine(-1, '#94A3B8', '2 4')}{sdLine(0, '#102A43')}
            {events.filter((e) => e.t >= xd[0] && e.t <= xd[1]).map((e, i) => (
              <ReferenceLine key={`ev${i}`} x={e.t} stroke="#2563EB" strokeDasharray="4 3" strokeOpacity={0.8}
                label={{ value: EVENT_LETTER[e.kind], position: 'top', fontSize: 10, fill: '#2563EB' }} />
            ))}
            <Tooltip cursor={false} isAnimationActive={false} content={({ active, payload }) => {
              const p = active && payload?.[0]?.payload as LJPoint | undefined;
              if (!p) return null;
              return (
                <div className="surface max-w-72 rounded-lg px-3 py-2 text-xs shadow-lg">
                  <div className="font-semibold">{p.levelLabel}</div>
                  <div className="text-muted">{new Date(p.t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}{p.runCode && ` · série ${p.runCode}`}</div>
                  {p.status !== 'missing' ? <>
                    <div className="mt-1">Valeur : <b>{p.value ?? p.qualitative ?? '—'}</b> {unit ?? ''} · Z = <b>{p.z?.toFixed(2) ?? '—'}</b></div>
                    <div style={{ color: STATUS_COLOR[p.status] }} className="font-medium">{STATUS_LABEL[p.status]}{p.rules.length ? ` — ${p.rules.join(', ')}` : ''}</div>
                    {p.repeat && <div>Contrôle répété</div>}{p.excluded && <div>Exclu des statistiques</div>}{p.comment && <div className="italic">« {p.comment} »</div>}
                  </> : <div className="mt-1 text-slate-500">Contrôle non réalisé</div>}
                </div>
              );
            }} />
            {pts.map((s) => (
              <Scatter key={s.key} name={s.label} data={s.points.filter((p) => p.status !== 'missing')} line={{ stroke: s.color, strokeWidth: single ? 1.3 : 1.6, strokeOpacity: 0.75 }}
                isAnimationActive={false} onClick={(d: unknown) => { const pl = (d as { payload?: LJPoint })?.payload; if (pl && onPointClick) onPointClick(pl); }}
                shape={(props: unknown) => { const { cx, cy, payload } = props as { cx: number; cy: number; payload: LJPoint };
                  return <Marker cx={cx} cy={cy} p={payload} color={s.color} symbol={s.symbol} single={single} selected={payload.id === selectedId} size={compact ? 3 : 4.2} />; }} />
            ))}
            {pts.map((s) => (
              <Scatter key={`${s.key}-m`} data={s.points.filter((p) => p.status === 'missing')} isAnimationActive={false}
                shape={(props: unknown) => { const { cx, cy, payload } = props as { cx: number; cy: number; payload: LJPoint };
                  return <Marker cx={cx} cy={cy} p={payload} color={s.color} symbol="circle" single selected={false} size={compact ? 2.5 : 3.5} />; }} />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {!compact && events.length > 0 && <div className="text-muted mt-1 text-xs">C : calibration · M : maintenance · L : changement de lot de réactif · A : action corrective · T : nouvelle cible</div>}
    </div>
  );
}
