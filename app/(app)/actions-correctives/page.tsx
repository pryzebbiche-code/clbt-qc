'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Badge, Button, Card, Empty, Field, Notice, PageHeader, Select, Table, Textarea } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { fetchAll, useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { CorrectiveAction } from '@/lib/types';
import { fmtDate } from '@/lib/utils';

const STATUS: Record<string, string> = { planned: 'Planifiée', in_progress: 'En cours', done: 'Réalisée', verified: 'Efficacité vérifiée' };
type Row = CorrectiveAction & { non_conformities: { number: string; unit_id: string | null; status: string } | null };

function ActionsPage() {
  const { can } = useApp();
  const L = useLookups();
  const late = useSearchParams().get('filtre') === 'retard';
  const [status, setStatus] = useState(late ? 'late' : 'open');
  const [comment, setComment] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const { data, reload } = useLiveQuery(async () => fetchAll<Row>((a, b) => supabaseBrowser().from('corrective_actions').select('*,non_conformities(number,unit_id,status)').order('due_date', { nullsFirst: false }).range(a, b) as never), []);
  const today = new Date(new Date().toDateString());
  const rows = (data ?? []).filter((r) => status === 'all' ? true : status === 'open' ? ['planned', 'in_progress'].includes(r.status) : status === 'late' ? !['done', 'verified'].includes(r.status) && r.due_date && new Date(r.due_date) < today : r.status === status);
  const update = async (r: Row, patch: Partial<CorrectiveAction>) => {
    setErr(null);
    const { error } = await supabaseBrowser().from('corrective_actions').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', r.id);
    if (error) setErr(error.message); else void reload();
  };
  return (
    <div>
      <PageHeader title="Actions correctives" description="Suivi des actions curatives, correctives et préventives liées aux non-conformités." />
      <Card className="mb-4 p-4"><Field label="Filtre" className="max-w-xs"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">À réaliser</option><option value="late">En retard</option><option value="done">Réalisées (efficacité à vérifier)</option><option value="verified">Efficacité vérifiée</option><option value="all">Toutes</option></Select></Field></Card>
      {err && <Notice tone="bad" className="mb-3">{err}</Notice>}
      {!rows.length ? <Empty>Aucune action.</Empty> : <Card><Table><thead><tr><th>NC</th><th>Type</th><th>Description</th><th>Responsable</th><th>Échéance</th><th>Statut</th><th /></tr></thead><tbody>
        {rows.map((r) => { const overdue = !['done', 'verified'].includes(r.status) && r.due_date && new Date(r.due_date) < today; const editable = can('nc.manage', r.non_conformities?.unit_id);
          return <tr key={r.id}><td className="font-medium">{r.non_conformities?.number}</td><td>{r.action_type}</td><td className="max-w-sm">{r.description}{r.efficacy_comment && <div className="text-muted text-xs">Efficacité : {r.efficacy_comment}</div>}</td>
            <td>{L.userName(r.responsible_id)}</td><td className={overdue ? 'text-bad font-semibold' : ''}>{fmtDate(r.due_date)}{overdue && ' ⚠'}</td>
            <td><Badge tone={r.status === 'verified' ? 'ok' : r.status === 'done' ? 'info' : overdue ? 'bad' : 'warn'}>{STATUS[r.status]}</Badge></td>
            <td className="min-w-56">{editable && r.status !== 'verified' && <div className="grid gap-1">
              {r.status === 'planned' && <Button size="sm" variant="secondary" onClick={() => update(r, { status: 'in_progress' })}>Démarrer</Button>}
              {(r.status === 'planned' || r.status === 'in_progress') && <Button size="sm" onClick={() => update(r, { status: 'done', done_at: new Date().toISOString() })}>Marquer réalisée</Button>}
              {r.status === 'done' && <><Textarea rows={2} placeholder="Vérification de l’efficacité" value={comment[r.id] ?? ''} onChange={(e) => setComment({ ...comment, [r.id]: e.target.value })} />
                <Button size="sm" variant="success" disabled={(comment[r.id] ?? '').trim().length < 3} onClick={() => update(r, { status: 'verified', efficacy_verified: true, efficacy_comment: comment[r.id] })}>Efficacité vérifiée</Button></>}
            </div>}</td></tr>; })}
      </tbody></Table></Card>}
    </div>
  );
}
export default function Page() { return <Suspense><ActionsPage /></Suspense>; }
