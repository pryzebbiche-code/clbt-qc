'use client';
import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { Button, Card, CardBody, Empty, Field, Input, PageHeader, Select, Table } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { EvalBadge, SeverityBadge } from '@/components/status';
import { LJChart } from '@/components/charts/lj-chart';
import { Logo } from '@/components/shell/logo';
import { supabaseBrowser } from '@/lib/supabase/client';
import { buildPoints, loadResults, type ResultRow } from '@/lib/qc/series';
import { describe, fmt, rate } from '@/lib/qc/stats';
import { toCsv } from '@/lib/qc/parse';
import { ALERT_STATUS_LABEL, IS_DEMO_LABEL, NC_STATUS_LABEL, type Alert, type CorrectiveAction, type NonConformity } from '@/lib/report-types';
import { downloadBlob, fmtDate } from '@/lib/utils';

type Period = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom';
const PERIOD_LABEL: Record<Period, string> = { day: 'Quotidien', week: 'Hebdomadaire', month: 'Mensuel', quarter: 'Trimestriel', year: 'Annuel', custom: 'Personnalisé' };
function range(p: Period, ref: string, from: string, to: string): [Date, Date] {
  const d = new Date(ref + 'T00:00:00');
  switch (p) {
    case 'day': return [d, new Date(d.getTime() + 86400000)];
    case 'week': { const s = new Date(d.getTime() - ((d.getDay() + 6) % 7) * 86400000); return [s, new Date(s.getTime() + 7 * 86400000)]; }
    case 'month': return [new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 1)];
    case 'quarter': { const q = Math.floor(d.getMonth() / 3) * 3; return [new Date(d.getFullYear(), q, 1), new Date(d.getFullYear(), q + 3, 1)]; }
    case 'year': return [new Date(d.getFullYear(), 0, 1), new Date(d.getFullYear() + 1, 0, 1)];
    default: return [new Date(from + 'T00:00:00'), new Date(new Date(to + 'T00:00:00').getTime() + 86400000)];
  }
}
interface Report { from: Date; to: Date; rows: ResultRow[]; levelIds: string[]; alerts: Alert[]; ncs: (NonConformity & { corrective_actions: CorrectiveAction[] })[]; generatedAt: Date }

