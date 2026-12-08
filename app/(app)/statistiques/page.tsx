'use client';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend, ReferenceLine } from 'recharts';
import { Download } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Empty, PageHeader, Table } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { ScopeFilters, defaultScope, periodRange, type Scope } from '@/components/filters';
import { useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { loadResults } from '@/lib/qc/series';
import { describe, fmt, rate } from '@/lib/qc/stats';
import { toCsv } from '@/lib/qc/parse';
import { RULE_DEFINITIONS, RULE_CODES } from '@/lib/qc/rules';
import type { LevelStatsRow } from '@/lib/qc/performance';
import { downloadBlob } from '@/lib/utils';

export default function StatsPage() {
  const { ref } = useApp();
  const L = useLookups();
  const [scope, setScope] = useState<Scope>({ ...defaultScope, days: 90 });
  const [sel, setSel] = useState<string | null>(null);
  const { from, to } = periodRange(scope);
  const levels = useMemo(() => ref.levels.filter((l) => l.kind === 'quantitative' && (!scope.unitId || L.instruments.get(l.instrument_id)?.unit_id === scope.unitId) && (!scope.instrumentId || l.instrument_id === scope.instrumentId) && (!scope.parameterId || l.parameter_id === scope.parameterId)), [ref.levels, scope, L]);
  const { data } = useLiveQuery(async () => {
    const sb = supabaseBrowser();
    const [st, vi] = await Promise.all([sb.rpc('level_stats', { p_from: from.toISOString(), p_to: to.toISOString() }),
      sb.from('rule_violations').select('rule_code,severity,result_id,qc_results!inner(control_level_id,measured_at)').gte('qc_results.measured_at', from.toISOString()).lte('qc_results.measured_at', to.toISOString()).range(0, 9999)]);
    if (st.error) throw new Error(st.error.message);
    return { stats: (st.data ?? []) as LevelStatsRow[], viol: (vi.data ?? []) as unknown as { rule_code: string; qc_results: { control_level_id: string } }[] };
  }, [from.toDateString(), to.toDateString()]);
  const ids = new Set(levels.map((l) => l.id));
  const rows = (data?.stats ?? []).filter((s) => ids.has(s.control_level_id));
  const viol = (data?.viol ?? []).filter((v) => ids.has(v.qc_results.control_level_id));
  const total = rows.reduce((a, r) => a + Number(r.n_ok) + Number(r.n_warning) + Number(r.n_reject), 0);
  const level = sel ? L.levels.get(sel) : undefined;
  const evo = useLiveQuery(async () => {
    if (!level) return [];
    const res = await loadResults([level.id], new Date(Date.now() - 365 * 86400000), new Date());
    const by = new Map<string, number[]>();
    for (const r of res) if (r.value !== null && !r.excluded_from_stats) { const k = r.measured_at.slice(0, 7); by.set(k, [...(by.get(k) ?? []), Number(r.value)]); }
    return [...by.entries()].sort().map(([m, v]) => { const d = describe(v); return { mois: m, n: d.n, moyenne: d.mean, cv: d.cv === null ? null : +d.cv.toFixed(2) }; });
  }, [level?.id]);
  const obj = level ? ref.objectives.find((o) => o.control_level_id === level.id) : undefined;
  const exportCsv = () => downloadBlob(new Blob([toCsv([['Paramètre', 'Niveau', 'Automate', 'n', 'Moyenne', 'Médiane', 'ET', 'Variance', 'CV %', 'Min', 'Max', 'Cible', 'ET cible', 'Écart moyen à la cible (Z)', 'Conformité %', 'Rejet %'],
    ...rows.map((r) => { const l = L.levels.get(r.control_level_id)!; const t = L.currentTarget(l.id); const n = Number(r.n_ok) + Number(r.n_warning) + Number(r.n_reject);
      return [L.parameters.get(l.parameter_id)?.name, l.level_code, L.instruments.get(l.instrument_id)?.name, r.n, r.mean, r.median, r.sd, r.sd === null ? null : Number(r.sd) ** 2, r.cv, r.min, r.max, t?.mean, t?.sd, r.mean_z, rate(Number(r.n_ok) + Number(r.n_warning), n), rate(Number(r.n_reject), n)]; })])], { type: 'text/csv;charset=utf-8' }), `statistiques_cqi_${from.toISOString().slice(0, 10)}_${to.toISOString().slice(0, 10)}.csv`);

  return (
    <div>
      <PageHeader title="Statistiques" description="Statistiques descriptives des contrôles (résultats valides, hors exclusions documentées). ET échantillonnal (n − 1)." actions={<Button variant="secondary" onClick={exportCsv} disabled={!rows.length}><Download />Exporter CSV</Button>} />
      <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><ScopeFilters value={scope} onChange={setScope} /></CardBody></Card>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {[['Résultats', total], ['Taux de conformité', `${fmt(rate(rows.reduce((a, r) => a + Number(r.n_ok) + Number(r.n_warning), 0), total), 1)} %`], ['Taux de rejet', `${fmt(rate(rows.reduce((a, r) => a + Number(r.n_reject), 0), total), 1)} %`], ['Violations', viol.length]].map(([k, v]) => <Card key={String(k)} className="p-4"><div className="text-muted text-xs uppercase">{k}</div><div className="mt-1 text-2xl font-semibold tabular">{v}</div></Card>)}
      </div>
      <Card className="mb-4"><CardHeader title="Par niveau" description="Cliquer sur une ligne pour afficher l’évolution mensuelle" /><Table>
        <thead><tr><th>Paramètre / niveau</th><th>Automate</th><th className="text-right">n</th><th className="text-right">Moyenne</th><th className="text-right">Médiane</th><th className="text-right">ET</th><th className="text-right">CV %</th><th className="text-right">Min</th><th className="text-right">Max</th><th className="text-right">Cible</th><th className="text-right">Z moyen</th><th className="text-right">Rejet %</th></tr></thead>
        <tbody>{!rows.length ? <tr><td colSpan={12}><Empty>Aucun résultat sur la période.</Empty></td></tr> : rows.map((r) => {
          const l = L.levels.get(r.control_level_id)!; const p = L.parameters.get(l.parameter_id); const t = L.currentTarget(l.id); const d = p?.decimals ?? 2; const n = Number(r.n_ok) + Number(r.n_warning) + Number(r.n_reject);
          const o = ref.objectives.find((x) => x.control_level_id === l.id); const cvBad = o?.cv_target && r.cv !== null && Number(r.cv) > Number(o.cv_target);
          return <tr key={r.control_level_id} onClick={() => setSel(l.id)} className="cursor-pointer hover:bg-sky/50 dark:hover:bg-white/5">
            <td className="font-medium">{L.levelLabel(l.id)}</td><td className="text-muted">{L.instruments.get(l.instrument_id)?.name}</td>
            {[r.n, fmt(r.mean === null ? null : Number(r.mean), d), fmt(r.median === null ? null : Number(r.median), d), fmt(r.sd === null ? null : Number(r.sd), d)].map((v, i) => <td key={i} className="text-right tabular">{v}</td>)}
            <td className="text-right tabular">{cvBad ? <Badge tone="warn">▲ {fmt(Number(r.cv))}</Badge> : fmt(r.cv === null ? null : Number(r.cv))}</td>
            <td className="text-right tabular">{fmt(r.min === null ? null : Number(r.min), d)}</td><td className="text-right tabular">{fmt(r.max === null ? null : Number(r.max), d)}</td>
            <td className="text-right tabular">{t ? `${fmt(Number(t.mean), d)} ± ${fmt(Number(t.sd), d)}` : '—'}</td>
            <td className="text-right tabular">{fmt(r.mean_z === null ? null : Number(r.mean_z))}</td><td className="text-right tabular">{fmt(rate(Number(r.n_reject), n), 1)}</td></tr>; })}</tbody>
      </Table></Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card><CardHeader title="Fréquence des violations par règle" /><CardBody><Table><thead><tr><th>Règle</th><th>Définition</th><th className="text-right">Nombre</th></tr></thead><tbody>
          {RULE_CODES.map((c) => ({ c, n: viol.filter((v) => v.rule_code === c).length })).filter((x) => x.n).map(({ c, n }) => <tr key={c}><td className="font-medium">{RULE_DEFINITIONS[c].label}</td><td className="text-muted">{RULE_DEFINITIONS[c].description}</td><td className="text-right tabular">{n}</td></tr>)}
        </tbody></Table>{!viol.length && <Empty>Aucune violation.</Empty>}</CardBody></Card>
        <Card><CardHeader title="Évolution des performances" description={level ? `${L.levelLabel(level.id)} — 12 mois` : 'Sélectionner un niveau dans le tableau'} />
          <CardBody className="h-72">{level && evo.data?.length ? <ResponsiveContainer><LineChart data={evo.data}><CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="mois" tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><YAxis yAxisId="cv" tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)' }} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Line yAxisId="cv" dataKey="cv" name="CV mensuel (%)" stroke="#2563EB" strokeWidth={2} connectNulls />{obj?.cv_target && <ReferenceLine yAxisId="cv" y={Number(obj.cv_target)} stroke="#DC2626" strokeDasharray="5 3" label={{ value: 'CV objectif', fontSize: 10, fill: '#DC2626' }} />}</LineChart></ResponsiveContainer> : <Empty>Aucune donnée.</Empty>}</CardBody></Card>
      </div>
    </div>
  );
}
