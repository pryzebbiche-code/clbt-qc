/** Analyse des valeurs saisies ou importées (virgule ou point décimal, données manquantes). */
export type ParsedValue = { ok: true; value: number } | { ok: false; empty: boolean; error?: string };

const MISSING = new Set(['', '-', '—', 'na', 'n/a', 'nd', 'nr', 'manquant']);

export function parseDecimal(raw: unknown): ParsedValue {
  if (typeof raw === 'number') return Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false, empty: false, error: 'Valeur non numérique' };
  const s = String(raw ?? '').trim().replace(/[   ]/g, '');
  if (MISSING.has(s.toLowerCase())) return { ok: false, empty: true };
  if (s.includes(',') && s.includes('.')) return { ok: false, empty: false, error: 'Séparateurs ambigus (virgule et point)' };
  if ((s.match(/,/g) || []).length > 1 || (s.match(/\./g) || []).length > 1) return { ok: false, empty: false, error: 'Format numérique invalide' };
  const norm = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(norm)) return { ok: false, empty: false, error: 'Valeur non numérique' };
  const value = Number(norm);
  return Number.isFinite(value) ? { ok: true, value } : { ok: false, empty: false, error: 'Valeur non numérique' };
}

/** Découpe un texte tabulaire (copier-coller Excel = tabulations, CSV = ; ou ,). */
export function parseTable(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const first = lines[0];
  const delim = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
  return lines.map((line) => splitLine(line, delim));
}

function splitLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Normalise une unité pour comparaison (µ/u, espaces, casse). */
export function normalizeUnit(u: string | null | undefined): string {
  return String(u ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/μ/g, 'µ').replace(/^u(?=[a-z])/, 'µ');
}

export function toCsv(rows: unknown[][], sep = ';'): string {
  return '﻿' + rows.map((r) => r.map((x) => {
    const s = x === null || x === undefined ? '' : String(x);
    // neutralise l'injection de formules dans Excel
    const safe = /^[=+\-@]/.test(s) && !/^[-+]?\d/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  }).join(sep)).join('\r\n');
}
