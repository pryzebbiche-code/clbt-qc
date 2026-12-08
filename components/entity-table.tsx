'use client';
import { useState, type ReactNode } from 'react';
import { Pencil, Plus, Save } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, Notice, Select, Table, Textarea } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';

export interface Column<T> {
  key: keyof T & string; label: string; type?: 'text' | 'number' | 'date' | 'datetime' | 'select' | 'bool' | 'textarea';
  options?: { value: string; label: string }[]; required?: boolean; hideInTable?: boolean; render?: (row: T) => ReactNode; hint?: string; default?: unknown;
}

/** Table CRUD générique (insertion / modification ; jamais de suppression : désactivation via le champ « actif »). Les droits sont appliqués par RLS. */
export function EntityTable<T extends { id: string }>({ title, description, table, rows, columns, canEdit, onChanged, extra, toPayload, computed = [] }: {
  title: string; description?: ReactNode; table: string; rows: T[]; columns: Column<T>[]; canEdit: boolean; onChanged: () => void; extra?: ReactNode;
  computed?: { label: string; render: (row: T) => ReactNode }[];
  toPayload?: (v: Record<string, unknown>) => Record<string, unknown>;
}) {
  const [edit, setEdit] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const open = (row?: T) => { setErr(null); setEdit(row ? { ...row } : Object.fromEntries(columns.map((c) => [c.key, c.default ?? (c.type === 'bool' ? true : '')]))); };
  const save = async () => {
    if (!edit) return;
    for (const c of columns) if (c.required && (edit[c.key] === '' || edit[c.key] === null || edit[c.key] === undefined)) { setErr(`Champ obligatoire : ${c.label}`); return; }
    const payload: Record<string, unknown> = {};
    for (const c of columns) {
      let v = edit[c.key];
      if (v === '') v = null;
      if (c.type === 'number' && v !== null && v !== undefined) { v = Number(String(v).replace(',', '.')); if (!Number.isFinite(v)) { setErr(`Nombre invalide : ${c.label}`); return; } }
      if (c.type === 'datetime' && v) v = new Date(String(v)).toISOString();
      payload[c.key] = v;
    }
    const body = toPayload ? toPayload(payload) : payload;
    const sb = supabaseBrowser();
    const { error } = edit.id ? await sb.from(table).update(body).eq('id', edit.id as string) : await sb.from(table).insert(body);
    if (error) { setErr(error.code === '42501' || /row-level security/.test(error.message) ? 'Action non autorisée pour votre profil.' : error.code === '23505' ? 'Doublon : cet élément existe déjà.' : error.message); return; }
    setEdit(null); onChanged();
  };
  const filtered = rows.filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
  const display = (c: Column<T>, r: T) => {
    if (c.render) return c.render(r);
    const v = r[c.key] as unknown;
    if (c.type === 'bool') return v ? <Badge tone="ok">Oui</Badge> : <Badge tone="missing">Non</Badge>;
    if (c.type === 'select') return c.options?.find((o) => o.value === v)?.label ?? (v as string) ?? '—';
    if (c.type === 'date' && v) return new Date(String(v)).toLocaleDateString('fr-FR');
    if (c.type === 'datetime' && v) return new Date(String(v)).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
    return v === null || v === undefined || v === '' ? '—' : String(v);
  };
  return (
    <Card>
      <CardHeader title={title} description={description} actions={<><Input className="h-8 w-44" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />{extra}{canEdit && <Button size="sm" onClick={() => open()}><Plus />Ajouter</Button>}</>} />
      {!filtered.length ? <div className="p-5"><Empty>Aucun élément.</Empty></div> : (
        <Table><thead><tr>{columns.filter((c) => !c.hideInTable).map((c) => <th key={c.key}>{c.label}</th>)}{computed.map((c) => <th key={c.label}>{c.label}</th>)}{canEdit && <th />}</tr></thead>
          <tbody>{filtered.map((r) => <tr key={r.id}>{columns.filter((c) => !c.hideInTable).map((c) => <td key={c.key}>{display(c, r)}</td>)}{computed.map((c) => <td key={c.label}>{c.render(r)}</td>)}{canEdit && <td className="text-right"><Button size="icon" variant="ghost" onClick={() => open(r)} aria-label="Modifier"><Pencil /></Button></td>}</tr>)}</tbody></Table>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Modifier — ${title}` : `Ajouter — ${title}`}>
        {edit && <div className="grid gap-3 sm:grid-cols-2">
          {columns.map((c) => {
            const v = edit[c.key];
            const set = (x: unknown) => setEdit({ ...edit, [c.key]: x });
            return <Field key={c.key} label={c.label} required={c.required} hint={c.hint} className={c.type === 'textarea' ? 'sm:col-span-2' : ''}>
              {c.type === 'select' ? <Select value={(v as string) ?? ''} onChange={(e) => set(e.target.value)}><option value="">—</option>{c.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                : c.type === 'bool' ? <label className="inline-flex h-10 items-center gap-2"><input type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked)} />{v ? 'Oui' : 'Non'}</label>
                : c.type === 'textarea' ? <Textarea value={(v as string) ?? ''} onChange={(e) => set(e.target.value)} />
                : <Input type={c.type === 'number' ? 'text' : c.type === 'date' ? 'date' : c.type === 'datetime' ? 'datetime-local' : 'text'} inputMode={c.type === 'number' ? 'decimal' : undefined}
                    value={c.type === 'datetime' && v ? new Date(String(v)).toISOString().slice(0, 16) : c.type === 'date' && v ? String(v).slice(0, 10) : (v as string | number) ?? ''} onChange={(e) => set(e.target.value)} />}
            </Field>;
          })}
          {err && <Notice tone="bad" className="sm:col-span-2">{err}</Notice>}
          <div className="flex justify-end gap-2 sm:col-span-2"><Button variant="secondary" onClick={() => setEdit(null)}>Annuler</Button><Button onClick={save}><Save />Enregistrer</Button></div>
        </div>}
      </Modal>
    </Card>
  );
}
