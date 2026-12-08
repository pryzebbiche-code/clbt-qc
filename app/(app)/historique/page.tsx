'use client';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Ban, Download, EyeOff, FileSpreadsheet, History, Pencil } from 'lucide-react';
import { Badge, Button, Card, CardBody, Empty, Field, Input, Modal, Notice, PageHeader, Select, Table, Tabs, Textarea } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { ScopeFilters, defaultScope, periodRange, type Scope } from '@/components/filters';
import { EvalBadge } from '@/components/status';
import { fetchAll, useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { loadResults, type ResultRow } from '@/lib/qc/series';
import { parseDecimal, toCsv } from '@/lib/qc/parse';
import { submitResults } from '@/lib/qc/submit';
import { QUAL_LABEL } from '@/lib/types';
import { downloadBlob, fmtDate } from '@/lib/utils';

function HistoryPage() {
  const { can } = useApp();
  const [tab, setTab] = useState<'results' | 'audit' | 'connections'>('results');
  return (
    <div>
      <PageHeader title="Historique et traçabilité" description="Aucun résultat n’est supprimé : corrections et annulations conservent la donnée originale et sont justifiées." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: 'results', label: 'Résultats' }, ...(can('audit.read') ? [{ value: 'audit' as const, label: 'Journal d’audit' }, { value: 'connections' as const, label: 'Connexions' }] : [])]} /></div>
      {tab === 'results' ? <Results /> : tab === 'audit' ? <Audit /> : <Connections />}
    </div>
  );
}

