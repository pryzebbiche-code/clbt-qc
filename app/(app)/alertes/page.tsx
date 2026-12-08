'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge, Button, Card, CardBody, Empty, Field, Modal, Notice, PageHeader, Select, Textarea } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { SeverityBadge } from '@/components/status';
import { useLiveQuery, fetchAll } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { RULE_DEFINITIONS, type RuleCode } from '@/lib/qc/rules';
import { ALERT_STATUS_LABEL, type Alert } from '@/lib/types';
import { fmtDate } from '@/lib/utils';

const KIND: Record<string, string> = { westgard: 'Règle de Westgard', drift: 'Dérive', shift: 'Décalage de moyenne', imprecision: 'Imprécision', cv_exceeded: 'CV > objectif', missing_control: 'Contrôle non réalisé', incomplete_run: 'Série incomplète', lot_expiring: 'Lot proche de la péremption', lot_expired: 'Lot périmé', maintenance_due: 'Maintenance programmée', nc_open: 'NC non clôturée', retrospective_entry: 'Saisie rétrospective', qualitative_fail: 'Contrôle qualitatif' };
const NEXT: Record<string, { to: Alert['status']; label: string }[]> = {
  new: [{ to: 'acknowledged', label: 'Prendre en charge' }, { to: 'in_progress', label: 'Mettre en cours' }],
  acknowledged: [{ to: 'in_progress', label: 'Mettre en cours' }, { to: 'resolved', label: 'Résoudre' }],
  in_progress: [{ to: 'resolved', label: 'Résoudre' }], resolved: [{ to: 'closed', label: 'Clôturer' }], closed: [],
};

