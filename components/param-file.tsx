'use client';
import { useMemo, useRef, useState } from 'react';
import { Download, FileDown, FileSpreadsheet, LoaderCircle, Square, Upload } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Empty, Field, Input, Notice, Select, Table } from '@/components/ui';
import { useLookups } from '@/components/providers';
import { EvalBadge } from '@/components/status';
import { parseParamTable, type ParsedRow } from '@/lib/qc/param-import';
import { loadResults } from '@/lib/qc/series';
import { describe } from '@/lib/qc/stats';
import { submitResults } from '@/lib/qc/submit';
import { RULE_DEFINITIONS, type RuleCode } from '@/lib/qc/rules';
import { QUAL_LABEL, type ControlLevel } from '@/lib/types';
import { cn, downloadBlob, fmtDate } from '@/lib/utils';

type Outcome = { state: 'ok'; status: string; runStatus: string; rules: string[]; z: (number | null)[] } | { state: 'skipped' | 'error'; message: string };

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fileSafe = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_|_$/g, '');
/** Heure murale locale → Date « UTC » attendue par ExcelJS pour afficher la même date/heure dans Excel. */
const excelDate = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()));

export function ParamFile({ instrumentId, levels, reagentLot, online }: { instrumentId: string; levels: ControlLevel[]; reagentLot: string; online: boolean }) {
  const L = useLookups();
  const instrument = L.instruments.get(instrumentId);
  const params = useMemo(() => [...new Set(levels.map((l) => l.parameter_id))].map((id) => L.parameters.get(id)!).filter(Boolean).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)), [levels, L]);
  const [parameterId, setParameterId] = useState('');
  const param = L.parameters.get(parameterId);
  // Niveaux du lot en cours (les lots « en évaluation » se saisissent dans l'onglet Groupée)
  const pLevels = useMemo(() => levels.filter((l) => l.parameter_id === parameterId && L.lots.get(l.control_lot_id)?.status === 'active').sort((a, b) => a.level_order - b.level_order), [levels, parameterId, L.lots]);
  const unit = pLevels[0]?.measure_unit ?? param?.measure_unit ?? '';

  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [fatal, setFatal] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({});
  const [running, setRunning] = useState(false);
  const stopRef = useRef(false);
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 90 * 86400000)));
  const [to, setTo] = useState(isoDay(new Date()));
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const reset = () => { setRows([]); setOutcomes({}); setFatal(null); setFileName(''); };

  // Contrôle de la cible approuvée à la date de chaque ligne (le serveur refuserait sinon)
  const checked = useMemo(() => rows.map((r) => {
    const errors = [...r.errors];
    if (r.at) for (const v of r.values) {
      const l = L.levels.get(v.levelId);
      if (l?.kind === 'quantitative' && !L.currentTarget(v.levelId, r.at)) errors.push(`${v.code} : aucune valeur cible approuvée au ${fmtDate(r.at)}.`);
    }
    const z = r.values.map((v) => { if (v.value === undefined || !r.at) return null; const t = L.currentTarget(v.levelId, r.at); return t ? (v.value - Number(t.mean)) / Number(t.sd) : null; });
    return { ...r, errors, z };
  }), [rows, L]);
  const okRows = checked.filter((r) => !r.errors.length);
  const badRows = checked.length - okRows.length;
  const done = Object.keys(outcomes).length;

  const downloadTemplate = async () => {
    if (!param) return;
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook(); wb.creator = 'CLBT-QC';
    const ws = wb.addWorksheet('Saisie', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = [
      { header: 'Date', key: 'date', width: 13, style: { numFmt: 'dd/mm/yyyy' } },
      { header: 'Heure', key: 'heure', width: 9 },
      { header: 'Série', key: 'serie', width: 14 },
      ...pLevels.map((l) => ({ header: l.level_code, key: l.id, width: 12 })),
      { header: 'Commentaire', key: 'com', width: 30 },
    ];
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102A43' } };
    for (let i = 2; i <= 400; i++) { ws.getCell(i, 1).numFmt = 'dd/mm/yyyy'; ws.getCell(i, 2).numFmt = '@'; }
    const info = wb.addWorksheet('Mode d’emploi');
    info.columns = [{ width: 26 }, { width: 70 }];
    const lines: [string, string][] = [
      ['Paramètre', param.name], ['Automate', instrument?.name ?? ''], ['Unité', unit || '—'],
      ['', ''],
      ['Date (obligatoire)', 'Date de la série, format JJ/MM/AAAA. Une ligne = une série.'],
      ['Heure (facultative)', 'HH:MM. À défaut : 08:00.'],
      ['Série (facultative)', 'Identifiant de série sur l’automate. À défaut : AAAAMMJJ-1. Deux séries le même jour : -1, -2…'],
      ['Colonnes de niveau', 'Valeur mesurée, virgule ou point décimal. Qualitatif : Positif, Négatif, Proche du seuil, Invalide. Cellule vide = non réalisé.'],
      ['Commentaire', 'Facultatif, enregistré sur la série.'],
      ['', ''],
      ['Important', 'Une valeur cible approuvée doit exister à la date de chaque ligne (Administration › Valeurs cibles).'],
      ['', 'Les lignes sont enregistrées dans l’ordre chronologique ; les règles de Westgard sont calculées par le serveur comme pour une saisie manuelle.'],
      ['', 'Ne saisir aucune donnée de patient dans ce fichier.'],
      ['', ''],
      ['Niveau', 'Lot · cible en vigueur aujourd’hui'],
      ...pLevels.map((l): [string, string] => {
        const t = L.currentTarget(l.id); const lot = L.lots.get(l.control_lot_id);
        return [`${l.level_code}${l.level_name && l.level_name !== l.level_code ? ` (${l.level_name})` : ''}`,
          `${lot?.lot_number ?? '—'} · ${l.kind !== 'quantitative' ? `attendu : ${QUAL_LABEL[l.expected_result ?? ''] ?? '—'}` : t ? `moyenne ${t.mean}, ET ${t.sd}` : 'aucune cible approuvée'}`];
      }),
    ];
    lines.forEach((l) => info.addRow(l));
    info.getColumn(1).font = { bold: true };
    downloadBlob(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `modele_${fileSafe(param.name)}_${fileSafe(instrument?.name ?? '')}.xlsx`);
  };

  const onFile = async (f: File) => {
    reset(); setFileName(f.name);
    let table: unknown[][] = [];
    try {
      if (/\.xlsx$/i.test(f.name)) {
        const ExcelJS = (await import('exceljs')).default;
        const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
        const ws = wb.worksheets[0];
        ws.eachRow({ includeEmpty: false }, (row) => {
          const vals = (row.values as unknown[]).slice(1).map((v) => (v && typeof v === 'object' && !(v instanceof Date) ? ('result' in v ? (v as { result: unknown }).result : 'text' in v ? (v as { text: unknown }).text : String(v)) : v));
          table.push(vals);
        });
      } else {
        const { parseTable } = await import('@/lib/qc/parse');
        table = parseTable(await f.text());
      }
    } catch { setFatal('Fichier illisible : enregistrer au format .xlsx ou .csv.'); return; }
    const out = parseParamTable(table, pLevels.map((l) => ({ id: l.id, level_code: l.level_code, level_name: l.level_name, kind: l.kind })));
    setFatal(out.fatal); setRows(out.rows);
  };

  const runImport = async () => {
    setRunning(true); stopRef.current = false;
    for (const r of okRows) {
      if (stopRef.current) break;
      if (outcomes[r.line]) continue;
      const res = await submitResults({
        instrument_id: instrumentId, run_code: r.runCode, run_at: r.at!.toISOString(), run_comment: r.comment,
        entries: r.values.map((v) => ({ control_level_id: v.levelId, value: v.value ?? null, qualitative_value: v.qualitative_value ?? null, unit: unit || null, reagent_lot_id: reagentLot || null })),
      });
      const o: Outcome = res.ok
        ? { state: 'ok', runStatus: res.runStatus, status: worst(res.summary.map((s) => s.evaluation_status)), rules: [...new Set(res.summary.flatMap((s) => s.violations.map((v) => v.rule)))], z: res.summary.map((s) => s.z) }
        : res.status === 409 ? { state: 'skipped', message: 'Déjà enregistré pour cette série : ligne ignorée (aucune répétition créée).' }
        : { state: 'error', message: res.error };
      setOutcomes((p) => ({ ...p, [r.line]: o }));
      if (!res.ok && res.status === 0) { stopRef.current = true; }   // hors ligne / pas de réponse : on s'arrête
    }
    setRunning(false);
  };

  const exportParam = async () => {
    if (!param) return;
    setExporting(true); setExportMsg(null);
    try {
      const allLevels = levels.filter((l) => l.parameter_id === parameterId).sort((a, b) => a.level_order - b.level_order);
      const start = new Date(`${from}T00:00:00`), end = new Date(`${to}T23:59:59`);
      const res = await loadResults(allLevels.map((l) => l.id), start, end, true);
      if (!res.length) { setExportMsg('Aucun résultat sur la période pour ce paramètre.'); return; }
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook(); wb.creator = 'CLBT-QC';
      const head = (ws: import('exceljs').Worksheet) => { ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102A43' } }; ws.views = [{ state: 'frozen', ySplit: 1 }]; };

      // 1. Données détaillées (une ligne par mesure, tous états)
      const d = wb.addWorksheet('Données');
      d.columns = [
        { header: 'Date et heure', key: 'at', width: 17, style: { numFmt: 'dd/mm/yyyy hh:mm' } }, { header: 'Série', key: 'run', width: 14 },
        { header: 'Niveau', key: 'lvl', width: 10 }, { header: 'Lot de contrôle', key: 'lot', width: 16 },
        { header: 'Valeur', key: 'v', width: 11 }, { header: 'Unité', key: 'u', width: 10 }, { header: 'Z-score', key: 'z', width: 9, style: { numFmt: '0.00' } },
        { header: 'Évaluation', key: 'ev', width: 12 }, { header: 'Règles déclenchées', key: 'rules', width: 22 }, { header: 'Statut de série', key: 'rs', width: 14 },
        { header: 'Répétition', key: 'rep', width: 10 }, { header: 'Exclu des stats', key: 'ex', width: 13 }, { header: 'État', key: 'st', width: 10 }, { header: 'Commentaire', key: 'c', width: 30 },
      ];
      for (const r of res) {
        const l = L.levels.get(r.control_level_id);
        d.addRow({ at: excelDate(new Date(r.measured_at)), run: r.analytical_runs?.run_code ?? '', lvl: l?.level_code ?? '', lot: L.lots.get(l?.control_lot_id ?? '')?.lot_number ?? '',
          v: r.value ?? (r.qualitative_value ? QUAL_LABEL[r.qualitative_value] ?? r.qualitative_value : null), u: l?.measure_unit ?? '', z: r.z,
          ev: EVAL_LABEL[r.evaluation_status] ?? r.evaluation_status, rules: (r.rule_violations ?? []).map((v) => RULE_DEFINITIONS[v.rule_code as RuleCode]?.label ?? v.rule_code).join(', '),
          rs: RUN_LABEL[r.analytical_runs?.status ?? ''] ?? r.analytical_runs?.status ?? '', rep: r.is_repeat ? 'oui' : '', ex: r.excluded_from_stats ? 'oui' : '',
          st: STATE_LABEL[r.state] ?? r.state, c: r.comment ?? '' });
      }
      head(d);

      // 2. Tableau au format du modèle (réimportable) : dernière mesure valide par niveau et par série
      const w = wb.addWorksheet('Tableau');
      const codes = [...new Set(allLevels.map((l) => l.level_code))];
      w.columns = [{ header: 'Date', key: 'date', width: 13, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Heure', key: 'h', width: 9 }, { header: 'Série', key: 'run', width: 14 },
        ...codes.map((c) => ({ header: c, key: `c_${c}`, width: 11 })), { header: 'Commentaire', key: 'com', width: 24 }];
      const byRun = new Map<string, { at: Date; run: string; vals: Record<string, unknown> }>();
      for (const r of res) {
        if (r.state !== 'valid') continue;
        const key = r.run_id; const at = new Date(r.analytical_runs?.run_at ?? r.measured_at);
        const e = byRun.get(key) ?? { at, run: r.analytical_runs?.run_code ?? '', vals: {} };
        const code = L.levels.get(r.control_level_id)?.level_code ?? '?';
        e.vals[`c_${code}`] = r.value ?? (r.qualitative_value ? QUAL_LABEL[r.qualitative_value] : null);   // ordre measured_at/seq : la dernière l'emporte
        byRun.set(key, e);
      }
      [...byRun.values()].sort((a, b) => a.at.getTime() - b.at.getTime()).forEach((e) =>
        w.addRow({ date: excelDate(new Date(e.at.getFullYear(), e.at.getMonth(), e.at.getDate())), h: `${pad(e.at.getHours())}:${pad(e.at.getMinutes())}`, run: e.run, ...e.vals }));
      head(w);

      // 3. Statistiques par niveau (mesures valides, non exclues)
      const s = wb.addWorksheet('Statistiques');
      s.columns = [{ header: 'Niveau', width: 10 }, { header: 'Lot', width: 16 }, { header: 'n', width: 6 }, { header: 'Moyenne', width: 11 }, { header: 'ET', width: 10 }, { header: 'CV %', width: 8 },
        { header: 'Min', width: 10 }, { header: 'Max', width: 10 }, { header: 'Cible moyenne', width: 13 }, { header: 'Cible ET', width: 10 }, { header: 'Avertissements', width: 14 }, { header: 'Rejets', width: 8 }];
      for (const l of allLevels.filter((x) => x.kind === 'quantitative')) {
        const pts = res.filter((r) => r.control_level_id === l.id && r.state === 'valid' && !r.excluded_from_stats);
        const st = describe(pts.map((r) => (r.value === null ? null : Number(r.value))));
        const t = L.currentTarget(l.id, end);
        const r2 = (x: number | null, k = 4) => (x === null ? null : Number(x.toPrecision(k)));
        s.addRow([l.level_code, L.lots.get(l.control_lot_id)?.lot_number ?? '', st.n, r2(st.mean, 5), r2(st.sd), st.cv === null ? null : Number(st.cv.toFixed(2)), st.min, st.max,
          t ? Number(t.mean) : null, t ? Number(t.sd) : null, pts.filter((r) => r.evaluation_status === 'warning').length, pts.filter((r) => r.evaluation_status === 'reject').length]);
      }
      head(s);
      const meta = wb.addWorksheet('Informations');
      [['Paramètre', param.name], ['Automate', instrument?.name ?? ''], ['Unité', unit], ['Période', `${fmtDate(start)} → ${fmtDate(end)}`], ['Mesures exportées', String(res.length)], ['Édité le', fmtDate(new Date(), true)], ['Source', 'CLBT-QC — base Supabase (données contrôle qualité uniquement, aucune donnée patient)']]
        .forEach((r) => meta.addRow(r));
      meta.getColumn(1).width = 20; meta.getColumn(2).width = 70; meta.getColumn(1).font = { bold: true };
      downloadBlob(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `cqi_${fileSafe(param.name)}_${fileSafe(instrument?.name ?? '')}_${from}_${to}.xlsx`);
      setExportMsg(`${res.length} mesures exportées.`);
    } catch (e) { setExportMsg(`Export impossible : ${(e as Error).message}`); }
    finally { setExporting(false); }
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader icon={<FileSpreadsheet className="size-5" />} title="Fichier Excel par paramètre" description="Un fichier par paramètre : une ligne par série (date), une colonne par niveau de contrôle. Sert à reprendre l’historique ou à saisir plusieurs jours en une fois." />
        <CardBody className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Paramètre" required>
              <Select value={parameterId} onChange={(e) => { setParameterId(e.target.value); reset(); setExportMsg(null); }}>
                <option value="">Sélectionner…</option>
                {params.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            {param && <div className="text-muted self-end pb-2 text-sm">Niveaux : <b>{pLevels.map((l) => l.level_code).join(', ') || '—'}</b>{unit && <> · unité : <b>{unit}</b></>}</div>}
          </div>
          {param && !pLevels.length && <Notice tone="warn">Aucun niveau sur un lot de contrôle « actif » pour ce paramètre (les lots en évaluation se saisissent dans l’onglet Groupée).</Notice>}
          {param && pLevels.length > 0 && <>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={downloadTemplate}><Download />Télécharger le modèle Excel</Button>
              <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
              <Button onClick={() => fileRef.current?.click()} disabled={running}><Upload />Importer le fichier rempli</Button>
              {rows.length > 0 && !running && <Button variant="ghost" onClick={reset}>Effacer</Button>}
            </div>
          </>}
        </CardBody>
      </Card>

      {fatal && <Notice tone="bad"><b>{fileName}</b> : {fatal}</Notice>}

      {checked.length > 0 && (
        <Card>
          <CardHeader title={`Contrôle du fichier « ${fileName} »`}
            description={<>{checked.length} ligne(s) · <span className="text-ok font-medium">{okRows.length} valide(s)</span>{badRows > 0 && <> · <span className="text-bad font-medium">{badRows} en erreur (ignorées)</span></>} · ordre chronologique. Rien n’est enregistré avant de cliquer sur « Enregistrer ».</>} />
          <CardBody>
            <Table><thead><tr><th>Ligne</th><th>Date</th><th>Série</th>{pLevels.map((l) => <th key={l.id}>{l.level_code}</th>)}<th>Contrôle / résultat</th></tr></thead><tbody>
              {checked.map((r) => {
                const o = outcomes[r.line];
                return (
                  <tr key={r.line} className={cn(r.errors.length && 'bg-red-50 dark:bg-red-950/30')}>
                    <td className="tabular">{r.line}</td>
                    <td className="whitespace-nowrap">{r.at ? fmtDate(r.at, true) : '—'}</td>
                    <td>{r.runCode || '—'}</td>
                    {pLevels.map((l) => {
                      const i = r.values.findIndex((v) => v.levelId === l.id); const v = r.values[i];
                      const z = o?.state === 'ok' ? null : r.z[i];
                      return <td key={l.id} className="tabular whitespace-nowrap">{!v ? <span className="text-muted">—</span> : v.value !== undefined ? <>{v.value}{z !== null && z !== undefined && <span className={cn('ml-1 text-xs', Math.abs(z) > 3 ? 'text-bad' : Math.abs(z) > 2 ? 'text-amber-600' : 'text-muted')}>z {z.toFixed(2)}</span>}</> : QUAL_LABEL[v.qualitative_value!]}</td>;
                    })}
                    <td className="text-xs">
                      {r.errors.map((e, i) => <div key={i} className="text-bad">{e}</div>)}
                      {!r.errors.length && !o && r.warnings.map((w, i) => <div key={i} className="text-amber-600">{w}</div>)}
                      {!r.errors.length && !o && !r.warnings.length && <span className="text-muted">prêt</span>}
                      {o?.state === 'ok' && <div className="flex flex-wrap items-center gap-1"><EvalBadge status={o.status} />{o.rules.map((c) => <Badge key={c} tone="warn">{RULE_DEFINITIONS[c as RuleCode]?.label ?? c}</Badge>)}{o.runStatus === 'rejected' && <Badge tone="bad">série rejetée · NC ouverte</Badge>}</div>}
                      {o && o.state !== 'ok' && <div className={o.state === 'error' ? 'text-bad' : 'text-muted'}>{o.message}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody></Table>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {!running ? <Button onClick={runImport} disabled={!okRows.length || !online || done >= okRows.length}><Upload />{done ? `Reprendre (${okRows.length - done} restante(s))` : `Enregistrer ${okRows.length} série(s)`}</Button>
                : <Button variant="secondary" onClick={() => { stopRef.current = true; }}><Square />Arrêter après la ligne en cours</Button>}
              {running && <span className="text-muted inline-flex items-center gap-2 text-sm"><LoaderCircle className="size-4 animate-spin" />{done} / {okRows.length} enregistrée(s)…</span>}
              {!online && <span className="text-bad text-sm">Hors ligne : enregistrement impossible.</span>}
            </div>
            {done > 0 && !running && <Notice tone="info" className="mt-3">
              {Object.values(outcomes).filter((o) => o.state === 'ok').length} série(s) enregistrée(s), {Object.values(outcomes).filter((o) => o.state === 'skipped').length} ignorée(s) (déjà présentes), {Object.values(outcomes).filter((o) => o.state === 'error').length} en erreur.
              Les séries rejetées ont ouvert une non-conformité ; les lignes antérieures à des résultats déjà en base sont marquées « saisie rétrospective ».
            </Notice>}
          </CardBody>
        </Card>
      )}

      {param && (
        <Card>
          <CardHeader icon={<FileDown className="size-5" />} title={`Exporter ${param.name}`} description="Classeur Excel : données détaillées (Z, règles, statuts), tableau au format du modèle, statistiques par niveau." />
          <CardBody className="flex flex-wrap items-end gap-3">
            <Field label="Du"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="Au"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
            <Button variant="secondary" onClick={exportParam} disabled={exporting}>{exporting ? <LoaderCircle className="animate-spin" /> : <FileSpreadsheet />}Exporter en Excel</Button>
            {exportMsg && <span className="text-muted text-sm">{exportMsg}</span>}
          </CardBody>
        </Card>
      )}
      {!params.length && <Empty>Aucun paramètre configuré sur cet automate.</Empty>}
    </div>
  );
}

const ORDER = ['reject', 'qualitative_fail', 'warning', 'not_evaluated', 'ok', 'qualitative_ok'];
const worst = (s: string[]) => ORDER.find((o) => s.includes(o)) ?? s[0] ?? 'ok';
const EVAL_LABEL: Record<string, string> = { ok: 'Conforme', warning: 'Avertissement', reject: 'Rejet', qualitative_ok: 'Conforme (qualitatif)', qualitative_fail: 'Non conforme (qualitatif)', not_evaluated: 'Non évalué' };
const RUN_LABEL: Record<string, string> = { conforming: 'Conforme', warning: 'Avertissement', rejected: 'Rejetée', incomplete: 'Incomplète', pending: 'En attente' };
const STATE_LABEL: Record<string, string> = { valid: 'Valide', corrected: 'Corrigé', cancelled: 'Annulé' };
