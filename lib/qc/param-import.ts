/**
 * Import / export Excel « par paramètre » : une ligne = une série (date), une colonne par niveau de contrôle.
 * Logique pure (sans accès réseau), testée dans tests/param-import.test.ts.
 */
import { parseDecimal } from './parse';

export interface ParamLevel { id: string; level_code: string; level_name: string | null; kind: 'quantitative' | 'qualitative' | 'semi_quantitative' | string }

export type CellValue = { levelId: string; code: string; value?: number; qualitative_value?: string };
export interface ParsedRow {
  line: number;                // n° de ligne dans le fichier (1 = en-tête)
  at: Date | null;
  runCode: string;
  comment: string | null;
  values: CellValue[];
  errors: string[];
  warnings: string[];
}
export interface ParseOutcome { rows: ParsedRow[]; fatal: string | null; recognized: string[] }

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

const QUAL: Record<string, string> = {
  positif: 'positive', positive: 'positive', pos: 'positive', '+': 'positive',
  negatif: 'negative', negative: 'negative', neg: 'negative', '-': 'negative',
  'proche du seuil': 'near_cutoff', limite: 'near_cutoff', douteux: 'near_cutoff', near_cutoff: 'near_cutoff',
  invalide: 'invalid', invalid: 'invalid', 'non realise': 'not_done', not_done: 'not_done',
};
export function parseQualitative(raw: unknown): string | null {
  const s = norm(raw);
  return s ? QUAL[s] ?? null : null;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const defaultRunCode = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-1`;

/** Date seule. Accepte Date (ExcelJS, heure murale stockée en UTC), n° de série Excel, « JJ/MM/AAAA [HH:MM] », ISO. */
export function parseDateCell(raw: unknown): { y: number; m: number; d: number; h?: number; mi?: number } | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const h = raw.getUTCHours(), mi = raw.getUTCMinutes();
    return { y: raw.getUTCFullYear(), m: raw.getUTCMonth() + 1, d: raw.getUTCDate(), ...(h || mi ? { h, mi } : {}) };
  }
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const ms = Math.round((raw - 25569) * 86400000);
    const dt = new Date(ms);
    const h = dt.getUTCHours(), mi = dt.getUTCMinutes();
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), ...(h || mi ? { h, mi } : {}) };
  }
  const s = String(raw ?? '').trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T]+(\d{1,2})[:h](\d{2}))?/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return valid({ y, m: Number(m[2]), d: Number(m[1]), ...(m[4] ? { h: Number(m[4]), mi: Number(m[5]) } : {}) });
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (m) return valid({ y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), ...(m[4] ? { h: Number(m[4]), mi: Number(m[5]) } : {}) });
  return null;
}
function valid(p: { y: number; m: number; d: number; h?: number; mi?: number }) {
  if (p.m < 1 || p.m > 12 || p.d < 1 || p.d > 31 || p.y < 2000 || p.y > 2100) return null;
  const t = new Date(p.y, p.m - 1, p.d);
  if (t.getMonth() !== p.m - 1) return null;            // 31/02 refusé
  if (p.h !== undefined && (p.h > 23 || (p.mi ?? 0) > 59)) return null;
  return p;
}

/** Heure seule : Date ExcelJS (1899-12-30), fraction de jour, « HH:MM » ou « 8h30 ». */
export function parseTimeCell(raw: unknown): { h: number; mi: number } | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return { h: raw.getUTCHours(), mi: raw.getUTCMinutes() };
  if (typeof raw === 'number' && raw >= 0 && raw < 1) { const t = Math.round(raw * 1440); return { h: Math.floor(t / 60), mi: t % 60 }; }
  const m = String(raw).trim().match(/^(\d{1,2})\s*[:h]\s*(\d{2})?/i);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2] ?? 0);
  return h <= 23 && mi <= 59 ? { h, mi } : null;
}

const cellText = (v: unknown) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v)).trim();

/**
 * Analyse un tableau (1re ligne = en-tête) pour UN paramètre.
 * Colonnes reconnues : Date (obligatoire), Heure, Série, Commentaire, et une colonne par code (ou nom) de niveau.
 */
export function parseParamTable(table: unknown[][], levels: ParamLevel[], opts: { now?: Date; defaultHour?: number } = {}): ParseOutcome {
  const now = opts.now ?? new Date();
  const defaultHour = opts.defaultHour ?? 8;
  const headerIdx = table.findIndex((r) => r.some((c) => norm(c) === 'date'));
  if (headerIdx < 0) return { rows: [], fatal: 'Colonne « Date » introuvable dans la première feuille.', recognized: [] };
  const head = table[headerIdx].map(norm);
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const cDate = col('date'), cTime = col('heure', 'time'), cRun = col('serie', 'série', 'run', 'serie analytique'), cCom = col('commentaire', 'comment', 'observation');
  const levelCols = levels.map((l) => ({ l, ci: head.findIndex((h) => h === norm(l.level_code) || (!!l.level_name && h === norm(l.level_name))) }));
  const recognized = levelCols.filter((x) => x.ci >= 0).map((x) => x.l.level_code);
  if (!recognized.length) return { rows: [], fatal: `Aucune colonne de niveau reconnue. Colonnes attendues : ${levels.map((l) => l.level_code).join(', ')}.`, recognized };

  const rows: ParsedRow[] = [];
  table.slice(headerIdx + 1).forEach((r, i) => {
    const line = headerIdx + i + 2;
    if (!r.some((c) => cellText(c) !== '')) return;            // ligne vide
    const row: ParsedRow = { line, at: null, runCode: '', comment: null, values: [], errors: [], warnings: [] };
    const d = parseDateCell(r[cDate]);
    if (!d) row.errors.push(`Date illisible (« ${cellText(r[cDate])} ») : utiliser JJ/MM/AAAA.`);
    else {
      const t = cTime >= 0 ? parseTimeCell(r[cTime]) : null;
      if (cTime >= 0 && cellText(r[cTime]) && !t) row.errors.push(`Heure illisible (« ${cellText(r[cTime])} ») : utiliser HH:MM.`);
      const h = t?.h ?? d.h ?? defaultHour, mi = t?.mi ?? d.mi ?? 0;
      row.at = new Date(d.y, d.m - 1, d.d, h, mi);
      if (row.at.getTime() > now.getTime()) row.errors.push('Date dans le futur.');
    }
    row.runCode = (cRun >= 0 ? cellText(r[cRun]) : '') || (row.at ? defaultRunCode(row.at) : '');
    if (row.runCode.length > 60) row.errors.push('Identifiant de série trop long (60 caractères maximum).');
    row.comment = cCom >= 0 ? cellText(r[cCom]) || null : null;
    for (const { l, ci } of levelCols) {
      if (ci < 0) continue;
      const raw = r[ci];
      if (cellText(raw) === '') continue;
      if (l.kind === 'quantitative') {
        const p = parseDecimal(typeof raw === 'number' ? raw : cellText(raw));
        if (p.ok) row.values.push({ levelId: l.id, code: l.level_code, value: p.value });
        else if (!p.empty) row.errors.push(`${l.level_code} : ${p.error ?? 'valeur invalide'} (« ${cellText(raw)} »).`);
      } else {
        const q = parseQualitative(raw);
        if (q) row.values.push({ levelId: l.id, code: l.level_code, qualitative_value: q });
        else row.errors.push(`${l.level_code} : résultat qualitatif non reconnu (« ${cellText(raw)} ») — Positif, Négatif, Proche du seuil, Invalide.`);
      }
    }
    if (!row.values.length && !row.errors.length) row.errors.push('Aucune valeur de contrôle sur la ligne.');
    const missing = levels.map((l) => l.level_code).filter((c) => !row.values.some((v) => v.code === c));
    if (row.values.length && missing.length) row.warnings.push(`Niveau(x) absent(s) : ${missing.join(', ')} — série incomplète.`);
    rows.push(row);
  });

  // Doublons dans le fichier (même série)
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (!r.runCode) continue;
    const prev = seen.get(r.runCode);
    if (prev !== undefined) r.errors.push(`Série « ${r.runCode} » déjà présente ligne ${prev} : préciser la colonne Série (ex. ${r.runCode.replace(/-\d+$/, '-2')}).`);
    else seen.set(r.runCode, r.line);
  }
  // Ordre chronologique : indispensable pour que les règles inter-séries soient évaluées dans l'ordre réel.
  rows.sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity) || a.line - b.line);
  return { rows, fatal: null, recognized };
}