export default function AlertesPage() {
  const { ref, can } = useApp();
  const L = useLookups();
  const [status, setStatus] = useState('active'); const [severity, setSeverity] = useState(''); const [unit, setUnit] = useState(''); const [kind, setKind] = useState('');
  const [open, setOpen] = useState<Alert | null>(null);
  const [comment, setComment] = useState(''); const [err, setErr] = useState<string | null>(null);
  const { data, reload } = useLiveQuery(async () => fetchAll<Alert>((a, b) => {
    let q = supabaseBrowser().from('alerts').select('*').order('created_at', { ascending: false });
    if (status === 'active') q = q.in('status', ['new', 'acknowledged', 'in_progress']); else if (status) q = q.eq('status', status);
    if (severity) q = q.eq('severity', severity); if (unit) q = q.eq('unit_id', unit); if (kind) q = q.eq('kind', kind);
    return q.range(a, b) as never;
  }, 5000), [status, severity, unit, kind], { tables: ['alerts'] });
  const act = async (a: Alert, to: Alert['status']) => {
    setErr(null);
    const { error } = await supabaseBrowser().rpc('update_alert_status', { p_alert: a.id, p_status: to, p_comment: comment || null, p_assign: null });
    if (error) { setErr(error.message); return; }
    setComment(''); setOpen(null); void reload();
  };
  const list = data ?? [];
  return (
    <div>
      <PageHeader title="Centre d’alertes" description="Alertes persistées en base, générées par le serveur lors de la saisie et par la tâche planifiée quotidienne." />
      <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Statut"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="active">Actives (nouvelle, prise en charge, en cours)</option><option value="">Toutes</option>{Object.entries(ALERT_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Gravité"><Select value={severity} onChange={(e) => setSeverity(e.target.value)}><option value="">Toutes</option><option value="critical">Critique</option><option value="warning">Avertissement</option><option value="info">Information</option></Select></Field>
        <Field label="Unité"><Select value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">Toutes</option>{ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Type"><Select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Tous</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      </CardBody></Card>
      <div className="mb-3 flex items-center gap-2 text-sm"><Bell className="size-4 text-medical" /><b>{list.length}</b> alerte(s)</div>
      {!list.length ? <Empty>Aucune alerte pour ces filtres.</Empty> : (
        <div className="grid gap-2">
          {list.map((a) => (
            <Card key={a.id} className="cursor-pointer p-4 transition hover:shadow-md" onClick={() => { setOpen(a); setComment(''); setErr(null); }}>
              <div className="flex flex-wrap items-start gap-3">
                <SeverityBadge severity={a.severity} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{a.title}</div>
                  <div className="text-muted text-sm">{[a.unit_id && L.units.get(a.unit_id)?.name, a.instrument_id && L.instruments.get(a.instrument_id)?.name, a.control_level_id && L.levelLabel(a.control_level_id)].filter(Boolean).join(' · ')}</div>
                  {a.message && <div className="text-muted mt-1 line-clamp-2 text-sm">{a.message}</div>}
                </div>
                <div className="text-right text-xs"><Badge tone={a.status === 'new' ? 'bad' : a.status === 'closed' || a.status === 'resolved' ? 'ok' : 'warn'}>{ALERT_STATUS_LABEL[a.status]}</Badge><div className="text-muted mt-1">{fmtDate(a.created_at, true)}</div>{a.is_demo && <Badge tone="warn" className="mt-1">démo</Badge>}</div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''}>
        {open && <div className="grid gap-4 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            {[['Type', KIND[open.kind] ?? open.kind], ['Gravité', <SeverityBadge key="s" severity={open.severity} />], ['Statut', ALERT_STATUS_LABEL[open.status]], ['Date et heure', fmtDate(open.created_at, true)],
              ['Unité', open.unit_id ? L.units.get(open.unit_id)?.name : '—'], ['Automate', open.instrument_id ? L.instruments.get(open.instrument_id)?.name : '—'],
              ['Paramètre / niveau', open.control_level_id ? L.levelLabel(open.control_level_id) : open.parameter_id ? L.parameters.get(open.parameter_id)?.name : '—'],
              ['Résultat / Z-score', open.value !== null ? `${open.value} · Z = ${open.z !== null ? Number(open.z).toFixed(2) : '—'}` : '—'],
              ['Règle violée', open.rule_code ? `${RULE_DEFINITIONS[open.rule_code as RuleCode]?.label ?? open.rule_code} — ${RULE_DEFINITIONS[open.rule_code as RuleCode]?.description ?? ''}` : '—'],
              ['Type d’erreur suspectée', open.suspected_error === 'random' ? 'Aléatoire' : open.suspected_error === 'systematic' ? 'Systématique' : open.suspected_error === 'trend' ? 'Tendance' : '—'],
              ['Responsable', L.userName(open.assigned_to)]].map(([k, v], i) => <div key={i}><div className="text-muted text-xs">{k}</div><div className="font-medium">{v}</div></div>)}
          </div>
          {open.message && <p>{open.message}</p>}
          {open.possible_causes.length > 0 && <div><div className="mb-1 font-semibold">Causes possibles</div><ul className="list-disc pl-5">{open.possible_causes.map((c, i) => <li key={i}>{c}</li>)}</ul></div>}
          {open.recommended_actions.length > 0 && <div><div className="mb-1 font-semibold">Actions recommandées</div><ul className="list-disc pl-5">{open.recommended_actions.map((c, i) => <li key={i}>{c}</li>)}</ul></div>}
          {open.resolution_comment && <Notice>Commentaire : {open.resolution_comment}</Notice>}
          {open.run_id && <Link className="text-medical hover:underline" href={`/non-conformites?run=${open.run_id}`}>Voir la non-conformité associée</Link>}
          {can('alerts.manage', open.unit_id) && NEXT[open.status].length > 0 && <>
            <Field label="Commentaire (obligatoire pour résoudre ou clôturer)"><Textarea value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
            {err && <Notice tone="bad">{err}</Notice>}
            <div className="flex flex-wrap justify-end gap-2">{NEXT[open.status].map((n) => <Button key={n.to} variant={n.to === 'closed' || n.to === 'resolved' ? 'success' : 'default'} onClick={() => act(open, n.to)}><CheckCheck />{n.label}</Button>)}</div>
          </>}
        </div>}
      </Modal>
    </div>
  );
}
