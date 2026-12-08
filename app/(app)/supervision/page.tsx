'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, Maximize2, MonitorDot, RefreshCw, Save, Star, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, Empty, Field, Input, Modal, PageHeader, Select, Tabs } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { PeriodSelect, periodRange, type Scope } from '@/components/filters';
import { LJChart, type LJSeries } from '@/components/charts/lj-chart';
import { useLiveQuery } from '@/lib/hooks';
import { buildPoints, loadEvents, loadResults, missingDays, LEVEL_COLORS, LEVEL_SYMBOLS, type LJEvent, type ResultRow } from '@/lib/qc/series';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { ControlLevel } from '@/lib/types';
import { cn } from '@/lib/utils';

type Mode = 'individual' | 'multilevel' | 'perlevel';
interface ViewConfig { mode: Mode; grid: number; customCols: number; unitId: string; instrumentId: string; lotId: string; parameterIds: string[]; levelCodes: string[]; status: 'all' | 'alert' | 'reject'; sort: 'severity' | 'name' | 'manual'; order: string[]; refresh: number; scope: Scope }
const GRIDS = [1, 2, 4, 6, 9, 12, 16, 0];
const COLS: Record<number, number> = { 1: 1, 2: 2, 4: 2, 6: 3, 9: 3, 12: 4, 16: 4 };
const initial: ViewConfig = { mode: 'multilevel', grid: 6, customCols: 3, unitId: '', instrumentId: '', lotId: '', parameterIds: [], levelCodes: [], status: 'all', sort: 'severity', order: [], refresh: 60, scope: { unitId: '', instrumentId: '', parameterId: '', days: 30, customFrom: '', customTo: '' } };
interface SavedView { id: string; name: string; config: ViewConfig; is_default: boolean }

