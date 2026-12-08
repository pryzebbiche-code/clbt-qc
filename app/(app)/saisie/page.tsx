'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CloudUpload, FileSpreadsheet, FlaskConical, LoaderCircle, Save, Table2, TriangleAlert } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Empty, Field, Input, Modal, Notice, PageHeader, Select, Table, Tabs } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { EvalBadge, RunBadge } from '@/components/status';
import { useOnline } from '@/lib/hooks';
import { ParamFile } from '@/components/param-file';
import { normalizeUnit, parseDecimal, parseTable } from '@/lib/qc/parse';
import { submitResults, type SubmitBody, type SubmitResult } from '@/lib/qc/submit';
import { RULE_DEFINITIONS, type RuleCode } from '@/lib/qc/rules';
import { QUAL_LABEL, type ControlLevel } from '@/lib/types';
import { cn, fmtDate, toLocalInput } from '@/lib/utils';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export default function SaisiePage() {
  const { ref, can } = useApp();
  const L = useLookups();
  const online = useOnline();
  const [tab, setTab] = useState<'single' | 'group' | 'file'>('group');
  const instruments = ref.instruments.filter((i) => i.active && can('results.enter', i.unit_id));
  const [instrumentId, setInstrumentId] = useState('');
  const [runCode, setRunCode] = useState('');
  const [runAt, setRunAt] = useState(toLocalInput(new Date()));
  const [reagentLot, setReagentLot] = useState('');
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<{ body: SubmitBody; levels: string[] } | null>(null);
  const instrument = L.instruments.get(instrumentId);
  useEffect(() => { if (!instrumentId && instruments.length === 1) setInstrumentId(instruments[0].id); }, [instruments, instrumentId]);
  useEffect(() => {
    if (instrumentId && !runCode) { const d = new Date(runAt); setRunCode(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-1`); }
  }, [instrumentId, runAt, runCode]);
  // Niveaux saisissables : actifs, lots actifs ou en évaluation (chevauchement de lots)
  const levels = useMemo(() => ref.levels.filter((l) => l.active && l.instrument_id === instrumentId && ['active', 'evaluation'].includes(L.lots.get(l.control_lot_id)?.status ?? '')), [ref.levels, instrumentId, L.lots]);

  const send = async (body: SubmitBody) => {
    setSaving(true); setResult(null);
    const r = await submitResults(body);
    setSaving(false);
    if (!r.ok && r.status === 409) { setConfirm({ body, levels: (r.details as string[]) ?? [] }); return null; }
    setResult(r);
    return r;
  };
  const base = () => ({ instrument_id: instrumentId, run_code: runCode.trim(), run_at: new Date(runAt).toISOString() });

  return (
    <div>
      <PageHeader title="Saisie des contrôles" description="Le Z-score et les règles sont recalculés et enregistrés par le serveur ; la prévisualisation est indicative."
        actions={<span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium', online ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' : 'bg-red-100 text-red-800')}>{online ? '● En ligne — enregistrement possible' : '✕ Hors ligne — enregistrement impossible'}</span>} />
      <Card className="mb-4"><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Automate" required>
          <Select value={instrumentId} onChange={(e) => { setInstrumentId(e.target.value); setResult(null); }}>
            <option value="">Sélectionner…</option>
            {ref.units.map((u) => { const list = instruments.filter((i) => i.unit_id === u.id); return list.length ? <optgroup key={u.id} label={u.name}>{list.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup> : null; })}
          </Select>
        </Field>
        {tab !== 'file' && <Field label="Série analytique" required hint="Identifiant unique de la série sur l’automate"><Input value={runCode} onChange={(e) => setRunCode(e.target.value)} maxLength={60} /></Field>}
        {tab !== 'file' && <Field label="Date et heure de la série" required><Input type="datetime-local" value={runAt} max={toLocalInput(new Date())} onChange={(e) => setRunAt(e.target.value)} /></Field>}
        <Field label="Lot de réactif (optionnel)">
          <Select value={reagentLot} onChange={(e) => setReagentLot(e.target.value)}>
            <option value="">—</option>{ref.reagentLots.filter((r) => r.active && (!r.instrument_id || r.instrument_id === instrumentId)).map((r) => <option key={r.id} value={r.id}>{r.reagent_name} · {r.lot_number}</option>)}
          </Select>
        </Field>
        <div className="flex items-end"><Tabs value={tab} onChange={setTab} items={[{ value: 'group', label: <span className="inline-flex items-center gap-1"><Table2 className="size-4" />Groupée</span> }, { value: 'single', label: <span className="inline-flex items-center gap-1"><FlaskConical className="size-4" />Individuelle</span> }, { value: 'file', label: <span className="inline-flex items-center gap-1"><FileSpreadsheet className="size-4" />Fichier par paramètre</span> }]} /></div>
      </CardBody></Card>

      {!instruments.length ? <Empty>Aucun automate accessible en saisie pour votre profil.</Empty>
        : !instrumentId ? <Empty>Sélectionner un automate.</Empty>
        : !levels.length ? <Empty>Aucun niveau de contrôle actif sur {instrument?.name}. Configurer les niveaux dans Administration.</Empty>
        : tab === 'file' ? <ParamFile key={instrumentId} instrumentId={instrumentId} levels={levels} reagentLot={reagentLot} online={online} />
        : tab === 'single' ? <SingleEntry levels={levels} runAt={new Date(runAt)} disabled={saving || !online || !runCode.trim()} saving={saving}
            onSubmit={(e) => send({ ...base(), entries: [{ ...e, reagent_lot_id: reagentLot || null }] })} />
        : <GroupEntry key={instrumentId} levels={levels} runAt={new Date(runAt)} disabled={saving || !online || !runCode.trim()} saving={saving}
            onSubmit={(entries) => send({ ...base(), entries: entries.map((e) => ({ ...e, reagent_lot_id: reagentLot || null })) })} />}

      {result && tab !== 'file' && <ResultPanel result={result} />}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Résultats déjà présents dans cette série">
        <p className="text-sm">Un résultat existe déjà pour : <b>{confirm?.levels.join(', ')}</b>.</p>
        <p className="text-muted mt-2 text-sm">Confirmer qu’il s’agit d’une <b>répétition</b> du contrôle : le résultat initial et ses violations sont conservés, la nouvelle mesure est enregistrée comme répétition. Sinon, modifier l’identifiant de série.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Annuler</Button>
          <Button onClick={async () => { const b = confirm!.body; setConfirm(null); await send({ ...b, confirm_repeats: true }); }}>Enregistrer comme répétition</Button>
        </div>
      </Modal>
    </div>
  );

  function ResultPanel({ result: r }: { result: SubmitResult }) {
    if (!r.ok) return <Notice tone="bad" className="mt-4"><b>Aucun résultat enregistré.</b> {r.error}{Array.isArray(r.details) && <ul className="mt-1 list-disc pl-5">{(r.details as string[]).map((d, i) => <li key={i}>{d}</li>)}</ul>}</Notice>;
    return (
      <Card className="mt-4">
        <CardHeader icon={<CheckCircle2 className="size-5 text-ok" />} title="Enregistrement confirmé dans la base" description={<>Série {runCode} · {fmtDate(new Date(runAt), true)} · statut de série <RunBadge status={r.runStatus} /></>} />
        <CardBody>
          <Table><thead><tr><th>Contrôle</th><th>Z-score</th><th>Statut</th><th>Règles</th></tr></thead><tbody>
            {r.summary.map((s) => <tr key={s.id}><td>{s.label}{s.is_repeat && <Badge className="ml-2" tone="info">répétition</Badge>}{s.later_points > 0 && <Badge className="ml-2" tone="warn">saisie rétrospective</Badge>}</td>
              <td className="tabular">{s.z === null ? '—' : s.z.toFixed(2)}</td><td><EvalBadge status={s.evaluation_status} /></td>
              <td>{s.violations.map((v) => <span key={v.rule} className={cn('mr-2 font-medium', v.severity === 'reject' ? 'text-bad' : 'text-amber-600')} title={RULE_DEFINITIONS[v.rule as RuleCode]?.description}>{RULE_DEFINITIONS[v.rule as RuleCode]?.label ?? v.rule}</span>)}</td></tr>)}
          </tbody></Table>
          {r.runStatus === 'rejected' && <Notice tone="bad" className="mt-3">Série rejetée : une non-conformité a été ouverte. Ne pas valider les résultats patients de la série avant décision du biologiste. L’application n’étant pas connectée au SIL, le blocage des résultats patients reste une action manuelle.</Notice>}
          {r.runStatus === 'incomplete' && <Notice tone="warn" className="mt-3">Série incomplète : tous les niveaux attendus n’ont pas été saisis. Elle n’est pas considérée comme conforme.</Notice>}
        </CardBody>
      </Card>
    );
  }
}

function SingleEntry({ levels, runAt, disabled, saving, onSubmit }: { levels: ControlLevel[]; runAt: Date; disabled: boolean; saving: boolean; onSubmit: (e: { control_level_id: string; value?: number; qualitative_value?: string; comment?: string; is_repeat?: boolean }) => Promise<unknown> }) {
  const L = useLookups();
  const params = [...new Set(levels.map((l) => l.parameter_id))].map((id) => L.parameters.get(id)!).filter(Boolean).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const [paramId, setParamId] = useState(''); const [levelId, setLevelId] = useState('');
  const [raw, setRaw] = useState(''); const [qual, setQual] = useState(''); const [comment, setComment] = useState(''); const [repeat, setRepeat] = useState(false);
  const lv = levels.filter((l) => l.parameter_id === paramId);
  const level = L.levels.get(levelId);
  const t = level ? L.currentTarget(level.id, runAt) : undefined;
  const parsed = parseDecimal(raw);
  const z = t && parsed.ok ? (parsed.value - Number(t.mean)) / Number(t.sd) : null;
  const lot = level ? L.lots.get(level.control_lot_id) : undefined;
  const expired = lot && new Date(lot.expiry_date) < new Date(runAt.toDateString());
  const submit = async () => {
    if (!level) return;
    const r = await onSubmit(level.kind === 'quantitative' ? { control_level_id: level.id, value: parsed.ok ? parsed.value : undefined, comment, is_repeat: repeat } : { control_level_id: level.id, qualitative_value: qual, comment, is_repeat: repeat });
    if (r && (r as SubmitResult).ok) { setRaw(''); setQual(''); setComment(''); setRepeat(false); }
  };
  return (
    <Card><CardHeader title="Saisie individuelle" /><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Paramètre" required><Select value={paramId} onChange={(e) => { setParamId(e.target.value); setLevelId(''); }}><option value="">Sélectionner…</option>{params.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      <Field label="Niveau" required><Select value={levelId} onChange={(e) => setLevelId(e.target.value)}><option value="">Sélectionner…</option>{lv.map((l) => <option key={l.id} value={l.id}>{l.level_code}{l.level_name ? ` — ${l.level_name}` : ''} (lot {L.lots.get(l.control_lot_id)?.lot_number}{L.lots.get(l.control_lot_id)?.status === 'evaluation' ? ', évaluation' : ''})</option>)}</Select></Field>
      {level?.kind === 'quantitative' ? (
        <Field label={`Valeur mesurée${level.measure_unit ? ` (${level.measure_unit})` : ''}`} required hint={raw && !parsed.ok && !('empty' in parsed && parsed.empty) ? <span className="text-bad">{'error' in parsed ? parsed.error : ''}</span> : 'Virgule ou point décimal'}>
          <Input inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} className="tabular text-lg" onKeyDown={(e) => { if (e.key === 'Enter' && !disabled && parsed.ok) void submit(); }} />
        </Field>
      ) : level ? (
        <Field label="Résultat qualitatif" required><Select value={qual} onChange={(e) => setQual(e.target.value)}><option value="">Sélectionner…</option>{Object.entries(QUAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      ) : <div />}
      <Field label="Commentaire"><Input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} /></Field>
      {level && (
        <div className="sm:col-span-2 lg:col-span-4">
          <div className="bg-surface-2 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg p-3 text-sm">
            {level.kind === 'quantitative' ? (t ? <span>Cible v{t.version} : <b className="tabular">{t.mean} ± {t.sd}</b> {level.measure_unit}</span> : <span className="text-bad">Aucune cible approuvée à cette date : enregistrement impossible.</span>) : <span>Résultat attendu : <b>{level.expected_result ? QUAL_LABEL[level.expected_result] : 'non défini'}</b></span>}
            {z !== null && <span>Z prévisualisé : <b className={cn('tabular', Math.abs(z) > 3 ? 'text-bad' : Math.abs(z) > 2 ? 'text-amber-600' : 'text-ok')}>{z.toFixed(2)}</b></span>}
            {lot && <span>Lot {lot.lot_number} · péremption {fmtDate(lot.expiry_date)} {expired && <Badge tone="bad">PÉRIMÉ</Badge>}</span>}
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />Répétition d’un contrôle de la même série</label>
          </div>
        </div>
      )}
      <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
        <Button size="lg" disabled={disabled || !level || (level.kind === 'quantitative' ? !parsed.ok || !t : !qual)} onClick={submit}>{saving ? <LoaderCircle className="animate-spin" /> : <Save />}Enregistrer</Button>
      </div>
    </CardBody></Card>
  );
}

interface Row { key: string; parameterId: string; lotLabel: string; evaluation: boolean; byCode: Record<string, ControlLevel> }

function GroupEntry({ levels, runAt, disabled, saving, onSubmit }: { levels: ControlLevel[]; runAt: Date; disabled: boolean; saving: boolean; onSubmit: (e: { control_level_id: string; value?: number; qualitative_value?: string; unit?: string | null }[]) => Promise<SubmitResult | null> }) {
  const L = useLookups();
  const codes = [...new Set([...levels].sort((a, b) => a.level_order - b.level_order).map((l) => l.level_code))];
  const rows: Row[] = useMemo(() => {
    const m = new Map<string, Row>();
    for (const l of levels) {
      const lot = L.lots.get(l.control_lot_id);
      const evaluation = lot?.status === 'evaluation';
      const key = `${l.parameter_id}|${evaluation ? l.control_lot_id : 'active'}`;
      const r = m.get(key) ?? { key, parameterId: l.parameter_id, lotLabel: evaluation ? `lot ${lot?.lot_number} (évaluation)` : '', evaluation, byCode: {} };
      r.byCode[l.level_code] = l; m.set(key, r);
    }
    return [...m.values()].sort((a, b) => (L.parameters.get(a.parameterId)?.sort_order ?? 0) - (L.parameters.get(b.parameterId)?.sort_order ?? 0) || Number(a.evaluation) - Number(b.evaluation));
  }, [levels, L]);
  const [cells, setCells] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<Record<string, string>>({});
  const [importMsg, setImportMsg] = useState<string[]>([]);
  const inputs = useRef<Record<string, HTMLInputElement | HTMLSelectElement | null>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const cellKey = (r: number, c: number) => `${r}:${c}`;
  const focus = (r: number, c: number) => inputs.current[cellKey(r, c)]?.focus();
  const onKey = (e: React.KeyboardEvent, r: number, c: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); focus(Math.min(rows.length - 1, r + 1), c); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focus(Math.max(0, r - 1), c); }
  };
  const fill = (grid: string[][], r0: number, c0: number) => {
    setCells((prev) => { const n = { ...prev }; grid.forEach((line, i) => line.forEach((v, j) => { if (r0 + i < rows.length && c0 + j < codes.length) n[cellKey(r0 + i, c0 + j)] = v; })); return n; });
  };
  const onPaste = (e: React.ClipboardEvent, r: number, c: number) => {
    const text = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(text)) return;
    e.preventDefault(); fill(parseTable(text), r, c);
  };
  // Import CSV / XLSX : première colonne = paramètre, colonne « Unité » facultative, colonnes = codes de niveau
  const importRows = (table: string[][]) => {
    const msgs: string[] = [];
    const [head, ...body] = table;
    if (!head) return;
    const hn = head.map(norm);
    const unitCol = hn.findIndex((h) => h === 'unite' || h === 'unit');
    const colMap = codes.map((c) => hn.indexOf(norm(c)));
    if (colMap.every((x) => x < 0)) { setImportMsg([`Aucune colonne de niveau reconnue (attendu : ${codes.join(', ')}).`]); return; }
    const next: Record<string, string> = { ...cells }; const nu: Record<string, string> = { ...units };
    body.forEach((line, i) => {
      const name = norm(line[0] ?? '');
      const ri = rows.findIndex((r) => !r.evaluation && norm(L.parameters.get(r.parameterId)?.name ?? '') === name);
      if (ri < 0) { if (name) msgs.push(`Ligne ${i + 2} : paramètre « ${line[0]} » non configuré sur cet automate — ignoré.`); return; }
      colMap.forEach((ci, c) => { if (ci >= 0 && line[ci] !== undefined) next[cellKey(ri, c)] = line[ci]; });
      if (unitCol >= 0 && line[unitCol]) nu[rows[ri].key] = line[unitCol];
    });
    setCells(next); setUnits(nu); setImportMsg(msgs.length ? msgs : ['Import chargé dans le tableau : vérifier la prévisualisation avant validation.']);
  };
  const onFile = async (f: File) => {
    if (/\.xlsx$/i.test(f.name)) {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
      const ws = wb.worksheets[0]; const table: string[][] = [];
      ws.eachRow((row) => { const vals = (row.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? '' : typeof v === 'object' && v && 'result' in v ? String((v as { result: unknown }).result) : String(v))); table.push(vals); });
      importRows(table);
    } else importRows(parseTable(await f.text()));
  };
  // Prévisualisation
  const preview = rows.map((r) => codes.map((code, c) => {
    const l = r.byCode[code]; const raw = cells[cellKey(rows.indexOf(r), c)] ?? '';
    if (!l) return { state: 'none' as const };
    if (l.kind !== 'quantitative') return raw ? { state: 'qual' as const, l, raw } : { state: 'empty' as const, l };
    const p = parseDecimal(raw);
    if (!p.ok) return p.empty ? { state: 'empty' as const, l } : { state: 'error' as const, l, msg: p.error };
    const t = L.currentTarget(l.id, runAt);
    if (!t) return { state: 'notarget' as const, l };
    return { state: 'ok' as const, l, value: p.value, z: (p.value - Number(t.mean)) / Number(t.sd) };
  }));
  const unitErrors = rows.filter((r) => units[r.key] && Object.values(r.byCode)[0]?.measure_unit && normalizeUnit(units[r.key]) !== normalizeUnit(Object.values(r.byCode)[0].measure_unit));
  const filled = preview.flat().filter((p) => p.state === 'ok' || p.state === 'qual');
  const errors = preview.flat().filter((p) => p.state === 'error' || p.state === 'notarget');
  const incompleteRows = rows.filter((_, i) => preview[i].some((p) => p.state === 'ok' || p.state === 'qual') && preview[i].some((p) => p.state === 'empty'));
  const submit = async () => {
    type E = { control_level_id: string; value?: number; qualitative_value?: string; unit?: string | null };
    const entries: E[] = preview.flatMap((line, i) => line.flatMap((p): E[] => p.state === 'ok' ? [{ control_level_id: p.l.id, value: p.value, unit: units[rows[i].key] || null }]
      : p.state === 'qual' ? [{ control_level_id: p.l.id, qualitative_value: p.raw }] : []));
    const r = await onSubmit(entries);
    if (r?.ok) { setCells({}); setUnits({}); setImportMsg([]); }
  };
  return (
    <Card>
      <CardHeader title="Saisie groupée de la série" description="Entrée / ↓ : ligne suivante · Tab : niveau suivant · coller directement un bloc copié depuis Excel."
        actions={<>
          <input ref={fileRef} type="file" accept=".csv,.txt,.xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
          <Button variant="secondary" onClick={() => fileRef.current?.click()}><FileSpreadsheet />Importer CSV / XLSX</Button>
          <Button variant="ghost" onClick={() => { setCells({}); setUnits({}); setImportMsg([]); }}>Vider</Button>
        </>} />
      <CardBody>
        {importMsg.length > 0 && <Notice tone={importMsg.length > 1 || importMsg[0].startsWith('Aucune') ? 'warn' : 'info'} className="mb-3">{importMsg.map((m, i) => <div key={i}>{m}</div>)}</Notice>}
        <Table>
          <thead><tr><th>Paramètre</th><th>Unité</th>{codes.map((c) => <th key={c} className="min-w-28">{c}</th>)}<th>Statut</th></tr></thead>
          <tbody>
            {rows.map((r, ri) => {
              const p = L.parameters.get(r.parameterId);
              const line = preview[ri];
              const worst = line.some((x) => x.state === 'ok' && Math.abs(x.z) > 3) ? 'bad' : line.some((x) => x.state === 'ok' && Math.abs(x.z) > 2) ? 'warn' : null;
              const any = line.some((x) => x.state === 'ok' || x.state === 'qual');
              const missing = any && line.some((x) => x.state === 'empty');
              return (
                <tr key={r.key} className={cn(r.evaluation && 'bg-amber-50/50 dark:bg-amber-900/10')}>
                  <td className="font-medium">{p?.name}{r.lotLabel && <div className="text-xs font-normal text-amber-700">{r.lotLabel}</div>}</td>
                  <td className="text-muted">{Object.values(r.byCode)[0]?.measure_unit ?? p?.measure_unit ?? ''}{units[r.key] && <div className={cn('text-xs', unitErrors.includes(r) ? 'text-bad font-semibold' : '')}>fichier : {units[r.key]}</div>}</td>
                  {codes.map((code, ci) => {
                    const cell = line[ci]; const l = r.byCode[code];
                    if (!l) return <td key={code} className="text-muted text-center">—</td>;
                    const k = cellKey(ri, ci);
                    return (
                      <td key={code} className="p-1">
                        {l.kind === 'quantitative' ? (
                          <input ref={(el) => { inputs.current[k] = el; }} inputMode="decimal" aria-label={`${p?.name} ${code}`} value={cells[k] ?? ''} onChange={(e) => setCells({ ...cells, [k]: e.target.value })}
                            onKeyDown={(e) => onKey(e, ri, ci)} onPaste={(e) => onPaste(e, ri, ci)}
                            className={cn('h-9 w-full min-w-20 rounded-md border px-2 text-right text-sm tabular outline-none focus:ring-2 focus:ring-medical/30',
                              cell.state === 'error' || cell.state === 'notarget' ? 'border-bad' : cell.state === 'ok' && Math.abs(cell.z) > 3 ? 'border-bad bg-red-50 dark:bg-red-950/30' : cell.state === 'ok' && Math.abs(cell.z) > 2 ? 'border-warn bg-amber-50 dark:bg-amber-950/30' : 'border-app')} />
                        ) : (
                          <select ref={(el) => { inputs.current[k] = el; }} aria-label={`${p?.name} ${code}`} value={cells[k] ?? ''} onChange={(e) => setCells({ ...cells, [k]: e.target.value })} onKeyDown={(e) => onKey(e, ri, ci)} className="h-9 w-full rounded-md border border-app px-1 text-sm">
                            <option value="">—</option>{Object.entries(QUAL_LABEL).map(([kk, v]) => <option key={kk} value={kk}>{v}</option>)}
                          </select>
                        )}
                        {cell.state === 'ok' && <div className={cn('mt-0.5 text-right text-[11px] tabular', Math.abs(cell.z) > 3 ? 'text-bad' : Math.abs(cell.z) > 2 ? 'text-amber-600' : 'text-muted')}>Z {cell.z.toFixed(2)}</div>}
                        {cell.state === 'error' && <div className="text-bad mt-0.5 text-[11px]">{cell.msg}</div>}
                        {cell.state === 'notarget' && <div className="text-bad mt-0.5 text-[11px]">Pas de cible</div>}
                      </td>
                    );
                  })}
                  <td>{!any ? <Badge tone="missing">○ Vide</Badge> : worst === 'bad' ? <Badge tone="bad">✕ &gt; 3 ET</Badge> : worst === 'warn' ? <Badge tone="warn">▲ &gt; 2 ET</Badge> : missing ? <Badge tone="missing">◐ Incomplet</Badge> : <Badge tone="ok">● Saisi</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-muted text-sm">
            {filled.length} valeur(s) prêtes · {errors.length > 0 && <span className="text-bad">{errors.length} erreur(s) · </span>}
            {incompleteRows.length > 0 && <span className="text-amber-700"><TriangleAlert className="inline size-4" /> {incompleteRows.length} paramètre(s) incomplet(s) : la série sera « incomplète » · </span>}
            {unitErrors.length > 0 && <span className="text-bad">unités incompatibles : {unitErrors.map((r) => L.parameters.get(r.parameterId)?.name).join(', ')}</span>}
          </div>
          <Button size="lg" disabled={disabled || !filled.length || errors.length > 0 || unitErrors.length > 0} onClick={submit}>{saving ? <LoaderCircle className="animate-spin" /> : <CloudUpload />}Valider et enregistrer ({filled.length})</Button>
        </div>
        <p className="text-muted mt-2 text-xs">Format d’import : 1re ligne d’en-tête « Paramètre ; Unité ; {codes.join(' ; ')} », une ligne par paramètre. Les cellules vides sont traitées comme données manquantes.</p>
      </CardBody>
    </Card>
  );
}
