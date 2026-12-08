'use client';
import { useMemo, useState } from 'react';
import { CheckCircle2, Calculator, Plus } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Empty, Field, Input, Modal, Notice, Select, Table, Textarea } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { supabaseBrowser } from '@/lib/supabase/client';
import { loadResults, type ResultRow } from '@/lib/qc/series';
import { describe, fmt } from '@/lib/qc/stats';
import { SOURCE_LABEL } from '@/lib/types';
import { fmtDate, toLocalInput } from '@/lib/utils';

export function TargetsPanel() {
  const { ref, can, reloadRef, session } = useApp();
  const L = useLookups();
  const [unit, setUnit] = useState(''); const [levelId, setLevelId] = useState('');
  const [manual, setManual] = useState(false); const [establish, setEstablish] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const levels = ref.levels.filter((l) => l.kind === 'quantitative' && (!unit || L.instruments.get(l.instrument_id)?.unit_id === unit));
  const level = L.levels.get(levelId);
  const versions = ref.targets.filter((t) => t.control_level_id === levelId).sort((a, b) => b.version - a.version);
  const unitId = level ? L.instruments.get(level.instrument_id)?.unit_id : undefined;
  const nextVersion = (versions[0]?.version ?? 0) + 1;
  const approve = async (id: string) => {
    const just = window.prompt('Justification de l’approbation (traçabilité) :');
    if (!just || just.trim().length < 3) return;
    const { error } = await supabaseBrowser().rpc('approve_target_version', { p_version: id, p_justification: just });
    setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: 'Version approuvée ; la version précédente reste dans l’historique avec sa date de fin.' });
    await reloadRef();
  };
  const create = async (v: { mean: number; sd: number; source: string; source_detail: string; effective_from: string; justification: string; observation_from?: string; observation_to?: string; n_used?: number }, exclusions: { result_id: string; reason: string }[] = []) => {
    const sb = supabaseBrowser();
    const { data, error } = await sb.from('target_versions').insert({ control_level_id: levelId, version: nextVersion, ...v, effective_from: new Date(v.effective_from).toISOString(), created_by: session.id }).select('id').single();
    if (error) { setMsg({ tone: 'bad', text: error.message }); return false; }
    if (exclusions.length) {
      const { error: e2 } = await sb.from('target_exclusions').insert(exclusions.map((x) => ({ ...x, target_version_id: data.id, excluded_by: session.id })));
      if (e2) { setMsg({ tone: 'bad', text: `Version créée mais exclusions non enregistrées : ${e2.message}` }); return false; }
    }
    setMsg({ tone: 'ok', text: `Version v${nextVersion} créée en brouillon : elle doit être approuvée par un biologiste habilité avant utilisation.` });
    await reloadRef(); return true;
  };
  return (
    <div className="grid gap-4">
      <Notice>Les valeurs cibles ne sont <b>jamais</b> recalculées automatiquement. Chaque version est datée, justifiée, approuvée puis figée ; une nouvelle version clôt la précédente à sa date d’entrée en vigueur. Les résultats sont toujours évalués avec la version en vigueur à la date de la série.</Notice>
      <Card><CardBody className="grid gap-3 sm:grid-cols-3">
        <Field label="Unité"><Select value={unit} onChange={(e) => { setUnit(e.target.value); setLevelId(''); }}><option value="">Toutes</option>{ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Niveau de contrôle" className="sm:col-span-2"><Select value={levelId} onChange={(e) => setLevelId(e.target.value)}><option value="">Sélectionner…</option>{levels.map((l) => <option key={l.id} value={l.id}>{L.levelLabel(l.id)} — {L.instruments.get(l.instrument_id)?.name} — lot {L.lots.get(l.control_lot_id)?.lot_number}</option>)}</Select></Field>
      </CardBody></Card>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {!level ? <Empty>Sélectionner un niveau.</Empty> : (
        <Card>
          <CardHeader title={`Versions de cible — ${L.levelLabel(level.id)}`} description={`${L.instruments.get(level.instrument_id)?.name} · lot ${L.lots.get(level.control_lot_id)?.lot_number}`}
            actions={can('config.manage', unitId) && <><Button size="sm" variant="secondary" onClick={() => setEstablish(true)}><Calculator />Établir sur une période</Button><Button size="sm" onClick={() => setManual(true)}><Plus />Nouvelle version</Button></>} />
          <Table><thead><tr><th>Version</th><th className="text-right">Moyenne</th><th className="text-right">ET</th><th className="text-right">CV %</th><th>Source</th><th>En vigueur</th><th>Statut</th><th>Justification</th><th /></tr></thead>
            <tbody>{!versions.length ? <tr><td colSpan={9}><Empty>Aucune version.</Empty></td></tr> : versions.map((t) => <tr key={t.id}>
              <td className="font-medium">v{t.version}</td><td className="text-right tabular">{t.mean}</td><td className="text-right tabular">{t.sd}</td><td className="text-right tabular">{fmt(t.cv === null ? null : Number(t.cv))}</td>
              <td>{SOURCE_LABEL[t.source]}{t.source_detail && <div className="text-muted text-xs">{t.source_detail}</div>}{t.n_used && <div className="text-muted text-xs">n = {t.n_used} ({fmtDate(t.observation_from)} – {fmtDate(t.observation_to)})</div>}</td>
              <td className="text-xs">{fmtDate(t.effective_from, true)} → {t.effective_to ? fmtDate(t.effective_to, true) : '…'}</td>
              <td><Badge tone={t.status === 'approved' ? 'ok' : t.status === 'draft' ? 'warn' : 'missing'}>{t.status === 'approved' ? 'Approuvée' : t.status === 'draft' ? 'Brouillon' : 'Retirée'}</Badge>{t.approved_by && <div className="text-muted text-xs">{L.userName(t.approved_by)} · {fmtDate(t.approved_at)}</div>}</td>
              <td className="max-w-xs text-xs">{t.justification}</td>
              <td>{t.status === 'draft' && can('targets.approve', unitId) && <Button size="sm" variant="success" onClick={() => approve(t.id)}><CheckCircle2 />Approuver</Button>}</td></tr>)}</tbody></Table>
        </Card>
      )}
      <Modal open={manual} onClose={() => setManual(false)} title={`Nouvelle version v${nextVersion}`}><ManualForm onSubmit={async (v) => { if (await create(v)) setManual(false); }} /></Modal>
      {level && <Modal wide open={establish} onClose={() => setEstablish(false)} title={`Établir la cible — ${L.levelLabel(level.id)}`}><EstablishForm levelId={level.id} onSubmit={async (v, ex) => { if (await create(v, ex)) setEstablish(false); }} /></Modal>}
    </div>
  );
}

