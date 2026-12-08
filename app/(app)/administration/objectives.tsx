'use client';
import { useState } from 'react';
import { Pencil, Save } from 'lucide-react';
import { Button, Card, CardHeader, Field, Input, Modal, Notice, Select, Table } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { ControlTarget } from '@/lib/types';

export function ObjectivesPanel() {
  const { ref, can, reloadRef, session } = useApp();
  const L = useLookups();
  const [unit, setUnit] = useState('');
  const [edit, setEdit] = useState<(Partial<ControlTarget> & { control_level_id: string }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const levels = ref.levels.filter((l) => l.kind === 'quantitative' && (!unit || L.instruments.get(l.instrument_id)?.unit_id === unit));
  const save = async () => {
    if (!edit) return;
    const n = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.')));
    const body = { control_level_id: edit.control_level_id, tea_percent: n(edit.tea_percent), tea_source: edit.tea_source || null, reference_value: n(edit.reference_value), reference_source: edit.reference_source || null, cv_target: n(edit.cv_target), updated_by: session.id, updated_at: new Date().toISOString() };
    if (body.tea_percent !== null && !body.tea_source) { setErr('La source de la TEa est obligatoire (documentation).'); return; }
    if (body.reference_value !== null && !body.reference_source) { setErr('La source de la valeur de référence est obligatoire.'); return; }
    const { error } = await supabaseBrowser().from('control_targets').upsert(body);
    if (error) setErr(error.message); else { setEdit(null); await reloadRef(); }
  };
  return <div className="grid gap-4">
    <Notice>Objectifs utilisés pour le biais, l’erreur totale et le Sigma. La TEa et sa source (exigences réglementaires, variabilité biologique, état de l’art…) sont définies et documentées par le laboratoire ; aucune valeur n’est préremplie par l’application.</Notice>
    <Card>
      <CardHeader title="Objectifs analytiques par niveau" actions={<Select className="h-8 w-56" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">Toutes les unités</option>{ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>} />
      <Table><thead><tr><th>Niveau</th><th>Automate</th><th className="text-right">TEa %</th><th>Source TEa</th><th className="text-right">Référence</th><th>Source référence</th><th className="text-right">CV objectif %</th><th /></tr></thead>
        <tbody>{levels.map((l) => { const o = ref.objectives.find((x) => x.control_level_id === l.id); const unitId = L.instruments.get(l.instrument_id)?.unit_id;
          return <tr key={l.id}><td className="font-medium">{L.levelLabel(l.id)}</td><td className="text-muted">{L.instruments.get(l.instrument_id)?.name}</td><td className="text-right tabular">{o?.tea_percent ?? '—'}</td><td className="text-xs">{o?.tea_source ?? '—'}</td>
            <td className="text-right tabular">{o?.reference_value ?? '—'}</td><td className="text-xs">{o?.reference_source ?? '—'}</td><td className="text-right tabular">{o?.cv_target ?? '—'}</td>
            <td>{can('config.manage', unitId) && <Button size="icon" variant="ghost" onClick={() => { setErr(null); setEdit({ control_level_id: l.id, ...o }); }} aria-label="Modifier"><Pencil /></Button>}</td></tr>; })}</tbody></Table>
    </Card>
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Objectifs — ${L.levelLabel(edit.control_level_id)}` : ''}>
      {edit && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="TEa (%)"><Input inputMode="decimal" value={edit.tea_percent ?? ''} onChange={(e) => setEdit({ ...edit, tea_percent: e.target.value as unknown as number })} /></Field>
        <Field label="Source de la TEa"><Input value={edit.tea_source ?? ''} onChange={(e) => setEdit({ ...edit, tea_source: e.target.value })} /></Field>
        <Field label="Valeur de référence (biais)"><Input inputMode="decimal" value={edit.reference_value ?? ''} onChange={(e) => setEdit({ ...edit, reference_value: e.target.value as unknown as number })} /></Field>
        <Field label="Source de la référence" hint="Moyenne de pairs, matériau de référence…"><Input value={edit.reference_source ?? ''} onChange={(e) => setEdit({ ...edit, reference_source: e.target.value })} /></Field>
        <Field label="CV objectif (%)" hint="Déclenche l’alerte « CV supérieur à l’objectif »"><Input inputMode="decimal" value={edit.cv_target ?? ''} onChange={(e) => setEdit({ ...edit, cv_target: e.target.value as unknown as number })} /></Field>
        {err && <Notice tone="bad" className="sm:col-span-2">{err}</Notice>}
        <div className="flex justify-end sm:col-span-2"><Button onClick={save}><Save />Enregistrer</Button></div>
      </div>}
    </Modal>
  </div>;
}
