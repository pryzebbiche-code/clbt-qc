'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Plus, Save, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Empty, Field, Input, Modal, Notice, PageHeader, Select, Table, Textarea } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { RunBadge } from '@/components/status';
import { fetchAll, useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { NC_STATUS_LABEL, RUN_STATUS_LABEL, type CorrectiveAction, type NonConformity, type Run } from '@/lib/types';
import { fmtDate } from '@/lib/utils';

const FIELDS: [keyof NonConformity, string][] = [
  ['description', 'Description'], ['cause_analysis', 'Analyse des causes'], ['check_control', 'Vérification du contrôle'], ['check_reagent', 'Vérification du réactif'],
  ['check_calibration', 'Vérification de la calibration'], ['check_maintenance', 'Maintenance'], ['handling_error', 'Erreur de manipulation'], ['new_control_result', 'Nouveau contrôle (résultat)'],
  ['patient_impact', 'Évaluation de l’impact sur les résultats des patients'], ['biologist_decision', 'Décision du biologiste'], ['effectiveness_check', 'Vérification de l’efficacité'],
];
const DECISIONS = [['investigation', 'Série en investigation'], ['validated', 'Série validée'], ['validated_after_corrective_action', 'Série validée après action corrective'], ['rejected_confirmed', 'Rejet confirmé']];

function NcPage() {
  const { ref, can } = useApp();
  const L = useLookups();
  const runFilter = useSearchParams().get('run');
  const [status, setStatus] = useState('open');
  const [edit, setEdit] = useState<NonConformity | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, reload } = useLiveQuery(async () => fetchAll<NonConformity>((a, b) => {
    let q = supabaseBrowser().from('non_conformities').select('*').order('opened_at', { ascending: false });
    if (status === 'open') q = q.neq('status', 'closed'); else if (status) q = q.eq('status', status);
    if (runFilter) q = q.eq('run_id', runFilter);
    return q.range(a, b) as never;
  }), [status, runFilter], { tables: ['non_conformities'] });
  useEffect(() => { if (runFilter && data?.length === 1) setEdit(data[0]); }, [runFilter, data]);
  return (
    <div>
      <PageHeader title="Non-conformités" description="Fiches ouvertes automatiquement lors d’un rejet, ou créées manuellement. La décision finale appartient au personnel habilité."
        actions={can('nc.manage') && <Button onClick={() => setCreating(true)}><Plus />Nouvelle non-conformité</Button>} />
      <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-3">
        <Field label="Statut"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Non clôturées</option><option value="">Toutes</option>{Object.entries(NC_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      </CardBody></Card>
      {!data?.length ? <Empty>Aucune non-conformité.</Empty> : (
        <Card><Table><thead><tr><th>N°</th><th>Ouverture</th><th>Unité / automate</th><th>Paramètre</th><th>Description</th><th>Statut</th></tr></thead><tbody>
          {data.map((n) => <tr key={n.id} className="cursor-pointer hover:bg-sky/50 dark:hover:bg-white/5" onClick={() => setEdit(n)}>
            <td className="font-medium">{n.number}{n.is_demo && <Badge tone="warn" className="ml-1">démo</Badge>}</td><td>{fmtDate(n.opened_at)}</td>
            <td>{n.unit_id && L.units.get(n.unit_id)?.name}<div className="text-muted text-xs">{n.instrument_id && L.instruments.get(n.instrument_id)?.name}</div></td>
            <td>{n.parameter_id && L.parameters.get(n.parameter_id)?.name}</td><td className="max-w-md truncate">{n.description}</td>
            <td><Badge tone={n.status === 'closed' ? 'ok' : n.status === 'open' ? 'bad' : 'warn'}>{NC_STATUS_LABEL[n.status]}</Badge></td></tr>)}
        </tbody></Table></Card>
      )}
      {edit && <NcEditor nc={edit} onClose={() => { setEdit(null); void reload(); }} />}
      <Modal open={creating} onClose={() => setCreating(false)} title="Nouvelle non-conformité"><NcCreate units={ref.units.filter((u) => can('nc.manage', u.id))} onDone={() => { setCreating(false); void reload(); }} /></Modal>
    </div>
  );
}

function NcCreate({ units, onDone }: { units: { id: string; name: string }[]; onDone: () => void }) {
  const { ref, session } = useApp();
  const [f, setF] = useState({ unit_id: '', instrument_id: '', parameter_id: '', description: '' }); const [err, setErr] = useState<string | null>(null);
  return <div className="grid gap-3">
    <Field label="Unité" required><Select value={f.unit_id} onChange={(e) => setF({ ...f, unit_id: e.target.value })}><option value="">—</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
    <Field label="Automate"><Select value={f.instrument_id} onChange={(e) => setF({ ...f, instrument_id: e.target.value })}><option value="">—</option>{ref.instruments.filter((i) => i.unit_id === f.unit_id).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select></Field>
    <Field label="Paramètre"><Select value={f.parameter_id} onChange={(e) => setF({ ...f, parameter_id: e.target.value })}><option value="">—</option>{ref.parameters.filter((p) => p.unit_id === f.unit_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
    <Field label="Description" required><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
    {err && <Notice tone="bad">{err}</Notice>}
    <Button disabled={!f.unit_id || f.description.trim().length < 3} onClick={async () => {
      const { error } = await supabaseBrowser().from('non_conformities').insert({ ...f, instrument_id: f.instrument_id || null, parameter_id: f.parameter_id || null, opened_by: session.id });
      if (error) setErr(error.message); else onDone();
    }}><Save />Créer</Button>
  </div>;
}

function NcEditor({ nc, onClose }: { nc: NonConformity; onClose: () => void }) {
  const { can, ref } = useApp();
  const L = useLookups();
  const [f, setF] = useState<NonConformity>(nc);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [actions, setActions] = useState<CorrectiveAction[]>([]);
  const [na, setNa] = useState({ description: '', action_type: 'corrective', due_date: '', responsible_id: '' });
  const [decision, setDecision] = useState({ value: 'investigation', comment: '' });
  const editable = can('nc.manage', nc.unit_id) && nc.status !== 'closed';
  const sb = supabaseBrowser();
  const loadSub = async () => {
    const [{ data: a }, r] = await Promise.all([sb.from('corrective_actions').select('*').eq('nc_id', nc.id).order('created_at'), nc.run_id ? sb.from('analytical_runs').select('*').eq('id', nc.run_id).maybeSingle() : Promise.resolve({ data: null })]);
    setActions((a ?? []) as CorrectiveAction[]); setRun((r.data ?? null) as Run | null);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void loadSub(); }, [nc.id]);
  const save = async (newStatus?: NonConformity['status']) => {
    const patch: Partial<NonConformity> = Object.fromEntries(FIELDS.map(([k]) => [k, f[k]]));
    if (newStatus) patch.status = newStatus;
    const { error } = await sb.from('non_conformities').update(patch).eq('id', nc.id);
    setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: newStatus === 'closed' ? 'Non-conformité clôturée.' : 'Enregistré.' });
    if (!error && newStatus) setF({ ...f, status: newStatus });
  };
  return (
    <Modal wide open onClose={onClose} title={<span className="inline-flex items-center gap-2"><ShieldAlert className="size-5 text-bad" />{nc.number} — {NC_STATUS_LABEL[f.status]}</span>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="grid gap-3">
          <div className="text-muted text-sm">{[nc.unit_id && L.units.get(nc.unit_id)?.name, nc.instrument_id && L.instruments.get(nc.instrument_id)?.name, nc.parameter_id && L.parameters.get(nc.parameter_id)?.name, `ouverte le ${fmtDate(nc.opened_at, true)}`].filter(Boolean).join(' · ')}</div>
          {FIELDS.map(([k, label]) => <Field key={k} label={label} required={k === 'description' || k === 'biologist_decision'}><Textarea disabled={!editable} value={(f[k] as string) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} rows={k === 'description' ? 3 : 2} /></Field>)}
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          {editable && <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => save()}><Save />Enregistrer</Button>
            {(['investigation', 'action', 'verification'] as const).filter((s) => s !== f.status).map((s) => <Button key={s} variant="outline" onClick={() => save(s)}>→ {NC_STATUS_LABEL[s]}</Button>)}
            {can('nc.close', nc.unit_id) && <Button variant="success" onClick={() => save('closed')}>Clôturer</Button>}
          </div>}
        </div>
        <div className="grid content-start gap-4">
          {run && <Card><CardHeader title="Validation analytique de la série" description={<>Série {run.run_code} · {fmtDate(run.run_at, true)}</>} />
            <CardBody className="grid gap-3 text-sm"><RunBadge status={run.status} decision={run.decision} />
              {can('runs.validate', nc.unit_id) && <>
                <Field label="Décision"><Select value={decision.value} onChange={(e) => setDecision({ ...decision, value: e.target.value })}>{DECISIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Commentaire"><Textarea value={decision.comment} onChange={(e) => setDecision({ ...decision, comment: e.target.value })} /></Field>
                <Button onClick={async () => { const { error } = await sb.rpc('decide_run', { p_run: run.id, p_decision: decision.value, p_comment: decision.comment || null, p_parameter: nc.parameter_id });
                  setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: `Décision enregistrée : ${RUN_STATUS_LABEL[decision.value]}` }); void loadSub(); }}>Enregistrer la décision</Button>
              </>}
              <p className="text-muted text-xs">Sans connexion au SIL, l’application n’empêche pas la diffusion des résultats patients : la décision doit être appliquée dans le SIL.</p>
            </CardBody></Card>}
          <Card><CardHeader title="Actions correctives" />
            <CardBody className="grid gap-2 text-sm">
              {!actions.length && <p className="text-muted">Aucune action.</p>}
              {actions.map((a) => <div key={a.id} className="rounded-lg border border-app p-2"><div className="flex justify-between gap-2"><b>{a.action_type === 'curative' ? 'Curative' : a.action_type === 'preventive' ? 'Préventive' : 'Corrective'}</b><Badge tone={a.status === 'verified' ? 'ok' : a.status === 'done' ? 'info' : 'warn'}>{a.status}</Badge></div>
                <div>{a.description}</div><div className="text-muted text-xs">{L.userName(a.responsible_id)} · échéance {fmtDate(a.due_date)}</div></div>)}
              {editable && <div className="grid gap-2 border-t border-app pt-2">
                <Select value={na.action_type} onChange={(e) => setNa({ ...na, action_type: e.target.value })}><option value="curative">Curative</option><option value="corrective">Corrective</option><option value="preventive">Préventive</option></Select>
                <Textarea placeholder="Description de l’action" value={na.description} onChange={(e) => setNa({ ...na, description: e.target.value })} />
                <Select value={na.responsible_id} onChange={(e) => setNa({ ...na, responsible_id: e.target.value })}><option value="">Responsable…</option>{ref.profiles.filter((p) => p.status === 'active').map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</Select>
                <Input type="date" value={na.due_date} onChange={(e) => setNa({ ...na, due_date: e.target.value })} />
                <Button size="sm" disabled={na.description.trim().length < 3} onClick={async () => {
                  const { error } = await sb.from('corrective_actions').insert({ nc_id: nc.id, ...na, due_date: na.due_date || null, responsible_id: na.responsible_id || null });
                  if (error) setMsg({ tone: 'bad', text: error.message }); else { setNa({ description: '', action_type: 'corrective', due_date: '', responsible_id: '' }); void loadSub(); }
                }}><Plus />Ajouter l’action</Button>
              </div>}
            </CardBody></Card>
        </div>
      </div>
    </Modal>
  );
}

export default function Page() { return <Suspense><NcPage /></Suspense>; }
