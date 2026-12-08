'use client';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, CardBody, CardHeader, Empty, Notice, PageHeader, Table } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { ScopeFilters, defaultScope, periodRange, type Scope } from '@/components/filters';
import { useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { performance, sigmaLabel, sigmaTone, type LevelStatsRow } from '@/lib/qc/performance';
import { fmt } from '@/lib/qc/stats';

export default function PerformancesPage() {
  const { ref } = useApp();
  const L = useLookups();
  const [scope, setScope] = useState<Scope>({ ...defaultScope, days: 90 });
  const { from, to } = periodRange(scope);
  const { data } = useLiveQuery(async () => {
    const { data: d, error } = await supabaseBrowser().rpc('level_stats', { p_from: from.toISOString(), p_to: to.toISOString() });
    if (error) throw new Error(error.message); return (d ?? []) as LevelStatsRow[];
  }, [from.toDateString(), to.toDateString()]);
  const perf = useMemo(() => (data ?? []).map((s) => { const l = L.levels.get(s.control_level_id); if (!l || l.kind !== 'quantitative') return null;
    if ((scope.unitId && L.instruments.get(l.instrument_id)?.unit_id !== scope.unitId) || (scope.instrumentId && l.instrument_id !== scope.instrumentId) || (scope.parameterId && l.parameter_id !== scope.parameterId)) return null;
    return performance(l, s, L.currentTarget(l.id), ref.objectives.find((o) => o.control_level_id === l.id)); }).filter((p): p is NonNullable<typeof p> => !!p)
    .sort((a, b) => (b.sigma ?? -99) - (a.sigma ?? -99)), [data, L, ref.objectives, scope]);
  const chart = perf.filter((p) => p.sigma !== null).map((p) => ({ name: L.levelLabel(p.level.id), sigma: +Number(p.sigma).toFixed(2) }));
  return (
    <div>
      <PageHeader title="Performances analytiques" description="Biais, erreur totale estimée et métrique Sigma. Calculés uniquement lorsque TEa et référence sont documentées." />
      <Notice className="mb-4"><b>Méthode.</b> Biais relatif = 100 × (moyenne observée − référence) / référence, la référence étant une valeur documentée (Administration › Objectifs) ou, à défaut, une cible de groupe interlaboratoires — jamais la simple moyenne cible du CQI établie par le laboratoire (présentée à part comme « écart à la cible »). Erreur totale estimée = |biais %| + 1,65 × CV %. Sigma = (TEa % − |biais %|) / CV %. La source de chaque TEa doit être renseignée par le laboratoire.</Notice>
      <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><ScopeFilters value={scope} onChange={setScope} /></CardBody></Card>
      <Card className="mb-4"><CardHeader title="Classement Sigma" /><CardBody className="h-80">{chart.length ? <ResponsiveContainer><BarChart data={chart} margin={{ bottom: 60 }}><CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="name" angle={-35} textAnchor="end" interval={0} tick={{ fontSize: 10, fill: 'var(--chart-axis)' }} /><YAxis tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)' }} />
        <ReferenceLine y={6} stroke="#16A34A" strokeDasharray="4 3" /><ReferenceLine y={3} stroke="#DC2626" strokeDasharray="4 3" />
        <Bar dataKey="sigma" name="Sigma">{chart.map((c, i) => <Cell key={i} fill={c.sigma >= 6 ? '#16A34A' : c.sigma >= 4 ? '#2563EB' : c.sigma >= 3 ? '#F59E0B' : '#DC2626'} />)}</Bar></BarChart></ResponsiveContainer> : <Empty>Aucun Sigma calculable : renseigner la TEa (avec sa source) et une valeur de référence pour les niveaux concernés.</Empty>}</CardBody></Card>
      <Card><Table><thead><tr><th>Niveau</th><th>Automate</th><th className="text-right">n</th><th className="text-right">CV %</th><th className="text-right">Écart à la cible CQI %</th><th>Référence (source)</th><th className="text-right">Biais %</th><th className="text-right">ET estimée %</th><th className="text-right">TEa % (source)</th><th className="text-right">Sigma</th></tr></thead>
        <tbody>{perf.map((p) => <tr key={p.level.id}><td className="font-medium">{L.levelLabel(p.level.id)}</td><td className="text-muted">{L.instruments.get(p.level.instrument_id)?.name}</td><td className="text-right tabular">{p.stats.n}</td>
          <td className="text-right tabular">{p.cvExceeded ? <Badge tone="warn">▲ {fmt(Number(p.stats.cv))}</Badge> : fmt(p.stats.cv === null ? null : Number(p.stats.cv))}</td><td className="text-right tabular">{fmt(p.deviationFromTargetPct)}</td>
          <td className="text-xs">{p.reference !== null ? <>{p.reference} <span className="text-muted">({p.referenceSource})</span></> : <span className="text-muted">non définie</span>}</td>
          <td className="text-right tabular">{fmt(p.biasPct)}</td><td className="text-right tabular">{fmt(p.te)}</td>
          <td className="text-right text-xs">{p.objective?.tea_percent ? <>{p.objective.tea_percent} <span className="text-muted">({p.objective.tea_source || 'source non renseignée'})</span></> : <span className="text-muted">—</span>}</td>
          <td className="text-right" title={p.sigmaReason}><Badge tone={sigmaTone(p.sigma)}>{p.sigma === null ? '—' : `${fmt(p.sigma, 1)} · ${sigmaLabel(p.sigma)}`}</Badge></td></tr>)}</tbody></Table></Card>
    </div>
  );
}