function ManualForm({ onSubmit }: { onSubmit: (v: { mean: number; sd: number; source: string; source_detail: string; effective_from: string; justification: string }) => void }) {
  const [f, setF] = useState({ mean: '', sd: '', source: 'manufacturer', source_detail: '', effective_from: toLocalInput(new Date()), justification: '' });
  const mean = Number(f.mean.replace(',', '.')), sd = Number(f.sd.replace(',', '.'));
  const ok = Number.isFinite(mean) && f.mean !== '' && sd > 0 && f.justification.trim().length >= 3;
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="Moyenne cible" required><Input inputMode="decimal" value={f.mean} onChange={(e) => setF({ ...f, mean: e.target.value })} /></Field>
    <Field label="Écart-type cible" required hint={sd > 0 && mean > 0 ? `CV = ${fmt(100 * sd / mean)} %` : 'Strictement positif'}><Input inputMode="decimal" value={f.sd} onChange={(e) => setF({ ...f, sd: e.target.value })} /></Field>
    <Field label="Source" required><Select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
    <Field label="Précision sur la source" hint="Notice fabricant, programme interlaboratoires…"><Input value={f.source_detail} onChange={(e) => setF({ ...f, source_detail: e.target.value })} /></Field>
    <Field label="Date d’entrée en vigueur" required><Input type="datetime-local" value={f.effective_from} onChange={(e) => setF({ ...f, effective_from: e.target.value })} /></Field>
    <Field label="Justification" required className="sm:col-span-2"><Textarea value={f.justification} onChange={(e) => setF({ ...f, justification: e.target.value })} /></Field>
    <div className="flex justify-end sm:col-span-2"><Button disabled={!ok} onClick={() => onSubmit({ ...f, mean, sd })}>Créer le brouillon</Button></div>
  </div>;
}

