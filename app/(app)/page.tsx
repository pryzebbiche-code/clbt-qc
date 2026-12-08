'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, Bell, CalendarClock, ClipboardList, Gauge, Package, ShieldAlert } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, Empty, PageHeader, Stat, Table } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { performance, sigmaTone, type LevelStatsRow } from '@/lib/qc/performance';
import { fmt, rate } from '@/lib/qc/stats';
import { RULE_DEFINITIONS, type RuleCode } from '@/lib/qc/rules';
import { cn } from '@/lib/utils';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const tip = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 } };

export default function Dashboard() {
  const { ref } = useApp();
  const L = useLookups();
  const dayKey = new Date().toDateString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const today = useMemo(() => new Date(), [dayKey]);
  const t0 = useMemo(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()), [today]);
  const { data, loading, updatedAt } = useLiveQuery(async () => {
    const sb = supabaseBrowser();
    const m12 = new Date(today.getFullYear() - 1, today.getMonth() + 1, 1);
    const d56 = new Date(t0.getTime() - 55 * 86400000);
    const [todayRes, monthly, daily, viol, alerts, nc, ca, stats] = await Promise.all([
      sb.from('v_result_facts').select('control_level_id,evaluation_status').gte('measured_at', t0.toISOString()),
      sb.from('v_monthly_conformity').select('*').gte('month', iso(m12)),
      sb.from('v_daily_status').select('*').gte('day', iso(d56)).range(0, 9999),
      sb.from('v_violation_summary').select('rule_code,severity,unit_id,n').gte('month', iso(m12)).range(0, 9999),
      sb.from('alerts').select('id,status,severity,created_at').gte('created_at', new Date(today.getTime() - 84 * 86400000).toISOString()).range(0, 9999),
      sb.from('non_conformities').select('id,status,opened_at'),
      sb.from('corrective_actions').select('id,status,due_date'),
      sb.rpc('level_stats', { p_from: new Date(today.getTime() - 90 * 86400000).toISOString(), p_to: today.toISOString() }),
    ]);
    const err = [todayRes, monthly, daily, viol, alerts, nc, ca, stats].find((r) => r.error)?.error;
    if (err) throw new Error(err.message);
    const activeAlerts = await sb.from('alerts').select('id', { count: 'exact', head: true }).in('status', ['new', 'acknowledged', 'in_progress']);
    return { today: todayRes.data!, monthly: monthly.data!, daily: daily.data!, viol: viol.data!, alerts: alerts.data!, activeAlerts: activeAlerts.count ?? 0, nc: nc.data!, ca: ca.data!, stats: (stats.data ?? []) as LevelStatsRow[] };
  }, [], { tables: ['qc_results', 'alerts', 'non_conformities'], intervalMs: 120000 });

  const k = useMemo(() => {
    const activeLevels = ref.levels.filter((l) => l.active && L.lots.get(l.control_lot_id)?.status === 'active');
    const daily = activeLevels.filter((l) => l.frequency === 'daily' && l.expected_per_day > 0);
    const done = new Set((data?.today ?? []).map((r) => r.control_level_id));
    const expiring = ref.lots.filter((l) => l.status !== 'retired' && new Date(l.expiry_date).getTime() - today.getTime() < 30 * 86400000);
    const t = data?.today ?? [];
    const okToday = t.filter((r) => ['ok', 'qualitative_ok', 'warning'].includes(r.evaluation_status)).length;
    const rejToday = t.filter((r) => ['reject', 'qualitative_fail'].includes(r.evaluation_status)).length;
    const m30 = (data?.daily ?? []).filter((d) => d.day >= iso(new Date(t0.getTime() - 29 * 86400000)));
    const n30 = m30.reduce((a, d) => a + d.n, 0), r30 = m30.reduce((a, d) => a + d.n_reject, 0);
    return {
      params: new Set(activeLevels.map((l) => l.parameter_id)).size, expected: daily.reduce((a, l) => a + l.expected_per_day, 0), doneLevels: daily.filter((l) => done.has(l.id)).length,
      missing: daily.filter((l) => !done.has(l.id)).length, results: t.length, okToday, rejToday, conf30: rate(n30 - r30, n30), expiring: expiring.length,
      ncOpen: (data?.nc ?? []).filter((n) => n.status !== 'closed').length,
      caOverdue: (data?.ca ?? []).filter((a) => a.status !== 'verified' && a.status !== 'done' && a.due_date && new Date(a.due_date) < t0).length,
      caOpen: (data?.ca ?? []).filter((a) => a.status === 'planned' || a.status === 'in_progress').length, caDone: (data?.ca ?? []).filter((a) => a.status === 'done' || a.status === 'verified').length,
    };
  }, [ref, L, data, today, t0]);

  const monthly = useMemo(() => {
    const m = new Map<string, { month: string; n: number; ok: number; warn: number; rej: number }>();
    for (const r of data?.monthly ?? []) { const x = m.get(r.month) ?? { month: r.month, n: 0, ok: 0, warn: 0, rej: 0 }; x.n += r.n; x.ok += r.n_ok; x.warn += r.n_warning; x.rej += r.n_reject; m.set(r.month, x); }
    return [...m.values()].sort((a, b) => a.month.localeCompare(b.month)).map((x) => ({ ...x, label: new Date(x.month).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }), taux: x.n ? +(100 * (x.n - x.rej) / x.n).toFixed(1) : null }));
  }, [data]);
  const rules = useMemo(() => {
    const m = new Map<string, number>(); for (const v of data?.viol ?? []) m.set(v.rule_code, (m.get(v.rule_code) ?? 0) + v.n);
    return [...m.entries()].map(([rule, n]) => ({ rule: RULE_DEFINITIONS[rule as RuleCode]?.label ?? rule, code: rule, n })).sort((a, b) => b.n - a.n);
  }, [data]);
  const units = useMemo(() => ref.units.map((u) => {
    const d = (data?.daily ?? []).filter((x) => x.unit_id === u.id); const n = d.reduce((a, x) => a + x.n, 0);
    return { name: u.name, conformite: n ? +(100 * (n - d.reduce((a, x) => a + x.n_reject, 0)) / n).toFixed(1) : 0, rejets: d.reduce((a, x) => a + x.n_reject, 0), avert: d.reduce((a, x) => a + x.n_warning, 0), color: u.color ?? '#2563EB' };
  }), [ref.units, data]);
  // Carte thermique : paramètres × 8 semaines (taux de rejet)
  const heat = useMemo(() => {
    const weeks = Array.from({ length: 8 }, (_, i) => new Date(t0.getTime() - (7 - i) * 7 * 86400000 - 6 * 86400000));
    const by = new Map<string, { n: number[]; r: number[]; w: number[] }>();
    for (const d of data?.daily ?? []) {
      const key = `${d.parameter_id}|${d.instrument_id}`; const x = by.get(key) ?? { n: Array(8).fill(0), r: Array(8).fill(0), w: Array(8).fill(0) };
      const wi = Math.min(7, Math.floor((new Date(d.day).getTime() - weeks[0].getTime()) / (7 * 86400000)));
      if (wi >= 0) { x.n[wi] += d.n; x.r[wi] += d.n_reject; x.w[wi] += d.n_warning; } by.set(key, x);
    }
    return { weeks, rows: [...by.entries()].map(([key, v]) => ({ key, score: v.r.reduce((a, b) => a + b, 0) * 5 + v.w.reduce((a, b) => a + b, 0), ...v }))
      .filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 12) };
  }, [data, t0]);
  const perf = useMemo(() => (data?.stats ?? []).map((s) => { const l = L.levels.get(s.control_level_id); return l && l.kind === 'quantitative' ? performance(l, s, L.currentTarget(l.id), ref.objectives.find((o) => o.control_level_id === l.id)) : null; })
    .filter((p): p is NonNullable<typeof p> => !!p && p.sigma !== null).sort((a, b) => (a.sigma ?? 0) - (b.sigma ?? 0)), [data, L, ref.objectives]);
  const alertWeeks = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const start = new Date(t0.getTime() - (11 - i) * 7 * 86400000 - 6 * 86400000), end = new Date(start.getTime() + 7 * 86400000);
    const a = (data?.alerts ?? []).filter((x) => Date.parse(x.created_at) >= start.getTime() && Date.parse(x.created_at) < end.getTime());
    return { semaine: start.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }), critiques: a.filter((x) => x.severity === 'critical').length, avertissements: a.filter((x) => x.severity === 'warning').length };
  }), [data, t0]);

  return (
    <div>
      <PageHeader title="Tableau de bord" description={<>Synthèse du contrôle qualité interne · {today.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{updatedAt && ` · actualisé à ${updatedAt.toLocaleTimeString('fr-FR')}`}</>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Paramètres actifs" value={k.params} icon={<Activity className="size-4" />} href="/administration" />
        <Stat label="Contrôles attendus aujourd’hui" value={k.expected} hint="niveaux à fréquence quotidienne" icon={<CalendarClock className="size-4" />} href="/saisie" />
        <Stat label="Contrôles réalisés" value={k.results} hint={`${k.doneLevels} niveau(x) couvert(s)`} tone="info" href="/historique" />
        <Stat label="Contrôles manquants" value={k.missing} tone={k.missing ? 'warn' : 'ok'} hint="niveaux sans résultat aujourd’hui" href="/saisie" />
        <Stat label="Conformes aujourd’hui" value={k.okToday} tone="ok" href="/historique?statut=ok" />
        <Stat label="Rejetés aujourd’hui" value={k.rejToday} tone={k.rejToday ? 'bad' : 'ok'} href="/historique?statut=reject" />
        <Stat label="Taux de conformité (30 j)" value={k.conf30 === null ? '—' : `${fmt(k.conf30, 1)} %`} tone={k.conf30 !== null && k.conf30 < 95 ? 'warn' : 'ok'} href="/statistiques" />
        <Stat label="Alertes actives" value={data?.activeAlerts ?? '—'} tone={data?.activeAlerts ? 'bad' : 'ok'} icon={<Bell className="size-4" />} href="/alertes" />
        <Stat label="Non-conformités ouvertes" value={k.ncOpen} tone={k.ncOpen ? 'warn' : 'ok'} icon={<ShieldAlert className="size-4" />} href="/non-conformites" />
        <Stat label="Lots proches de la péremption" value={k.expiring} hint="≤ 30 jours" tone={k.expiring ? 'warn' : 'ok'} icon={<Package className="size-4" />} href="/lots" />
      </div>
      {loading && !data && <p className="text-muted mt-4 text-sm">Chargement…</p>}
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card><CardHeader title="Conformité mensuelle" description="Résultats conformes ou en avertissement / total (12 mois)" />
          <CardBody className="h-72">{monthly.length ? <ResponsiveContainer><BarChart data={monthly}><CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><YAxis tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="ok" name="Conformes" stackId="a" fill="#16A34A" /><Bar dataKey="warn" name="Avertissements" stackId="a" fill="#F59E0B" /><Bar dataKey="rej" name="Rejets" stackId="a" fill="#DC2626" /></BarChart></ResponsiveContainer> : <Empty>Aucune donnée.</Empty>}</CardBody></Card>
        <Card><CardHeader title="Répartition des violations" description="Règles déclenchées (12 mois)" />
          <CardBody className="h-72">{rules.length ? <ResponsiveContainer><BarChart data={rules} layout="vertical" margin={{ left: 10 }}><CartesianGrid stroke="var(--chart-grid)" horizontal={false} /><XAxis type="number" tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><YAxis type="category" dataKey="rule" width={60} tick={{ fontSize: 12, fill: 'var(--chart-axis)' }} /><Tooltip {...tip} />
            <Bar dataKey="n" name="Violations">{rules.map((r) => <Cell key={r.code} fill={r.code === '1_2s' || r.code === '7T' ? '#F59E0B' : '#DC2626'} />)}</Bar></BarChart></ResponsiveContainer> : <Empty>Aucune violation enregistrée.</Empty>}</CardBody></Card>
        <Card><CardHeader title="Comparaison entre unités" description="56 derniers jours" />
          <CardBody className="h-72"><ResponsiveContainer><BarChart data={units}><CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><YAxis tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="rejets" name="Rejets" fill="#DC2626" /><Bar dataKey="avert" name="Avertissements" fill="#F59E0B" /></BarChart></ResponsiveContainer></CardBody></Card>
        <Card><CardHeader title="Historique des alertes" description="12 dernières semaines" />
          <CardBody className="h-72"><ResponsiveContainer><LineChart data={alertWeeks}><CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="semaine" tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--chart-axis)' }} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Line dataKey="critiques" name="Critiques" stroke="#DC2626" strokeWidth={2} /><Line dataKey="avertissements" name="Avertissements" stroke="#F59E0B" strokeWidth={2} /></LineChart></ResponsiveContainer></CardBody></Card>
        <Card><CardHeader title="Carte thermique des paramètres problématiques" description="Rejets (✕) et avertissements (▲) par semaine — 8 semaines" />
          <CardBody>{!heat.rows.length ? <Empty>Aucun paramètre en difficulté sur la période.</Empty> : (
            <Table><thead><tr><th>Paramètre</th>{heat.weeks.map((w, i) => <th key={i} className="text-center">{w.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</th>)}</tr></thead><tbody>
              {heat.rows.map((r) => { const [pid, iid] = r.key.split('|'); return (
                <tr key={r.key}><td className="whitespace-nowrap"><Link className="hover:text-medical" href={`/cartes`}>{L.parameters.get(pid)?.name}</Link><div className="text-muted text-xs">{L.instruments.get(iid)?.name}</div></td>
                  {r.n.map((n, i) => <td key={i} className={cn('text-center text-xs tabular', r.r[i] ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' : r.w[i] ? 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200' : n ? 'bg-green-50 text-green-800 dark:bg-green-950/30 dark:text-green-300' : '')}>{r.r[i] ? `✕${r.r[i]}` : r.w[i] ? `▲${r.w[i]}` : n ? '●' : ''}</td>)}</tr>); })}
            </tbody></Table>)}</CardBody></Card>
        <Card><CardHeader icon={<Gauge className="size-5" />} title="Classement des performances Sigma" description="90 jours ; uniquement les niveaux disposant d’une TEa et d’une référence documentées" actions={<Link href="/performances" className="text-medical text-sm hover:underline">Détail</Link>} />
          <CardBody>{!perf.length ? <Empty>Sigma non calculable : renseigner la TEa et une valeur de référence (Administration › Objectifs analytiques).</Empty> : (
            <Table><thead><tr><th>Niveau</th><th>Automate</th><th className="text-right">CV %</th><th className="text-right">Biais %</th><th className="text-right">Sigma</th></tr></thead><tbody>
              {[...perf.slice(0, 5), ...(perf.length > 10 ? perf.slice(-5) : perf.slice(5))].map((p) => <tr key={p.level.id}><td>{L.levelLabel(p.level.id)}</td><td className="text-muted">{L.instruments.get(p.level.instrument_id)?.name}</td><td className="text-right tabular">{fmt(p.stats.cv === null ? null : Number(p.stats.cv))}</td><td className="text-right tabular">{fmt(p.biasPct)}</td><td className="text-right"><Badge tone={sigmaTone(p.sigma) === 'missing' ? 'missing' : sigmaTone(p.sigma)}>{fmt(p.sigma, 1)}</Badge></td></tr>)}
            </tbody></Table>)}</CardBody></Card>
        <Card className="xl:col-span-2"><CardHeader icon={<ClipboardList className="size-5" />} title="Suivi des actions correctives" />
          <CardBody className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Actions en cours" value={k.caOpen} tone="info" href="/actions-correctives" />
            <Stat label="Actions en retard" value={k.caOverdue} tone={k.caOverdue ? 'bad' : 'ok'} href="/actions-correctives?filtre=retard" />
            <Stat label="Actions réalisées" value={k.caDone} tone="ok" href="/actions-correctives" />
            <Stat label="NC clôturées" value={(data?.nc ?? []).filter((n) => n.status === 'closed').length} href="/non-conformites" />
          </CardBody></Card>
      </div>
    </div>
  );
}