export default function ReportsPage() {
  const { ref, session } = useApp();
  const L = useLookups();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ period: 'month' as Period, ref: today, from: today, to: today, unitId: '', instrumentId: '', parameterId: '', levelCode: '', lotId: '', ncId: '', charts: 12, validator: session.full_name || session.email || '' });
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const levels = useMemo(() => ref.levels.filter((l) => (!f.unitId || L.instruments.get(l.instrument_id)?.unit_id === f.unitId) && (!f.instrumentId || l.instrument_id === f.instrumentId) && (!f.parameterId || l.parameter_id === f.parameterId) && (!f.levelCode || l.level_code === f.levelCode) && (!f.lotId || l.control_lot_id === f.lotId)), [ref.levels, f, L]);
  const generate = async () => {
    setBusy(true); setErr(null);
    try {
      const [from, to] = range(f.period, f.ref, f.from, f.to);
      const sb = supabaseBrowser();
      const ids = levels.map((l) => l.id);
      const rows = await loadResults(ids, from, new Date(to.getTime() - 1));
      let aq = sb.from('alerts').select('*').gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at');
      if (f.unitId) aq = aq.eq('unit_id', f.unitId); if (f.instrumentId) aq = aq.eq('instrument_id', f.instrumentId); if (f.parameterId) aq = aq.eq('parameter_id', f.parameterId);
      let nq = sb.from('non_conformities').select('*,corrective_actions(*)').order('opened_at');
      nq = f.ncId ? nq.eq('id', f.ncId) : nq.gte('opened_at', from.toISOString()).lt('opened_at', to.toISOString());
      if (!f.ncId && f.unitId) nq = nq.eq('unit_id', f.unitId); if (!f.ncId && f.instrumentId) nq = nq.eq('instrument_id', f.instrumentId); if (!f.ncId && f.parameterId) nq = nq.eq('parameter_id', f.parameterId);
      const [a, n] = await Promise.all([aq.range(0, 4999), nq.range(0, 999)]);
      if (a.error || n.error) throw new Error((a.error ?? n.error)!.message);
      setReport({ from, to, rows, levelIds: ids, alerts: a.data as Alert[], ncs: n.data as Report['ncs'], generatedAt: new Date() });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const statRows = (r: Report) => r.levelIds.map((id) => {
    const l = L.levels.get(id)!; const mine = r.rows.filter((x) => x.control_level_id === id); if (!mine.length) return null;
    const d = describe(mine.filter((x) => !x.excluded_from_stats && x.value !== null).map((x) => Number(x.value)));
    const rej = mine.filter((x) => ['reject', 'qualitative_fail'].includes(x.evaluation_status)).length, warn = mine.filter((x) => x.evaluation_status === 'warning').length;
    return { l, d, n: mine.length, rej, warn, t: L.currentTarget(id, r.to), rules: [...new Set(mine.flatMap((x) => x.rule_violations.map((v) => v.rule_code)))] };
  }).filter((x): x is NonNullable<typeof x> => !!x);
  const title = `Rapport ${PERIOD_LABEL[f.period].toLowerCase()} du contrôle qualité interne`;
  const scopeLabel = [f.unitId && L.units.get(f.unitId)?.name, f.instrumentId && L.instruments.get(f.instrumentId)?.name, f.parameterId && L.parameters.get(f.parameterId)?.name, f.levelCode, f.lotId && `lot ${L.lots.get(f.lotId)?.lot_number}`, f.ncId && 'non-conformité ciblée'].filter(Boolean).join(' · ') || 'Toutes unités';
  const exportXlsx = async (r: Report) => {
    const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook(); wb.creator = 'CLBT-QC';
    const head = (ws: import('exceljs').Worksheet) => { ws.addRow(['Laboratoire Central de Biologie et de Toxicologie — EHS Ali Aït Idir']).font = { bold: true, size: 13 }; ws.addRow([title]); ws.addRow([`Période : ${fmtDate(r.from)} – ${fmtDate(new Date(r.to.getTime() - 1))} · ${scopeLabel}`]); ws.addRow([]); };
    const s = wb.addWorksheet('Statistiques'); head(s);
    s.addRow(['Paramètre', 'Niveau', 'Automate', 'n', 'Moyenne', 'ET', 'CV %', 'Cible', 'ET cible', 'Avertissements', 'Rejets', 'Conformité %', 'Règles']).font = { bold: true };
    statRows(r).forEach((x) => s.addRow([L.parameters.get(x.l.parameter_id)?.name, x.l.level_code, L.instruments.get(x.l.instrument_id)?.name, x.n, x.d.mean, x.d.sd, x.d.cv, x.t?.mean, x.t?.sd, x.warn, x.rej, rate(x.n - x.rej, x.n), x.rules.join(' ')]));
    const res = wb.addWorksheet('Résultats'); head(res); res.addRow(['Date', 'Série', 'Paramètre / niveau', 'Valeur', 'Z', 'Statut', 'Règles']).font = { bold: true };
    r.rows.forEach((x) => res.addRow([new Date(x.measured_at), x.analytical_runs?.run_code, L.levelLabel(x.control_level_id), x.value ?? x.qualitative_value, x.z, x.evaluation_status, x.rule_violations.map((v) => v.rule_code).join(' ')]));
    const al = wb.addWorksheet('Alertes'); head(al); al.addRow(['Date', 'Gravité', 'Titre', 'Statut', 'Commentaire']).font = { bold: true };
    r.alerts.forEach((a) => al.addRow([new Date(a.created_at), a.severity, a.title, ALERT_STATUS_LABEL[a.status], a.resolution_comment]));
    const nc = wb.addWorksheet('Non-conformités'); head(nc); nc.addRow(['N°', 'Ouverture', 'Statut', 'Description', 'Causes', 'Impact patients', 'Décision du biologiste', 'Actions correctives']).font = { bold: true };
    r.ncs.forEach((n) => nc.addRow([n.number, new Date(n.opened_at), NC_STATUS_LABEL[n.status], n.description, n.cause_analysis, n.patient_impact, n.biologist_decision, n.corrective_actions.map((c) => `${c.description} (${c.status})`).join(' | ')]));
    const v = wb.addWorksheet('Validation'); head(v); v.addRow(['Responsable de validation', f.validator]); v.addRow(['Rapport généré le', r.generatedAt]); v.addRow(['Généré par', session.full_name || session.email]);
    wb.worksheets.forEach((w) => w.columns.forEach((c) => { c.width = 18; }));
    downloadBlob(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `rapport_cqi_${r.from.toISOString().slice(0, 10)}.xlsx`);
  };
  const chartLevels = report ? report.levelIds.filter((id) => L.levels.get(id)?.kind === 'quantitative' && report.rows.some((r) => r.control_level_id === id)).slice(0, f.charts) : [];

  return (
    <div>
      <div className="no-print"><PageHeader title="Rapports" description="Rapports A4 imprimables (PDF via « Imprimer »), Excel et CSV. Les graphiques peuvent être exportés en PNG individuellement." /></div>
      <Card className="no-print mb-4"><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Type de rapport"><Select value={f.period} onChange={(e) => setF({ ...f, period: e.target.value as Period })}>{Object.entries(PERIOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        {f.period === 'custom' ? <><Field label="Du"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="Au"><Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></>
          : <Field label="Date de référence"><Input type="date" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Field>}
        <Field label="Unité"><Select value={f.unitId} onChange={(e) => setF({ ...f, unitId: e.target.value, instrumentId: '', parameterId: '' })}><option value="">Toutes</option>{ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Automate"><Select value={f.instrumentId} onChange={(e) => setF({ ...f, instrumentId: e.target.value })}><option value="">Tous</option>{ref.instruments.filter((i) => !f.unitId || i.unit_id === f.unitId).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select></Field>
        <Field label="Paramètre"><Select value={f.parameterId} onChange={(e) => setF({ ...f, parameterId: e.target.value })}><option value="">Tous</option>{ref.parameters.filter((p) => !f.unitId || p.unit_id === f.unitId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Niveau"><Select value={f.levelCode} onChange={(e) => setF({ ...f, levelCode: e.target.value })}><option value="">Tous</option>{[...new Set(ref.levels.map((l) => l.level_code))].sort().map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Lot de contrôle"><Select value={f.lotId} onChange={(e) => setF({ ...f, lotId: e.target.value })}><option value="">Tous</option>{ref.lots.map((l) => <option key={l.id} value={l.id}>{L.materials.get(l.material_id)?.name} · {l.lot_number}</option>)}</Select></Field>
        <Field label="Non-conformité"><Input placeholder="ID (optionnel)" value={f.ncId} onChange={(e) => setF({ ...f, ncId: e.target.value.trim() })} /></Field>
        <Field label="Cartes incluses (max)"><Select value={f.charts} onChange={(e) => setF({ ...f, charts: Number(e.target.value) })}>{[0, 4, 12, 24, 48].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
        <Field label="Responsable de validation" className="lg:col-span-2"><Input value={f.validator} onChange={(e) => setF({ ...f, validator: e.target.value })} /></Field>
        <div className="flex items-end"><Button onClick={generate} disabled={busy}><FileText />{busy ? 'Génération…' : 'Générer'}</Button></div>
      </CardBody></Card>
      {err && <p className="text-bad">{err}</p>}
      {report && <>
        <div className="no-print mb-3 flex flex-wrap gap-2">
          <Button onClick={() => window.print()}><Printer />Imprimer / PDF (A4)</Button>
          <Button variant="secondary" onClick={() => exportXlsx(report)}><FileSpreadsheet />Excel</Button>
          <Button variant="secondary" onClick={() => downloadBlob(new Blob([toCsv([['Paramètre', 'Niveau', 'Automate', 'n', 'Moyenne', 'ET', 'CV %', 'Avertissements', 'Rejets'], ...statRows(report).map((x) => [L.parameters.get(x.l.parameter_id)?.name, x.l.level_code, L.instruments.get(x.l.instrument_id)?.name, x.n, x.d.mean, x.d.sd, x.d.cv, x.warn, x.rej])])], { type: 'text/csv' }), 'rapport_cqi.csv')}><Download />CSV</Button>
        </div>
        <div className="print-page surface mx-auto max-w-[210mm] rounded-xl bg-white p-8 text-[13px] text-night shadow-sm dark:text-night" style={{ background: '#fff', color: '#102A43' }}>
          <header className="flex items-start justify-between border-b-2 border-night pb-3">
            <div className="flex items-center gap-3"><Logo className="size-12" /><div><div className="text-base font-bold">Laboratoire Central de Biologie et de Toxicologie</div><div>EHS Ali Aït Idir — Alger · Chef de service : {String(ref.settings['lab.head'] ?? '')}</div><div className="text-xs italic">Maîtriser la qualité, garantir la fiabilité.</div></div></div>
            <div className="text-right text-xs">CLBT-QC<br />{IS_DEMO_LABEL}Édité le {fmtDate(report.generatedAt, true)}</div>
          </header>
          <h1 className="mt-4 text-xl font-bold">{title}</h1>
          <p>Période : <b>{fmtDate(report.from)} – {fmtDate(new Date(report.to.getTime() - 1))}</b> · Périmètre : {scopeLabel}</p>
          <h2 className="mt-5 mb-2 border-b border-slate-300 text-base font-semibold">1. Statistiques</h2>
          {(() => { const s = statRows(report); const n = s.reduce((a, x) => a + x.n, 0), rj = s.reduce((a, x) => a + x.rej, 0); return <>
            <p>{n} contrôle(s) · taux de conformité {fmt(rate(n - rj, n), 1)} % · {rj} rejet(s) · {s.reduce((a, x) => a + x.warn, 0)} avertissement(s).</p>
            {!s.length ? <Empty>Aucun résultat sur la période.</Empty> : <table className="mt-2 w-full border-collapse text-[11px] [&_td]:border [&_td]:border-slate-300 [&_td]:px-1.5 [&_td]:py-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-left">
              <thead><tr><th>Paramètre</th><th>Niv.</th><th>Automate</th><th>n</th><th>Moyenne</th><th>ET</th><th>CV %</th><th>Cible ± ET</th><th>Avert.</th><th>Rejets</th><th>Règles</th></tr></thead>
              <tbody>{s.map((x) => { const dd = L.parameters.get(x.l.parameter_id)?.decimals ?? 2; return <tr key={x.l.id} className="print-avoid"><td>{L.parameters.get(x.l.parameter_id)?.name}</td><td>{x.l.level_code}</td><td>{L.instruments.get(x.l.instrument_id)?.name}</td><td>{x.n}</td><td>{fmt(x.d.mean, dd)}</td><td>{fmt(x.d.sd, dd)}</td><td>{fmt(x.d.cv)}</td><td>{x.t ? `${x.t.mean} ± ${x.t.sd}` : '—'}</td><td>{x.warn}</td><td>{x.rej}</td><td>{x.rules.join(', ')}</td></tr>; })}</tbody></table>}
          </>; })()}
          {chartLevels.length > 0 && <><h2 className="print-break mt-6 mb-2 border-b border-slate-300 text-base font-semibold">2. Cartes de Levey-Jennings</h2>
            <div className="grid gap-4">{chartLevels.map((id) => { const l = L.levels.get(id)!; const t = L.currentTarget(id, report.to); return (
              <div key={id} className="print-avoid"><div className="text-sm font-semibold">{L.levelLabel(id)} — {L.instruments.get(l.instrument_id)?.name}</div>
                <LJChart title={L.levelLabel(id)} subtitle={`${fmtDate(report.from)} – ${fmtDate(report.to)}`} mode="z" series={[{ key: id, label: l.level_code, color: '#2563EB', symbol: 'circle', points: buildPoints(report.rows, id, L.levelLabel(id), 'z') }]}
                  from={report.from.getTime()} to={report.to.getTime()} height={220} mean={t ? Number(t.mean) : undefined} sd={t ? Number(t.sd) : undefined} /></div>); })}</div></>}
          <h2 className="mt-6 mb-2 border-b border-slate-300 text-base font-semibold">3. Alertes ({report.alerts.length})</h2>
          {!report.alerts.length ? <p>Aucune alerte.</p> : <Table className="text-[11px]"><thead><tr><th>Date</th><th>Gravité</th><th>Alerte</th><th>Statut</th></tr></thead><tbody>{report.alerts.slice(0, 200).map((a) => <tr key={a.id}><td>{fmtDate(a.created_at, true)}</td><td><SeverityBadge severity={a.severity} /></td><td>{a.title}</td><td>{ALERT_STATUS_LABEL[a.status]}</td></tr>)}</tbody></Table>}
          <h2 className="mt-6 mb-2 border-b border-slate-300 text-base font-semibold">4. Non-conformités et actions correctives ({report.ncs.length})</h2>
          {!report.ncs.length ? <p>Aucune non-conformité.</p> : report.ncs.map((n) => <div key={n.id} className="print-avoid mb-3 rounded border border-slate-300 p-2">
            <div className="flex justify-between font-semibold"><span>{n.number} — {n.parameter_id && L.parameters.get(n.parameter_id)?.name}</span><span>{NC_STATUS_LABEL[n.status]}</span></div>
            <div>{n.description}</div>{n.cause_analysis && <div><i>Causes :</i> {n.cause_analysis}</div>}{n.patient_impact && <div><i>Impact patients :</i> {n.patient_impact}</div>}{n.biologist_decision && <div><i>Décision :</i> {n.biologist_decision}</div>}
            {n.corrective_actions.length > 0 && <ul className="mt-1 list-disc pl-5">{n.corrective_actions.map((c) => <li key={c.id}>{c.description} — {c.status}{c.efficacy_comment ? ` (efficacité : ${c.efficacy_comment})` : ''}</li>)}</ul>}</div>)}
          {report.rows.some((r) => r.evaluation_status === 'reject') && <p className="mt-2 text-[11px]">Résultats rejetés : <EvalBadge status="reject" /> voir le détail dans l’historique.</p>}
          <div className="print-avoid mt-8 grid grid-cols-2 gap-8 text-sm">
            <div><div className="font-semibold">Responsable de validation</div><div>{f.validator}</div><div className="mt-10 border-t border-slate-400 pt-1 text-xs">Date et signature</div></div>
            <div><div className="font-semibold">Chef de service</div><div>{String(ref.settings['lab.head'] ?? '')}</div><div className="mt-10 border-t border-slate-400 pt-1 text-xs">Date et signature</div></div>
          </div>
          <footer className="mt-6 border-t border-slate-300 pt-2 text-[10px] text-slate-500">Document généré par CLBT-QC à partir des données enregistrées. La plateforme soutient la démarche ISO 15189:2022 sans garantir à elle seule l’accréditation.</footer>
        </div>
      </>}
    </div>
  );
}