function EstablishForm({ levelId, onSubmit }: { levelId: string; onSubmit: (v: { mean: number; sd: number; source: string; source_detail: string; effective_from: string; justification: string; observation_from: string; observation_to: string; n_used: number }, ex: { result_id: string; reason: string }[]) => void }) {
  const [from, setFrom] = useState(new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<ResultRow[] | null>(null);
  const [ex, setEx] = useState<Record<string, string>>({});
  const [eff, setEff] = useState(toLocalInput(new Date())); const [just, setJust] = useState('');
  const kept = useMemo(() => (rows ?? []).filter((r) => r.value !== null && !(r.id in ex)), [rows, ex]);
  const d = describe(kept.map((r) => Number(r.value)));
  const missingReason = Object.values(ex).some((r) => r.trim().length < 3);
  return <div className="grid gap-3">
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Période d’observation — début"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
      <Field label="Fin"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      <div className="flex items-end"><Button variant="secondary" onClick={async () => { setRows(await loadResults([levelId], new Date(from + 'T00:00:00'), new Date(to + 'T23:59:59'))); setEx({}); }}>Charger les résultats</Button></div>
    </div>
    {rows && <>
      <Notice>Le biologiste peut exclure des résultats (erreur identifiée, valeur aberrante documentée). Chaque exclusion exige une justification et est tracée avec la version créée. Recommandation usuelle : au moins 20 résultats sur des séries distinctes.</Notice>
      <div className="grid gap-3 sm:grid-cols-4">{[['n retenus', d.n], ['Moyenne', fmt(d.mean, 3)], ['ET (n−1)', fmt(d.sd, 3)], ['CV %', fmt(d.cv)]].map(([k, v]) => <div key={String(k)} className="bg-surface-2 rounded-lg p-3"><div className="text-muted text-xs">{k}</div><div className="text-lg font-semibold tabular">{v}</div></div>)}</div>
      <div className="max-h-80 overflow-auto"><Table><thead><tr><th>Exclure</th><th>Date</th><th>Série</th><th className="text-right">Valeur</th><th>Justification de l’exclusion</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td><input type="checkbox" checked={r.id in ex} onChange={(e) => { const n = { ...ex }; if (e.target.checked) n[r.id] = ''; else delete n[r.id]; setEx(n); }} aria-label="Exclure" /></td>
          <td>{fmtDate(r.measured_at, true)}</td><td>{r.analytical_runs?.run_code}</td><td className="text-right tabular">{r.value}</td>
          <td>{r.id in ex && <Input className="h-8" placeholder="Motif (obligatoire)" value={ex[r.id]} onChange={(e) => setEx({ ...ex, [r.id]: e.target.value })} />}</td></tr>)}
      </tbody></Table></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Entrée en vigueur" required><Input type="datetime-local" value={eff} onChange={(e) => setEff(e.target.value)} /></Field>
        <Field label="Justification" required><Textarea value={just} onChange={(e) => setJust(e.target.value)} /></Field>
      </div>
      <div className="flex justify-end"><Button disabled={d.n < 2 || !d.sd || missingReason || just.trim().length < 3} onClick={() => onSubmit({ mean: Number(d.mean!.toPrecision(6)), sd: Number(d.sd!.toPrecision(6)), source: 'laboratory', source_detail: `Établie sur ${d.n} résultats`, effective_from: eff, justification: just, observation_from: new Date(from).toISOString(), observation_to: new Date(to + 'T23:59:59').toISOString(), n_used: d.n }, Object.entries(ex).map(([result_id, reason]) => ({ result_id, reason })))}>Créer la version (brouillon)</Button></div>
    </>}
  </div>;
}
