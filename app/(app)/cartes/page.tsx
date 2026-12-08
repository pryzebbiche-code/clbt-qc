'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { LineChart } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, Empty, Field, PageHeader, Select, Table, Tabs } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { ScopeFilters, defaultScope, periodRange, type Scope } from '@/components/filters';
import { LJChart, type LJSeries } from '@/components/charts/lj-chart';
import { useLiveQuery } from '@/lib/hooks';
import { buildPoints, loadEvents, loadResults, missingDays, reagentLotChanges, LEVEL_COLORS, LEVEL_SYMBOLS, type LJEvent, type LJPoint } from '@/lib/qc/series';
import { describe, fmt } from '@/lib/qc/stats';
import { SOURCE_LABEL } from '@/lib/types';
import { fmtDate } from '@/lib/utils';

export default function CartesPage() {
  const { ref } = useApp();
  const L = useLookups();
  const [scope, setScope] = useState<Scope>(defaultScope);
  const [levelId, setLevelId] = useState('');
  const [view, setView] = useState<'single' | 'multi'>('single');
  const [yMode, setYMode] = useState<'value' | 'z'>('value');
  const [selected, setSelected] = useState<LJPoint | null>(null);
  const { from, to } = periodRange(scope);
  const levels = useMemo(() => ref.levels.filter((l) => l.active && l.kind === 'quantitative' && (!scope.instrumentId || l.instrument_id === scope.instrumentId) && (!scope.parameterId || l.parameter_id === scope.parameterId)
    && (!scope.unitId || L.instruments.get(l.instrument_id)?.unit_id === scope.unitId)), [ref.levels, scope, L.instruments]);
  const level = L.levels.get(levelId) ?? levels[0];
  const ctxLevels = useMemo(() => (level ? ref.levels.filter((l) => l.parameter_id === level.parameter_id && l.instrument_id === level.instrument_id && l.kind === 'quantitative' && l.active) : []), [ref.levels, level]);
  const shown = view === 'multi' ? ctxLevels : level ? [level] : [];
  const { data, loading, error, updatedAt } = useLiveQuery(async () => {
    if (!shown.length) return { rows: [], events: [] as LJEvent[] };
    const [rows, ev] = await Promise.all([loadResults(shown.map((l) => l.id), from, to), loadEvents([shown[0].instrument_id], [shown[0].parameter_id], from, to)]);
    return { rows, events: ev as LJEvent[] };
  }, [shown.map((l) => l.id).join(','), from.toDateString(), to.toDateString()], { tables: ['qc_results'], intervalMs: 300000 });

  const target = level ? L.currentTarget(level.id) : undefined;
  const mode = view === 'multi' ? 'z' : yMode;
  const series: LJSeries[] = shown.map((l, i) => {
    const pts = buildPoints(data?.rows ?? [], l.id, L.levelLabel(l.id), mode);
    const miss = l.frequency === 'daily' ? missingDays(pts, from, to, l.id, L.levelLabel(l.id), 0) : [];
    return { key: l.id, label: `${l.level_code}${l.level_name && l.level_name !== l.level_code ? ' · ' + l.level_name : ''}`, color: LEVEL_COLORS[i % LEVEL_COLORS.length], symbol: LEVEL_SYMBOLS[i % LEVEL_SYMBOLS.length], points: [...pts, ...miss] };
  });
  const targetEvents: LJEvent[] = shown.flatMap((l) => ref.targets.filter((t) => t.control_level_id === l.id && t.status !== 'draft' && Date.parse(t.effective_from) >= from.getTime()).map((t) => ({ t: Date.parse(t.effective_from), kind: 'target' as const, label: `Cible v${t.version}` })));
  const events = [...(data?.events ?? []), ...targetEvents, ...reagentLotChanges(series.flatMap((s) => s.points), (id) => ref.reagentLots.find((r) => r.id === id)?.lot_number ?? '?')];
  const values = (data?.rows ?? []).filter((r) => level && r.control_level_id === level.id && !r.excluded_from_stats && r.value !== null).map((r) => Number(r.value));
  const st = describe(values);
  const param = level ? L.parameters.get(level.parameter_id) : undefined;
  const lot = level ? L.lots.get(level.control_lot_id) : undefined;

  return (
    <div>
      <PageHeader title="Cartes de Levey-Jennings" description="Cartes interactives par niveau ou multiniveau (échelle standardisée en Z-scores)." />
      <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <ScopeFilters value={scope} onChange={(s) => { setScope(s); setLevelId(''); setSelected(null); }} />
        <Field label="Niveau">
          <Select value={level?.id ?? ''} onChange={(e) => { setLevelId(e.target.value); setSelected(null); }}>
            {!levels.length && <option value="">Aucun niveau configuré</option>}
            {levels.map((l) => <option key={l.id} value={l.id}>{L.levelLabel(l.id)} — {L.instruments.get(l.instrument_id)?.name} — lot {L.lots.get(l.control_lot_id)?.lot_number}</option>)}
          </Select>
        </Field>
      </CardBody></Card>
      {!level ? <Empty>Aucun niveau quantitatif configuré pour cette sélection. <Link className="text-medical underline" href="/administration">Configurer les niveaux</Link></Empty> : (
        <Card>
          <CardHeader icon={<LineChart className="size-5" />} title={`${param?.name} — ${view === 'multi' ? 'tous niveaux' : level.level_code}`}
            description={<>{L.instruments.get(level.instrument_id)?.name} · lot {lot?.lot_number} · {target ? <>cible v{target.version} : {fmt(Number(target.mean), param?.decimals ?? 2)} ± {fmt(Number(target.sd), param?.decimals ?? 2)} {param?.measure_unit} ({SOURCE_LABEL[target.source]})</> : <span className="text-bad">aucune cible approuvée</span>}{updatedAt && ` · actualisé à ${updatedAt.toLocaleTimeString('fr-FR')}`}</>}
            actions={<>
              <Tabs value={view} onChange={(v) => { setView(v); setSelected(null); }} items={[{ value: 'single', label: 'Niveau' }, { value: 'multi', label: `Multiniveau (${ctxLevels.length})` }]} />
              {view === 'single' && <Tabs value={yMode} onChange={setYMode} items={[{ value: 'value', label: 'Valeurs' }, { value: 'z', label: 'Z-scores' }]} />}
            </>} />
          <CardBody>
            {error && <p className="text-bad text-sm">{error}</p>}
            {loading && !data ? <div className="text-muted h-80 animate-pulse rounded-lg bg-mist dark:bg-white/5" /> :
              <LJChart title={`${param?.name} ${view === 'multi' ? 'multiniveau' : level.level_code}`} subtitle={`${L.instruments.get(level.instrument_id)?.name} — ${fmtDate(from)} au ${fmtDate(to)}`}
                series={series} events={events} mode={mode} mean={target ? Number(target.mean) : undefined} sd={target ? Number(target.sd) : undefined} unit={param?.measure_unit}
                decimals={param?.decimals} from={from.getTime()} to={to.getTime()} onPointClick={setSelected} selectedId={selected?.id} height={380} />}
            {mode === 'value' && target && Date.parse(target.effective_from) > from.getTime() && <p className="text-muted mt-2 text-xs">Les limites affichées correspondent à la cible en vigueur (v{target.version}) ; les statuts des points antérieurs ont été évalués avec la cible alors en vigueur. Utiliser le mode Z-scores pour une lecture homogène.</p>}
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-semibold">Statistiques observées ({level.level_code}, hors exclusions)</h3>
                <Table><tbody>
                  {[['Effectif', st.n], ['Moyenne', fmt(st.mean, param?.decimals ?? 2)], ['Écart-type (n−1)', fmt(st.sd, param?.decimals ?? 2)], ['CV (%)', fmt(st.cv)], ['Médiane', fmt(st.median, param?.decimals ?? 2)], ['Min – Max', `${fmt(st.min, param?.decimals ?? 2)} – ${fmt(st.max, param?.decimals ?? 2)}`]].map(([k, v]) => <tr key={String(k)}><td className="text-muted">{k}</td><td className="tabular text-right font-medium">{v}</td></tr>)}
                </tbody></Table>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Détail du point sélectionné</h3>
                {!selected ? <Empty>Cliquer sur un point de la carte.</Empty> : (
                  <Table><tbody>
                    <tr><td className="text-muted">Niveau</td><td>{selected.levelLabel}</td></tr>
                    <tr><td className="text-muted">Date / série</td><td>{fmtDate(new Date(selected.t), true)} · {selected.runCode || '—'}</td></tr>
                    <tr><td className="text-muted">Valeur / Z</td><td className="tabular">{selected.value ?? '—'} {param?.measure_unit} · Z = {selected.z?.toFixed(2) ?? '—'}</td></tr>
                    <tr><td className="text-muted">Statut</td><td>{selected.status === 'reject' ? <Badge tone="bad">✕ Rejet</Badge> : selected.status === 'warning' ? <Badge tone="warn">▲ Avertissement</Badge> : selected.status === 'missing' ? <Badge tone="missing">○ Manquant</Badge> : <Badge tone="ok">● Conforme</Badge>} {selected.rules.join(', ')}</td></tr>
                    <tr><td className="text-muted">Indicateurs</td><td>{[selected.repeat && 'répétition', selected.excluded && 'exclu des statistiques'].filter(Boolean).join(', ') || '—'}</td></tr>
                    <tr><td className="text-muted">Commentaire</td><td>{selected.comment || '—'}</td></tr>
                  </tbody></Table>
                )}
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