export default function SupervisionPage() {
  const { ref, session } = useApp();
  const L = useLookups();
  const [cfg, setCfg] = useState<ViewConfig>(initial);
  const [enlarged, setEnlarged] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [viewName, setViewName] = useState('');
  const wall = useRef<HTMLDivElement>(null);
  const { from, to } = periodRange(cfg.scope);
  const set = (p: Partial<ViewConfig>) => setCfg((c) => ({ ...c, ...p }));

  // Vues favorites
  const views = useLiveQuery(async () => (await supabaseBrowser().from('saved_views').select('id,name,config,is_default').eq('page', 'monitoring').order('name')).data as SavedView[] ?? [], []);
  useEffect(() => { const d = views.data?.find((v) => v.is_default); if (d) setCfg({ ...initial, ...d.config }); }, [views.data]);
  const saveView = async () => {
    if (!viewName.trim()) return;
    await supabaseBrowser().from('saved_views').upsert({ user_id: session.id, page: 'monitoring', name: viewName.trim(), config: cfg }, { onConflict: 'user_id,page,name' });
    setViewName(''); void views.reload();
  };

  const levels = useMemo(() => ref.levels.filter((l) => {
    const instr = L.instruments.get(l.instrument_id);
    return l.active && l.kind === 'quantitative' && ['active', 'evaluation'].includes(L.lots.get(l.control_lot_id)?.status ?? '')
      && (!cfg.unitId || instr?.unit_id === cfg.unitId) && (!cfg.instrumentId || l.instrument_id === cfg.instrumentId) && (!cfg.lotId || l.control_lot_id === cfg.lotId)
      && (!cfg.parameterIds.length || cfg.parameterIds.includes(l.parameter_id)) && (!cfg.levelCodes.length || cfg.levelCodes.includes(l.level_code));
  }), [ref.levels, cfg, L]);

  const { data, loading, reload, updatedAt } = useLiveQuery(async () => {
    const [rows, events] = await Promise.all([loadResults(levels.map((l) => l.id), from, to), loadEvents([...new Set(levels.map((l) => l.instrument_id))], [...new Set(levels.map((l) => l.parameter_id))], from, to)]);
    return { rows, events };
  }, [levels.map((l) => l.id).join(','), from.toDateString(), to.toDateString()], { tables: ['qc_results'], intervalMs: cfg.refresh ? cfg.refresh * 1000 : undefined });

  // Cartes : une par niveau (individuel / par niveau) ou une par paramètre+automate (multiniveau)
  const cards = useMemo(() => {
    const rows = data?.rows ?? [];
    const groups = new Map<string, ControlLevel[]>();
    for (const l of levels) {
      const k = cfg.mode === 'multilevel' ? `${l.parameter_id}|${l.instrument_id}|${L.lots.get(l.control_lot_id)?.status}` : l.id;
      groups.set(k, [...(groups.get(k) ?? []), l]);
    }
    const list = [...groups.entries()].map(([key, lv]) => {
      lv.sort((a, b) => a.level_order - b.level_order);
      const mine = rows.filter((r) => lv.some((l) => l.id === r.control_level_id));
      const last = lv.map((l) => [...mine].reverse().find((r) => r.control_level_id === l.id)).filter(Boolean) as ResultRow[];
      const rejects = mine.filter((r) => r.evaluation_status === 'reject').length;
      const warns = mine.filter((r) => r.evaluation_status === 'warning').length;
      const lastBad = last.some((r) => r.evaluation_status === 'reject'), lastWarn = last.some((r) => r.evaluation_status === 'warning');
      const severity = (lastBad ? 1000 : 0) + (lastWarn ? 100 : 0) + rejects * 5 + warns;
      const p = L.parameters.get(lv[0].parameter_id);
      return { key, levels: lv, name: `${p?.name ?? ''} — ${L.instruments.get(lv[0].instrument_id)?.name ?? ''}`, rejects, warns, lastBad, lastWarn, severity };
    }).filter((c) => cfg.status === 'all' || (cfg.status === 'reject' ? c.lastBad || c.rejects > 0 : c.lastBad || c.lastWarn));
    if (cfg.sort === 'severity') list.sort((a, b) => b.severity - a.severity || a.name.localeCompare(b.name));
    else if (cfg.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => (cfg.order.indexOf(a.key) + 1 || 1e9) - (cfg.order.indexOf(b.key) + 1 || 1e9));
    return list;
  }, [data, levels, cfg, L]);
  const limit = cfg.grid || cards.length;
  const shown = cards.slice(0, limit);
  const cols = cfg.grid ? COLS[cfg.grid] : cfg.customCols;

  const seriesFor = (lv: ControlLevel[]): LJSeries[] => lv.map((l, i) => {
    const pts = buildPoints(data?.rows ?? [], l.id, L.levelLabel(l.id), 'z');
    return { key: l.id, label: l.level_code, color: LEVEL_COLORS[i % LEVEL_COLORS.length], symbol: LEVEL_SYMBOLS[i % LEVEL_SYMBOLS.length], points: [...pts, ...(l.frequency === 'daily' ? missingDays(pts, from, to, l.id, L.levelLabel(l.id), 0) : [])] };
  });
  const eventsFor = (lv: ControlLevel[]): LJEvent[] => (data?.events ?? []).filter((e) => e.instrumentId === lv[0].instrument_id && (!e.parameterId || e.parameterId === lv[0].parameter_id));
  const onDrop = (target: string) => {
    if (!drag || drag === target) return;
    const order = cards.map((c) => c.key); const a = order.indexOf(drag), b = order.indexOf(target);
    order.splice(b, 0, order.splice(a, 1)[0]); set({ order, sort: 'manual' }); setDrag(null);
  };
  const paramsAvail = useMemo(() => [...new Set(ref.levels.filter((l) => (!cfg.instrumentId || l.instrument_id === cfg.instrumentId) && (!cfg.unitId || L.instruments.get(l.instrument_id)?.unit_id === cfg.unitId)).map((l) => l.parameter_id))].map((id) => L.parameters.get(id)!).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)), [ref.levels, cfg.instrumentId, cfg.unitId, L]);
  const codesAvail = [...new Set(ref.levels.map((l) => l.level_code))].sort();
  const enlargedCard = cards.find((c) => c.key === enlarged);

  return (
    <div>
      <PageHeader title="QC Monitoring Center" description={<>Supervision simultanée multiparamètres et multiniveaux · échelle Z-score · {updatedAt ? `actualisé à ${updatedAt.toLocaleTimeString('fr-FR')}` : 'chargement…'}</>}
        actions={<>
          <Button variant="secondary" onClick={() => void reload()}><RefreshCw className={cn(loading && 'animate-spin')} />Actualiser</Button>
          <Button onClick={() => wall.current?.requestFullscreen?.()}><Maximize2 />Mode supervision plein écran</Button>
        </>} />
      <Card className="mb-4"><CardBody className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Mode"><Tabs value={cfg.mode} onChange={(mode) => set({ mode, ...(mode === 'individual' ? { grid: 1 } : {}) })} items={[{ value: 'multilevel', label: 'Multiniveau' }, { value: 'individual', label: 'Individuel' }, { value: 'perlevel', label: 'Une carte / niveau' }]} /></Field>
          <Field label="Grille"><Select value={cfg.grid} onChange={(e) => set({ grid: Number(e.target.value) })}>{GRIDS.map((g) => <option key={g} value={g}>{g ? `${g} carte${g > 1 ? 's' : ''}` : 'Personnalisée (toutes)'}</option>)}</Select></Field>
          {cfg.grid === 0 && <Field label="Colonnes"><Input type="number" min={1} max={8} value={cfg.customCols} onChange={(e) => set({ customCols: Math.max(1, Math.min(8, Number(e.target.value))) })} /></Field>}
          <Field label="Unité"><Select value={cfg.unitId} onChange={(e) => set({ unitId: e.target.value, instrumentId: '', parameterIds: [] })}><option value="">Toutes</option>{ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          <Field label="Automate"><Select value={cfg.instrumentId} onChange={(e) => set({ instrumentId: e.target.value, parameterIds: [] })}><option value="">Tous</option>{ref.instruments.filter((i) => !cfg.unitId || i.unit_id === cfg.unitId).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select></Field>
          <Field label="Lot de contrôle"><Select value={cfg.lotId} onChange={(e) => set({ lotId: e.target.value })}><option value="">Tous</option>{ref.lots.filter((l) => l.status !== 'retired').map((l) => <option key={l.id} value={l.id}>{L.materials.get(l.material_id)?.name} · {l.lot_number}</option>)}</Select></Field>
          <PeriodSelect value={cfg.scope} onChange={(scope) => set({ scope })} />
          <Field label="Statut"><Select value={cfg.status} onChange={(e) => set({ status: e.target.value as ViewConfig['status'] })}><option value="all">Tous</option><option value="alert">En alerte (dernier contrôle)</option><option value="reject">Non conformes</option></Select></Field>
          <Field label="Tri"><Select value={cfg.sort} onChange={(e) => set({ sort: e.target.value as ViewConfig['sort'] })}><option value="severity">Gravité</option><option value="name">Nom</option><option value="manual">Manuel (glisser-déposer)</option></Select></Field>
          <Field label="Actualisation auto"><Select value={cfg.refresh} onChange={(e) => set({ refresh: Number(e.target.value) })}><option value={0}>Temps réel seul</option><option value={30}>30 s</option><option value={60}>1 min</option><option value={300}>5 min</option></Select></Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Paramètres :</span>
          <button className={cn('rounded-full border px-2.5 py-0.5', !cfg.parameterIds.length ? 'border-medical bg-sky text-medical dark:bg-white/10' : 'border-app')} onClick={() => set({ parameterIds: [] })}>Tous</button>
          {paramsAvail.map((p) => { const on = cfg.parameterIds.includes(p.id); return <button key={p.id} className={cn('rounded-full border px-2.5 py-0.5', on ? 'border-medical bg-sky text-medical dark:bg-white/10' : 'border-app')} onClick={() => set({ parameterIds: on ? cfg.parameterIds.filter((x) => x !== p.id) : [...cfg.parameterIds, p.id] })}>{p.name}</button>; })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Niveaux :</span>
          {codesAvail.map((c) => { const on = cfg.levelCodes.includes(c); return <button key={c} className={cn('rounded-full border px-2.5 py-0.5', on ? 'border-medical bg-sky text-medical dark:bg-white/10' : 'border-app')} onClick={() => set({ levelCodes: on ? cfg.levelCodes.filter((x) => x !== c) : [...cfg.levelCodes, c] })}>{c}</button>; })}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {(views.data ?? []).map((v) => <span key={v.id} className="inline-flex items-center gap-1 rounded-full border border-app px-2 py-0.5">
              <button onClick={() => setCfg({ ...initial, ...v.config })}>{v.is_default && <Star className="inline size-3 fill-amber-400 text-amber-400" />} {v.name}</button>
              <button aria-label={`Définir ${v.name} par défaut`} title="Vue par défaut" onClick={async () => { const sb = supabaseBrowser(); await sb.from('saved_views').update({ is_default: false }).eq('page', 'monitoring').eq('user_id', session.id); await sb.from('saved_views').update({ is_default: true }).eq('id', v.id); void views.reload(); }}><Star className="size-3" /></button>
              <button aria-label={`Supprimer ${v.name}`} onClick={async () => { await supabaseBrowser().from('saved_views').delete().eq('id', v.id); void views.reload(); }}><Trash2 className="size-3" /></button>
            </span>)}
            <Input className="h-8 w-40" placeholder="Nom de la vue" value={viewName} onChange={(e) => setViewName(e.target.value)} />
            <Button size="sm" variant="secondary" onClick={saveView} disabled={!viewName.trim()}><Save />Enregistrer la vue</Button>
          </span>
        </div>
      </CardBody></Card>

      <div ref={wall} className="rounded-xl [&:fullscreen]:overflow-auto [&:fullscreen]:bg-[var(--bg)] [&:fullscreen]:p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <MonitorDot className="size-4 text-medical" /><b>{shown.length}</b> carte(s) affichée(s){cards.length > shown.length && ` sur ${cards.length}`} · période synchronisée sur toutes les cartes
          <Badge tone="bad">✕ {cards.filter((c) => c.lastBad).length} en rejet</Badge><Badge tone="warn">▲ {cards.filter((c) => c.lastWarn && !c.lastBad).length} en avertissement</Badge>
        </div>
        {!levels.length ? <Empty>Aucun niveau quantitatif actif ne correspond aux filtres.</Empty> : (
          <div className="grid gap-3 max-sm:!grid-cols-1 landscape:max-md:!grid-cols-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {shown.map((c) => (
              <div key={c.key} draggable onDragStart={() => setDrag(c.key)} onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(c.key)}
                className={cn('surface rounded-xl p-3 transition', c.lastBad ? 'ring-2 ring-bad/60' : c.lastWarn ? 'ring-2 ring-warn/60' : '', drag === c.key && 'opacity-50')}>
                <div className="mb-1 flex items-start gap-2">
                  <GripVertical className="text-muted mt-0.5 size-4 shrink-0 cursor-grab" aria-label="Déplacer" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setEnlarged(c.key)} title="Agrandir">
                    <div className="truncate text-sm font-semibold">{c.name}</div>
                    <div className="text-muted truncate text-xs">{c.levels.map((l) => l.level_code).join(' · ')} · lot {L.lots.get(c.levels[0].control_lot_id)?.lot_number}{L.lots.get(c.levels[0].control_lot_id)?.status === 'evaluation' && ' (évaluation)'}</div>
                  </button>
                  {c.lastBad ? <Badge tone="bad">✕ Rejet</Badge> : c.lastWarn ? <Badge tone="warn">▲</Badge> : <Badge tone="ok">●</Badge>}
                </div>
                <LJChart compact title={c.name} series={seriesFor(c.levels)} events={eventsFor(c.levels)} mode="z" from={from.getTime()} to={to.getTime()} height={cols >= 4 ? 170 : cols === 3 ? 200 : 260} />
                <div className="text-muted mt-1 flex gap-3 text-xs"><span>{c.rejects} rejet(s)</span><span>{c.warns} avert.</span></div>
              </div>
            ))}
          </div>
        )}
      </div>
      <Modal wide open={!!enlargedCard} onClose={() => setEnlarged(null)} title={enlargedCard?.name ?? ''}>
        {enlargedCard && <LJChart title={enlargedCard.name} subtitle="Supervision" series={seriesFor(enlargedCard.levels)} events={eventsFor(enlargedCard.levels)} mode="z" from={from.getTime()} to={to.getTime()} height={440} />}
      </Modal>
    </div>
  );
}
