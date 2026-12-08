'use client';
import { useMemo, useRef, useState } from 'react';
import { FileDown, FileSpreadsheet, LoaderCircle, Square, Upload } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Empty, Field, Notice, Select, Table } from '@/components/ui';
import { useLookups } from '@/components/providers';
import { EvalBadge } from '@/components/status';
import { parseParamTable, type CellValue, type ParsedRow } from '@/lib/qc/param-import';
import { loadResults, type ResultRow } from '@/lib/qc/series';
import { describe } from '@/lib/qc/stats';
import { submitResults } from '@/lib/qc/submit';
import { RULE_DEFINITIONS, type RuleCode } from '@/lib/qc/rules';
import { QUAL_LABEL, type ControlLevel } from '@/lib/types';
import { cn, downloadBlob, fmtDate } from '@/lib/utils';

type Outcome = { state: 'ok'; status: string; runStatus: string; rules: string[] } | { state: 'skipped' | 'error'; message: string };
interface CheckedRow extends ParsedRow { toSend: CellValue[]; inBase: string[]; z: Record<string, number | null> }

const HISTORY_DAYS = 365;
const BLANK_ROWS = 200;
const pad = (n: number) => String(n).padStart(2, '0');
const fileSafe = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_|_$/g, '');
/** Heure murale locale → Date « UTC » attendue par ExcelJS pour afficher la même date/heure dans Excel. */
const excelDate = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()));
const NAVY = 'FF102A43', GREY = 'FFE5E7EB', FILL = 'FFFFF7D6';