function Results() {
  const { ref, can } = useApp();
  const L = useLookups();
  const initialStatus = useSearchParams().get('statut') ?? '';
  const [scope, setScope] = useState<Scope>(defaultScope);
  const [status, setStatus] = useState(initialStatus); const [state, setState] = useState('valid'); const [page, setPage] = useState(0);
  const [action, setAction] = useState<{ kind: 'correct' | 'cancel' | 'exclude' | 'revisions'; row: ResultRow } | null>(null);
  const { from, to } = periodRange(scope);
  const levelIds = useMemo(() => ref.levels.filter((l) => (!scope.unitId || L.instruments.get(l.instrument_id)?.unit_id === scope.unitId) && (!scope.instrumentId || l.instrument_id === scope.instrumentId) && (!scope.parameterId || l.parameter_id === scope.parameterId)).map((l) => l.id), [ref.levels, scope, L]);
  const { data, loading, reload } = useLiveQuery(() => loadResults(levelIds, from, to, true), [levelIds.join(','), from.toDateString(), to.toDateString()], { tables: ['qc_results'] });
  const rows = (data ?? []).filter((r) => (!state || r.state === state) && (!status || (status === 'reject' ? ['reject', 'qualitative_fail'].includes(r.evaluation_status) : status === 'ok' ? ['ok', 'qualitative_ok'].includes(r.evaluation_status) : r.evaluation_status === status))).reverse();
  const PAGE = 100; const pageRows = rows.slice(page * PAGE, (page + 1) * PAGE);
  const table = () => [['Date', 'Série', 'Unité', 'Automate', 'Paramètre', 'Niveau', 'Valeur', 'Unité de mesure', 'Z', 'Statut', 'Règles', 'Répétition', 'État', 'Exclu stats', 'Opérateur', 'Commentaire'],
    ...rows.map((r) => { const l = L.levels.get(r.control_level_id)!; const i = L.instruments.get(l.instrument_id);
      return [fmtDate(r.measured_at, true), r.analytical_runs?.run_code, L.units.get(i?.unit_id ?? '')?.name, i?.name, L.parameters.get(l.parameter_id)?.name, l.level_code, r.value ?? (r.qualitative_value ? QUAL_LABEL[r.qualitative_value] : ''), l.measure_unit, r.z === null ? '' : Number(r.z).toFixed(3), r.evaluation_status, r.rule_violations.map((v) => v.rule_code).join(' '), r.is_repeat ? 'oui' : '', r.state, r.excluded_from_stats ? 'oui' : '', L.userName(r.operator_id), r.comment ?? '']; })];
  const exportXlsx = async () => {
    const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook(); wb.creator = 'CLBT-QC';
    const ws = wb.addWorksheet('Résultats CQI'); const t = table(); ws.addRows(t); ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.columns.forEach((c) => { c.width = 16; });
    downloadBlob(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `historique_cqi_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };
  return (
    <>
      <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
        <ScopeFilters value={scope} onChange={(s) => { setScope(s); setPage(0); }} />
        <Field label="Statut"><Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">Tous</option><option value="ok">Conformes</option><option value="warning">Avertissements</option><option value="reject">Rejets</option><option value="not_evaluated">Non évalués</option></Select></Field>
        <Field label="État"><Select value={state} onChange={(e) => { setState(e.target.value); setPage(0); }}><option value="valid">Valides</option><option value="corrected">Corrigés</option><option value="cancelled">Annulés</option><option value="">Tous</option></Select></Field>
      </CardBody></Card>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{loading ? 'Chargement…' : `${rows.length} résultat(s)`}</span>
        {can('reports.export') && <div className="flex gap-2"><Button size="sm" variant="secondary" disabled={!rows.length} onClick={() => downloadBlob(new Blob([toCsv(table())], { type: 'text/csv;charset=utf-8' }), `historique_cqi_${new Date().toISOString().slice(0, 10)}.csv`)}><Download />CSV</Button>
          <Button size="sm" variant="secondary" disabled={!rows.length} onClick={exportXlsx}><FileSpreadsheet />Excel</Button></div>}
      </div>
      <Card><Table><thead><tr><th>Date</th><th>Série</th><th>Paramètre / niveau</th><th>Automate</th><th className="text-right">Valeur</th><th className="text-right">Z</th><th>Statut</th><th>Opérateur</th><th /></tr></thead>
        <tbody>{!pageRows.length ? <tr><td colSpan={9}><Empty>Aucun résultat.</Empty></td></tr> : pageRows.map((r) => { const l = L.levels.get(r.control_level_id); const unitId = L.instruments.get(l?.instrument_id ?? '')?.unit_id;
          return <tr key={r.id} className={r.state !== 'valid' ? 'opacity-60' : ''}>
            <td className="whitespace-nowrap">{fmtDate(r.measured_at, true)}</td><td>{r.analytical_runs?.run_code}</td>
            <td className="font-medium">{L.levelLabel(r.control_level_id)}{r.is_repeat && <Badge tone="info" className="ml-1">répétition</Badge>}{r.excluded_from_stats && <Badge tone="missing" className="ml-1">exclu</Badge>}{r.state !== 'valid' && <Badge tone="missing" className="ml-1">{r.state === 'corrected' ? 'corrigé' : 'annulé'}</Badge>}</td>
            <td className="text-muted">{L.instruments.get(l?.instrument_id ?? '')?.name}</td>
            <td className="text-right tabular">{r.value ?? (r.qualitative_value ? QUAL_LABEL[r.qualitative_value] : '—')}</td><td className="text-right tabular">{r.z === null ? '—' : Number(r.z).toFixed(2)}</td>
            <td><EvalBadge status={r.evaluation_status} /> <span className="text-xs">{r.rule_violations.map((v) => v.rule_code).join(', ')}</span></td><td className="text-muted text-xs">{L.userName(r.operator_id)}</td>
            <td className="whitespace-nowrap text-right">
              <Button size="icon" variant="ghost" title="Révisions" onClick={() => setAction({ kind: 'revisions', row: r })}><History /></Button>
              {r.state === 'valid' && can('results.correct', unitId) && <><Button size="icon" variant="ghost" title="Corriger" onClick={() => setAction({ kind: 'correct', row: r })}><Pencil /></Button>
                <Button size="icon" variant="ghost" title="Annuler" onClick={() => setAction({ kind: 'cancel', row: r })}><Ban /></Button></>}
              {r.state === 'valid' && can('targets.approve', unitId) && <Button size="icon" variant="ghost" title={r.excluded_from_stats ? 'Réintégrer aux statistiques' : 'Exclure des statistiques'} onClick={() => setAction({ kind: 'exclude', row: r })}><EyeOff /></Button>}
            </td></tr>; })}</tbody></Table></Card>
      {rows.length > PAGE && <div className="mt-3 flex items-center justify-center gap-2 text-sm"><Button size="sm" variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Précédent</Button>Page {page + 1} / {Math.ceil(rows.length / PAGE)}<Button size="sm" variant="secondary" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>Suivant</Button></div>}
      {action && <ResultAction action={action} onClose={(changed) => { setAction(null); if (changed) void reload(); }} />}
    </>
  );
}

function ResultAction({ action, onClose }: { action: { kind: 'correct' | 'cancel' | 'exclude' | 'revisions'; row: ResultRow }; onClose: (changed: boolean) => void }) {
  const L = useLookups();
  const r = action.row; const l = L.levels.get(r.control_level_id)!;
  const [reason, setReason] = useState(''); const [value, setValue] = useState(r.value === null ? '' : String(r.value)); const [qual, setQual] = useState(r.qualitative_value ?? '');
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const revs = useLiveQuery(async () => action.kind === 'revisions' ? (await supabaseBrowser().from('qc_result_revisions').select('*').eq('result_id', r.id).order('revised_at')).data ?? [] : [], [r.id]);
  const title = { correct: 'Correction tracée', cancel: 'Annulation tracée', exclude: r.excluded_from_stats ? 'Réintégrer aux statistiques' : 'Exclure des statistiques', revisions: 'Révisions du résultat' }[action.kind];
  const run = async () => {
    setBusy(true); setErr(null);
    const sb = supabaseBrowser(); let error: string | null = null;
    if (action.kind === 'cancel') error = (await sb.rpc('qc_cancel_result', { p_result: r.id, p_reason: reason })).error?.message ?? null;
    else if (action.kind === 'exclude') error = (await sb.rpc('qc_set_exclusion', { p_result: r.id, p_excluded: !r.excluded_from_stats, p_reason: reason })).error?.message ?? null;
    else if (action.kind === 'correct') {
      const p = parseDecimal(value);
      if (l.kind === 'quantitative' && !p.ok) { setErr('Valeur invalide'); setBusy(false); return; }
      const res = await submitResults({ instrument_id: r.analytical_runs!.instrument_id, run_code: r.analytical_runs!.run_code, run_at: r.analytical_runs!.run_at,
        entries: [{ control_level_id: r.control_level_id, ...(l.kind === 'quantitative' ? { value: p.ok ? p.value : null } : { qualitative_value: qual }), corrects_id: r.id, correction_reason: reason }] });
      error = res.ok ? null : res.error;
    }
    setBusy(false);
    if (error) setErr(error); else onClose(true);
  };
  return (
    <Modal open onClose={() => onClose(false)} title={`${title} — ${L.levelLabel(r.control_level_id)}`}>
      <div className="grid gap-3 text-sm">
        <div className="text-muted">Série {r.analytical_runs?.run_code} · {fmtDate(r.measured_at, true)} · valeur d’origine <b>{r.value ?? r.qualitative_value}</b></div>
        {action.kind === 'revisions' ? (!revs.data?.length ? <Empty>Aucune révision.</Empty> : <Table><thead><tr><th>Date</th><th>Action</th><th>Avant</th><th>Après</th><th>Justification</th><th>Par</th></tr></thead><tbody>
          {(revs.data as { id: string; revised_at: string; action: string; old_data: unknown; new_data: unknown; reason: string; revised_by: string }[]).map((v) => <tr key={v.id}><td>{fmtDate(v.revised_at, true)}</td><td>{v.action}</td><td className="text-xs">{JSON.stringify(v.old_data)}</td><td className="text-xs">{JSON.stringify(v.new_data)}</td><td>{v.reason}</td><td>{L.userName(v.revised_by)}</td></tr>)}</tbody></Table>) : <>
          {action.kind === 'correct' && (l.kind === 'quantitative' ? <Field label={`Nouvelle valeur (${l.measure_unit ?? ''})`}><Input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" /></Field>
            : <Field label="Nouveau résultat"><Select value={qual} onChange={(e) => setQual(e.target.value)}>{Object.entries(QUAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>)}
          {action.kind === 'correct' && <Notice>La valeur d’origine est conservée (état « corrigé ») ; la nouvelle valeur est réévaluée par le moteur et enregistrée comme résultat distinct.</Notice>}
          <Field label="Justification (obligatoire)" required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          {err && <Notice tone="bad">{err}</Notice>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => onClose(false)}>Annuler</Button><Button disabled={busy || reason.trim().length < 3} variant={action.kind === 'cancel' ? 'danger' : 'default'} onClick={run}>Confirmer</Button></div>
        </>}
      </div>
    </Modal>
  );
}

interface AuditRow { id: number; occurred_at: string; actor_id: string | null; action: string; table_name: string | null; record_id: string | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; justification: string | null }
function Audit() {
  const L = useLookups();
  const [table, setTable] = useState(''); const [days, setDays] = useState(7); const [open, setOpen] = useState<AuditRow | null>(null);
  const { data } = useLiveQuery(async () => fetchAll<AuditRow>((a, b) => { let q = supabaseBrowser().from('audit_logs').select('*').gte('occurred_at', new Date(Date.now() - days * 86400000).toISOString()).order('id', { ascending: false }); if (table) q = q.eq('table_name', table); return q.range(a, b) as never; }, 20000), [table, days]);
  const diff = (r: AuditRow) => !r.old_data || !r.new_data ? '' : Object.keys(r.new_data).filter((k) => JSON.stringify(r.new_data![k]) !== JSON.stringify(r.old_data![k]) && k !== 'updated_at').join(', ');
  return <>
    <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-3">
      <Field label="Objet"><Select value={table} onChange={(e) => setTable(e.target.value)}><option value="">Tous</option>{['qc_results', 'qc_result_revisions', 'analytical_runs', 'target_versions', 'control_levels', 'rule_configurations', 'alerts', 'non_conformities', 'corrective_actions', 'validations', 'profiles', 'user_units', 'user_permissions', 'laboratory_settings'].map((t) => <option key={t}>{t}</option>)}</Select></Field>
      <Field label="Période"><Select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1, 7, 30, 90, 365].map((d) => <option key={d} value={d}>{d} jour(s)</option>)}</Select></Field>
      <div className="flex items-end"><Button variant="secondary" disabled={!data?.length} onClick={() => downloadBlob(new Blob([toCsv([['Date', 'Utilisateur', 'Action', 'Objet', 'Identifiant', 'Champs modifiés', 'Justification', 'Ancienne valeur', 'Nouvelle valeur'], ...(data ?? []).map((r) => [r.occurred_at, L.userName(r.actor_id), r.action, r.table_name, r.record_id, diff(r), r.justification, JSON.stringify(r.old_data), JSON.stringify(r.new_data)])])], { type: 'text/csv' }), 'journal_audit.csv')}><Download />Exporter</Button></div>
    </CardBody></Card>
    <Notice className="mb-3">Journal protégé : aucune modification ni suppression n’est possible depuis l’application ou par un utilisateur ordinaire (triggers PostgreSQL).</Notice>
    <Card><Table><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Objet</th><th>Champs modifiés</th><th>Justification</th></tr></thead><tbody>
      {(data ?? []).slice(0, 500).map((r) => <tr key={r.id} className="cursor-pointer hover:bg-sky/50 dark:hover:bg-white/5" onClick={() => setOpen(r)}><td className="whitespace-nowrap">{fmtDate(r.occurred_at, true)}</td><td>{L.userName(r.actor_id)}</td><td><Badge tone={r.action === 'delete' ? 'bad' : r.action === 'insert' ? 'ok' : 'info'}>{r.action}</Badge></td><td>{r.table_name}</td><td className="text-xs">{diff(r)}</td><td>{r.justification}</td></tr>)}
    </tbody></Table></Card>
    <Modal wide open={!!open} onClose={() => setOpen(null)} title={`Audit #${open?.id}`}>{open && <div className="grid gap-3 md:grid-cols-2 text-xs"><div><b>Ancienne valeur</b><pre className="bg-surface-2 mt-1 overflow-auto rounded p-2">{JSON.stringify(open.old_data, null, 2)}</pre></div><div><b>Nouvelle valeur</b><pre className="bg-surface-2 mt-1 overflow-auto rounded p-2">{JSON.stringify(open.new_data, null, 2)}</pre></div></div>}</Modal>
  </>;
}

function Connections() {
  const L = useLookups();
  const { data } = useLiveQuery(async () => (await supabaseBrowser().from('connection_logs').select('*').order('occurred_at', { ascending: false }).limit(500)).data ?? [], []);
  return <Card><Table><thead><tr><th>Date</th><th>Utilisateur</th><th>Événement</th><th>Navigateur</th></tr></thead><tbody>
    {(data as { id: number; occurred_at: string; user_id: string; event: string; user_agent: string | null }[] ?? []).map((c) => <tr key={c.id}><td>{fmtDate(c.occurred_at, true)}</td><td>{L.userName(c.user_id)}</td><td>{c.event === 'sign_in' ? 'Connexion' : 'Déconnexion'}</td><td className="text-muted max-w-md truncate text-xs">{c.user_agent}</td></tr>)}
  </tbody></Table></Card>;
}

export default function Page() { return <Suspense><HistoryPage /></Suspense>; }