export function ParamFile({ instrumentId, levels, reagentLot, online }: { instrumentId: string; levels: ControlLevel[]; reagentLot: string; online: boolean }) {
  const L = useLookups();
  const instrument = L.instruments.get(instrumentId);
  const params = useMemo(() => [...new Set(levels.map((l) => l.parameter_id))].map((id) => L.parameters.get(id)!).filter(Boolean).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)), [levels, L]);
  const [parameterId, setParameterId] = useState('');
  const param = L.parameters.get(parameterId);
  // Niveaux du lot de contrôle en cours (les lots « en évaluation » se saisissent dans l'onglet Groupée)
  const pLevels = useMemo(() => levels.filter((l) => l.parameter_id === parameterId && L.lots.get(l.control_lot_id)?.status === 'active').sort((a, b) => a.level_order - b.level_order), [levels, parameterId, L.lots]);
  const unit = pLevels[0]?.measure_unit ?? param?.measure_unit ?? '';

  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [fatal, setFatal] = useState<string | null>(null);
  const [rows, setRows] = useState<CheckedRow[]>([]);
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({});
  const [busy, setBusy] = useState<'' | 'export' | 'read' | 'save'>('');
  const [msg, setMsg] = useState<string | null>(null);
  const stopRef = useRef(false);

  const reset = () => { setRows([]); setOutcomes({}); setFatal(null); setFileName(''); setMsg(null); };
  const valueLabel = (r: ResultRow) => r.value ?? (r.qualitative_value ? QUAL_LABEL[r.qualitative_value] ?? r.qualitative_value : null);

  /** Dernière mesure valide par série et par niveau (clé « série|niveau »). */
  const indexByRun = (res: ResultRow[]) => {
    const m = new Map<string, ResultRow>();
    for (const r of res) if (r.state === 'valid') m.set(`${r.analytical_runs?.run_code ?? ''}|${r.control_level_id}`, r);
    return m;
  };

  // ───────────── 1. EXPORTER : fichier à remplir (valeurs déjà en base + lignes vides) ─────────────
  const exportFile = async () => {
    if (!param) return;
    setBusy('export'); setMsg(null);
    try {
      const end = new Date(); const start = new Date(end.getTime() - HISTORY_DAYS * 86400000);
      const res = await loadResults(pLevels.map((l) => l.id), start, end, true);
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook(); wb.creator = 'CLBT-QC';
      const header = (ws: import('exceljs').Worksheet) => {
        const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; h.alignment = { horizontal: 'center' };
        ws.views = [{ state: 'frozen', ySplit: 1 }];
      };

      // Feuille 1 « Saisie » : c'est celle qui est relue à l'import
      const ws = wb.addWorksheet('Saisie');
      ws.columns = [
        { header: 'Date', key: 'date', width: 13 }, { header: 'Heure', key: 'h', width: 9 }, { header: 'Série', key: 'run', width: 14 },
        ...pLevels.map((l) => ({ header: l.level_code, key: `c_${l.id}`, width: 12 })), { header: 'Commentaire', key: 'com', width: 32 },
      ];
      header(ws);
      const byRun = new Map<string, { at: Date; run: string; vals: Record<string, unknown> }>();
      for (const r of res) {
        if (r.state !== 'valid') continue;
        const at = new Date(r.analytical_runs?.run_at ?? r.measured_at);
        const e = byRun.get(r.run_id) ?? { at, run: r.analytical_runs?.run_code ?? '', vals: {} };
        e.vals[`c_${r.control_level_id}`] = valueLabel(r);            // ordre chronologique : la dernière mesure l'emporte
        byRun.set(r.run_id, e);
      }
      const existing = [...byRun.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
      const nCols = 4 + pLevels.length;
      existing.forEach((e) => {
        const row = ws.addRow({ date: excelDate(new Date(e.at.getFullYear(), e.at.getMonth(), e.at.getDate())), h: `${pad(e.at.getHours())}:${pad(e.at.getMinutes())}`, run: e.run, ...e.vals });
        for (let c = 1; c <= nCols; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREY } };
      });
      for (let i = 0; i < BLANK_ROWS; i++) {
        const row = ws.addRow({});
        for (let c = 1; c <= nCols; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL } };
      }
      const last = 1 + existing.length + BLANK_ROWS;
      for (let i = 2; i <= last; i++) { ws.getCell(i, 1).numFmt = 'dd/mm/yyyy'; ws.getCell(i, 2).numFmt = '@'; ws.getCell(i, 3).numFmt = '@'; }

      // Feuille 2 « Mode d'emploi »
      const info = wb.addWorksheet('Mode d’emploi');
      info.columns = [{ width: 24 }, { width: 80 }];
      const lines: [string, string][] = [
        ['Paramètre', param.name], ['Automate', instrument?.name ?? ''], ['Unité', unit || '—'], ['Édité le', fmtDate(new Date(), true)], ['', ''],
        ['Lignes grises', `Valeurs déjà enregistrées (${HISTORY_DAYS} derniers jours). Elles ne seront ni réenregistrées ni modifiées.`],
        ['Lignes jaunes', 'À remplir : une ligne par série (une date), une valeur par niveau.'],
        ['Date', 'Obligatoire, JJ/MM/AAAA.'], ['Heure', 'Facultative, HH:MM (08:00 par défaut).'],
        ['Série', 'Facultative (AAAAMMJJ-1 par défaut). Deux séries le même jour : -1, -2…'],
        ['Niveaux', 'Virgule ou point décimal. Qualitatif : Positif, Négatif, Proche du seuil, Invalide. Cellule vide = non réalisé.'],
        ['', ''],
        ['Ensuite', 'Enregistrer le fichier, puis CLBT-QC › Saisie › Fichier par paramètre › « Importer le fichier Excel ».'],
        ['', 'Les lignes sont contrôlées puis enregistrées dans l’ordre chronologique ; les règles de Westgard sont appliquées par le serveur.'],
        ['', 'Une valeur cible approuvée doit exister à la date de chaque ligne. Ne saisir aucune donnée de patient.'],
        ['', ''], ['Niveau', 'Lot · cible en vigueur'],
        ...pLevels.map((l): [string, string] => {
          const t = L.currentTarget(l.id); const lot = L.lots.get(l.control_lot_id);
          return [`${l.level_code}${l.level_name && l.level_name !== l.level_code ? ` (${l.level_name})` : ''}`,
            `${lot?.lot_number ?? '—'} · ${l.kind !== 'quantitative' ? `attendu : ${QUAL_LABEL[l.expected_result ?? ''] ?? '—'}` : t ? `moyenne ${t.mean} · ET ${t.sd}` : 'aucune cible approuvée'}`];
        }),
      ];
      lines.forEach((l) => info.addRow(l));
      info.getColumn(1).font = { bold: true };

      // Feuilles 3-4 : détail et statistiques (consultation)
      if (res.length) {
        const d = wb.addWorksheet('Détail');
        d.columns = [
          { header: 'Date et heure', width: 17 }, { header: 'Série', width: 14 }, { header: 'Niveau', width: 9 }, { header: 'Valeur', width: 11 }, { header: 'Z', width: 8 },
          { header: 'Évaluation', width: 14 }, { header: 'Règles', width: 22 }, { header: 'Statut série', width: 13 }, { header: 'Répétition', width: 10 }, { header: 'Exclu stats', width: 10 }, { header: 'État', width: 9 }, { header: 'Commentaire', width: 28 },
        ];
        header(d);
        for (const r of res) {
          const row = d.addRow([excelDate(new Date(r.measured_at)), r.analytical_runs?.run_code ?? '', L.levels.get(r.control_level_id)?.level_code ?? '', valueLabel(r), r.z === null ? null : Number(Number(r.z).toFixed(2)),
            EVAL_LABEL[r.evaluation_status] ?? r.evaluation_status, (r.rule_violations ?? []).map((v) => RULE_DEFINITIONS[v.rule_code as RuleCode]?.label ?? v.rule_code).join(', '),
            RUN_LABEL[r.analytical_runs?.status ?? ''] ?? '', r.is_repeat ? 'oui' : '', r.excluded_from_stats ? 'oui' : '', STATE_LABEL[r.state] ?? r.state, r.comment ?? '']);
          row.getCell(1).numFmt = 'dd/mm/yyyy hh:mm';
        }
        const s = wb.addWorksheet('Statistiques');
        s.columns = [{ header: 'Niveau', width: 9 }, { header: 'n', width: 6 }, { header: 'Moyenne', width: 11 }, { header: 'ET', width: 10 }, { header: 'CV %', width: 8 }, { header: 'Min', width: 10 }, { header: 'Max', width: 10 },
          { header: 'Cible moyenne', width: 13 }, { header: 'Cible ET', width: 10 }, { header: 'Avertissements', width: 14 }, { header: 'Rejets', width: 8 }];
        header(s);
        const r4 = (x: number | null) => (x === null ? null : Number(x.toPrecision(4)));
        for (const l of pLevels.filter((x) => x.kind === 'quantitative')) {
          const pts = res.filter((r) => r.control_level_id === l.id && r.state === 'valid' && !r.excluded_from_stats);
          const st = describe(pts.map((r) => (r.value === null ? null : Number(r.value))));
          const t = L.currentTarget(l.id);
          s.addRow([l.level_code, st.n, r4(st.mean), r4(st.sd), st.cv === null ? null : Number(st.cv.toFixed(2)), st.min, st.max, t ? Number(t.mean) : null, t ? Number(t.sd) : null,
            pts.filter((r) => r.evaluation_status === 'warning').length, pts.filter((r) => r.evaluation_status === 'reject').length]);
        }
      }
      downloadBlob(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        `CQI_${fileSafe(param.name)}_${fileSafe(instrument?.name ?? '')}_${fmtDate(new Date()).replace(/\//g, '-')}.xlsx`);
      setMsg(`Fichier exporté : ${existing.length} série(s) déjà en base (lignes grises) et ${BLANK_ROWS} lignes à remplir (jaunes).`);
    } catch (e) { setMsg(`Export impossible : ${(e as Error).message}`); }
    finally { setBusy(''); }
  };

  // ───────────── 2. IMPORTER : lecture, contrôle, comparaison avec la base ─────────────
  const onFile = async (f: File) => {
    reset(); setFileName(f.name); setBusy('read');
    try {
      let table: unknown[][] = [];
      if (/\.xlsx$/i.test(f.name)) {
        const ExcelJS = (await import('exceljs')).default;
        const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
        const ws = wb.getWorksheet('Saisie') ?? wb.worksheets[0];
        ws.eachRow({ includeEmpty: false }, (row) => {
          table.push((row.values as unknown[]).slice(1).map((v) => (v && typeof v === 'object' && !(v instanceof Date)
            ? ('result' in v ? (v as { result: unknown }).result : 'text' in v ? (v as { text: unknown }).text : 'richText' in v ? (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('') : '') : v)));
        });
      } else {
        const { parseTable } = await import('@/lib/qc/parse');
        table = parseTable(await f.text());
      }
      const out = parseParamTable(table, pLevels.map((l) => ({ id: l.id, level_code: l.level_code, level_name: l.level_name, kind: l.kind })));
      setFatal(out.fatal);
      if (out.fatal) return;
      // Valeurs déjà en base sur la période du fichier
      const dates = out.rows.map((r) => r.at?.getTime()).filter((t): t is number => t !== undefined);
      const existing = dates.length ? indexByRun(await loadResults(pLevels.map((l) => l.id), new Date(Math.min(...dates) - 2 * 86400000), new Date(Math.max(...dates) + 2 * 86400000))) : new Map<string, ResultRow>();
      setRows(out.rows.map((r) => {
        const errors = [...r.errors]; const warnings = [...r.warnings]; const toSend: CellValue[] = []; const inBase: string[] = []; const z: Record<string, number | null> = {};
        for (const v of r.values) {
          const ex = existing.get(`${r.runCode}|${v.levelId}`);
          if (ex) {
            inBase.push(v.code);
            const same = v.value !== undefined ? ex.value !== null && Math.abs(Number(ex.value) - v.value) < 1e-9 : ex.qualitative_value === v.qualitative_value;
            if (!same) warnings.push(`${v.code} : ${valueLabel(ex)} déjà enregistré pour cette série — non modifié (corriger via Historique si nécessaire).`);
            continue;
          }
          const l = L.levels.get(v.levelId);
          if (r.at && l?.kind === 'quantitative') {
            const t = L.currentTarget(v.levelId, r.at);
            if (!t) { errors.push(`${v.code} : aucune valeur cible approuvée au ${fmtDate(r.at)}.`); continue; }
            z[v.levelId] = (v.value! - Number(t.mean)) / Number(t.sd);
          }
          toSend.push(v);
        }
        return { ...r, errors, warnings: inBase.length ? warnings.filter((w) => !w.startsWith('Niveau(x) absent')) : warnings, toSend, inBase, z };
      }));
    } catch { setFatal('Fichier illisible : utiliser le fichier exporté (.xlsx) ou un .csv.'); }
    finally { setBusy(''); }
  };

  const ready = rows.filter((r) => !r.errors.length && r.toSend.length);
  const already = rows.filter((r) => !r.errors.length && !r.toSend.length);
  const bad = rows.filter((r) => r.errors.length);
  const sent = Object.keys(outcomes).length;

  const save = async () => {
    setBusy('save'); stopRef.current = false;
    for (const r of ready) {
      if (stopRef.current) break;
      if (outcomes[r.line]) continue;
      const res = await submitResults({
        instrument_id: instrumentId, run_code: r.runCode, run_at: r.at!.toISOString(), run_comment: r.comment,
        entries: r.toSend.map((v) => ({ control_level_id: v.levelId, value: v.value ?? null, qualitative_value: v.qualitative_value ?? null, unit: unit || null, reagent_lot_id: reagentLot || null })),
      });
      const o: Outcome = res.ok
        ? { state: 'ok', runStatus: res.runStatus, status: worst(res.summary.map((s) => s.evaluation_status)), rules: [...new Set(res.summary.flatMap((s) => s.violations.map((v) => v.rule)))] }
        : res.status === 409 ? { state: 'skipped', message: 'Déjà enregistré pour cette série : ligne ignorée.' }
        : { state: 'error', message: res.error };
      setOutcomes((p) => ({ ...p, [r.line]: o }));
      if (!res.ok && res.status === 0) stopRef.current = true;   // hors ligne / pas de réponse : arrêt
    }
    setBusy('');
  };

  const okCount = Object.values(outcomes).filter((o) => o.state === 'ok').length;
  const errCount = Object.values(outcomes).filter((o) => o.state === 'error').length;

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader icon={<FileSpreadsheet className="size-5" />} title="Fichier Excel par paramètre"
          description="1. Exporter le fichier du paramètre · 2. Le remplir dans Excel (une ligne par date, une colonne par niveau) · 3. L’importer." />
        <CardBody className="grid gap-4">
          <Field label="Paramètre" required>
            <Select value={parameterId} onChange={(e) => { setParameterId(e.target.value); reset(); }} className="max-w-md">
              <option value="">Sélectionner…</option>
              {params.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          {param && !pLevels.length && <Notice tone="warn">Aucun niveau sur un lot de contrôle actif pour ce paramètre.</Notice>}
          {param && pLevels.length > 0 && <>
            <p className="text-muted text-sm">Niveaux : <b>{pLevels.map((l) => l.level_code).join(', ')}</b>{unit && <> · unité : <b>{unit}</b></>} · automate : <b>{instrument?.name}</b></p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button variant="secondary" className="h-14 text-base" onClick={exportFile} disabled={!!busy}>
                {busy === 'export' ? <LoaderCircle className="animate-spin" /> : <FileDown />}Exporter le fichier Excel
              </Button>
              <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
              <Button className="h-14 text-base" onClick={() => fileRef.current?.click()} disabled={!!busy}>
                {busy === 'read' ? <LoaderCircle className="animate-spin" /> : <Upload />}Importer le fichier Excel
              </Button>
            </div>
            {msg && <Notice tone={msg.startsWith('Export impossible') ? 'bad' : 'info'}>{msg}</Notice>}
          </>}
        </CardBody>
      </Card>

      {fatal && <Notice tone="bad"><b>{fileName}</b> : {fatal}</Notice>}

      {rows.length > 0 && (
        <Card>
          <CardHeader title={`Contrôle de « ${fileName} »`}
            description={<><span className="font-medium text-ok">{ready.length} série(s) à enregistrer</span>{already.length > 0 && <> · {already.length} déjà en base</>}{bad.length > 0 && <> · <span className="font-medium text-bad">{bad.length} en erreur (ignorées)</span></>}. Rien n’est enregistré avant « Enregistrer ».</>} />
          <CardBody>
            <Table><thead><tr><th>Ligne</th><th>Date</th><th>Série</th>{pLevels.map((l) => <th key={l.id}>{l.level_code}</th>)}<th>Contrôle / résultat</th></tr></thead><tbody>
              {rows.map((r) => {
                const o = outcomes[r.line];
                const isOld = !r.errors.length && !r.toSend.length;
                return (
                  <tr key={r.line} className={cn(r.errors.length > 0 && 'bg-red-50 dark:bg-red-950/30', isOld && 'opacity-60')}>
                    <td className="tabular">{r.line}</td>
                    <td className="whitespace-nowrap">{r.at ? fmtDate(r.at, true) : '—'}</td>
                    <td>{r.runCode || '—'}</td>
                    {pLevels.map((l) => {
                      const v = r.values.find((x) => x.levelId === l.id); const z = r.z[l.id];
                      return <td key={l.id} className="tabular whitespace-nowrap">{!v ? <span className="text-muted">—</span>
                        : <>{v.value !== undefined ? v.value : QUAL_LABEL[v.qualitative_value!]}{r.inBase.includes(l.level_code) ? <span className="text-muted ml-1 text-xs">(en base)</span>
                          : z !== null && z !== undefined && !o && <span className={cn('ml-1 text-xs', Math.abs(z) > 3 ? 'text-bad' : Math.abs(z) > 2 ? 'text-amber-600' : 'text-muted')}>z {z.toFixed(2)}</span>}</>}</td>;
                    })}
                    <td className="text-xs">
                      {r.errors.map((e, i) => <div key={i} className="text-bad">{e}</div>)}
                      {!r.errors.length && !o && r.warnings.map((w, i) => <div key={i} className="text-amber-600">{w}</div>)}
                      {isOld && <span className="text-muted">déjà en base</span>}
                      {!r.errors.length && !isOld && !o && !r.warnings.length && <span className="text-muted">prêt</span>}
                      {o?.state === 'ok' && <div className="flex flex-wrap items-center gap-1"><EvalBadge status={o.status} />{o.rules.map((c) => <Badge key={c} tone="warn">{RULE_DEFINITIONS[c as RuleCode]?.label ?? c}</Badge>)}{o.runStatus === 'rejected' && <Badge tone="bad">série rejetée · NC ouverte</Badge>}</div>}
                      {o && o.state !== 'ok' && <div className={o.state === 'error' ? 'text-bad' : 'text-muted'}>{o.message}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody></Table>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {busy !== 'save'
                ? <Button onClick={save} disabled={!ready.length || !online || sent >= ready.length || !!busy}><Upload />{sent ? `Reprendre (${ready.length - sent} restante(s))` : `Enregistrer ${ready.length} série(s)`}</Button>
                : <Button variant="secondary" onClick={() => { stopRef.current = true; }}><Square />Arrêter après la ligne en cours</Button>}
              {busy === 'save' && <span className="text-muted inline-flex items-center gap-2 text-sm"><LoaderCircle className="size-4 animate-spin" />{sent} / {ready.length}…</span>}
              {!online && <span className="text-bad text-sm">Hors ligne : enregistrement impossible.</span>}
            </div>
            {sent > 0 && busy !== 'save' && <Notice tone={errCount ? 'warn' : 'info'} className="mt-3">
              {okCount} série(s) enregistrée(s){errCount > 0 && <>, {errCount} en erreur (voir la dernière colonne)</>}. Les séries rejetées ont ouvert une non-conformité ; les cartes de contrôle sont à jour.
            </Notice>}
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
