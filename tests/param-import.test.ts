import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { defaultRunCode, parseDateCell, parseParamTable, parseQualitative, parseTimeCell, type ParamLevel } from '@/lib/qc/param-import';

const LV: ParamLevel[] = [
  { id: 'a', level_code: 'L1', level_name: 'Normal', kind: 'quantitative' },
  { id: 'b', level_code: 'L2', level_name: 'Pathologique', kind: 'quantitative' },
];
const NOW = new Date(2026, 11, 8, 12, 0);

describe('dates et heures', () => {
  it('JJ/MM/AAAA, ISO, série Excel, Date ExcelJS', () => {
    expect(parseDateCell('05/11/2026')).toEqual({ y: 2026, m: 11, d: 5 });
    expect(parseDateCell('05/11/26 09:15')).toEqual({ y: 2026, m: 11, d: 5, h: 9, mi: 15 });
    expect(parseDateCell('2026-11-05')).toEqual({ y: 2026, m: 11, d: 5 });
    expect(parseDateCell(46331)).toEqual({ y: 2026, m: 11, d: 5 });
    expect(parseDateCell(new Date(Date.UTC(2026, 10, 5)))).toEqual({ y: 2026, m: 11, d: 5 });
    expect(parseDateCell(new Date(Date.UTC(2026, 10, 5, 7, 30)))).toEqual({ y: 2026, m: 11, d: 5, h: 7, mi: 30 });
  });
  it('refuse les dates impossibles', () => {
    expect(parseDateCell('31/02/2026')).toBeNull();
    expect(parseDateCell('13/13/2026')).toBeNull();
    expect(parseDateCell('hier')).toBeNull();
  });
  it('heures', () => {
    expect(parseTimeCell('8h30')).toEqual({ h: 8, mi: 30 });
    expect(parseTimeCell('14:05')).toEqual({ h: 14, mi: 5 });
    expect(parseTimeCell(0.5)).toEqual({ h: 12, mi: 0 });
    expect(parseTimeCell(new Date(Date.UTC(1899, 11, 30, 9, 45)))).toEqual({ h: 9, mi: 45 });
    expect(parseTimeCell('25:00')).toBeNull();
  });
  it('qualitatif', () => {
    expect(parseQualitative('Négatif')).toBe('negative');
    expect(parseQualitative('POS')).toBe('positive');
    expect(parseQualitative('peut-être')).toBeNull();
  });
});

describe('parseParamTable', () => {
  it('analyse, trie chronologiquement et génère les séries', () => {
    const out = parseParamTable([
      ['Date', 'Heure', 'Série', 'L1', 'L2', 'Commentaire'],
      ['03/12/2026', '', '', '1,02', '3.10', ''],
      ['01/12/2026', '09:00', '', 1.0, 3.0, 'reprise'],
      ['', '', '', '', '', ''],
    ], LV, { now: NOW });
    expect(out.fatal).toBeNull();
    expect(out.rows.map((r) => r.line)).toEqual([3, 2]);
    expect(out.rows[0].runCode).toBe('20261201-1');
    expect(out.rows[0].at).toEqual(new Date(2026, 11, 1, 9, 0));
    expect(out.rows[1].at).toEqual(new Date(2026, 11, 3, 8, 0));
    expect(out.rows[1].values).toEqual([{ levelId: 'a', code: 'L1', value: 1.02 }, { levelId: 'b', code: 'L2', value: 3.1 }]);
    expect(out.rows[0].comment).toBe('reprise');
    expect(out.rows.every((r) => !r.errors.length)).toBe(true);
  });
  it('reconnaît les noms de niveau et signale les séries incomplètes', () => {
    const out = parseParamTable([['date', 'Normal'], ['01/12/2026', '5']], LV, { now: NOW });
    expect(out.recognized).toEqual(['L1']);
    expect(out.rows[0].warnings[0]).toMatch(/L2/);
  });
  it('erreurs ligne par ligne', () => {
    const out = parseParamTable([
      ['Date', 'L1', 'L2'],
      ['01/12/2026', '1,2.3', '2'],
      ['01/12/2027', '1', '2'],
      ['xx', '1', '2'],
      ['02/12/2026', '', ''],
      ['02/12/2026', '1', '1'],
    ], LV, { now: NOW });
    const byLine = Object.fromEntries(out.rows.map((r) => [r.line, r.errors.join(' | ')]));
    expect(byLine[2]).toMatch(/L1/);
    expect(byLine[3]).toMatch(/futur/);
    expect(byLine[4]).toMatch(/Date illisible/);
    expect(byLine[5]).toMatch(/Aucune valeur/);
    expect(byLine[6]).toMatch(/déjà présente ligne 5/);
  });
  it('fichier sans colonne Date ou sans niveau', () => {
    expect(parseParamTable([['Jour', 'L1']], LV).fatal).toMatch(/Date/);
    expect(parseParamTable([['Date', 'L9']], LV).fatal).toMatch(/L1, L2/);
  });
  it('identifiant de série par défaut', () => {
    expect(defaultRunCode(new Date(2026, 0, 7))).toBe('20260107-1');
  });
});

describe('fichier xlsx réel', () => {
  it('aller-retour ExcelJS (dates, heures, virgule décimale)', async () => {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Saisie');
  ws.addRow(['Date', 'Heure', 'Série', 'L1', 'L2', 'Commentaire']);
  ws.addRow([new Date(Date.UTC(2026, 10, 3)), '09:30', '', 1.05, '2,4', 'x']);
  ws.addRow([new Date(Date.UTC(2026, 10, 2)), null, null, 1, 2, null]);
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(buf as ArrayBuffer);
  const t: unknown[][] = []; wb2.worksheets[0].eachRow({ includeEmpty: false }, (r) => t.push((r.values as unknown[]).slice(1)));
  const out = parseParamTable(t, [{ id: 'a', level_code: 'L1', level_name: null, kind: 'quantitative' }, { id: 'b', level_code: 'L2', level_name: null, kind: 'quantitative' }], { now: new Date(2026, 11, 8) });
  expect(out.rows.map((r) => [r.at?.getDate(), r.at?.getHours(), r.at?.getMinutes(), r.runCode, r.values.map((v) => v.value), r.errors])).toEqual([[2, 8, 0, '20261102-1', [1, 2], []], [3, 9, 30, '20261103-1', [1.05, 2.4], []]]);
});
  it('fichier exporté (lignes grises + lignes jaunes vides) puis complété', async () => {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Saisie');
  ws.columns = [{ header: 'Date', key: 'date' }, { header: 'Heure', key: 'h' }, { header: 'Série', key: 'run' }, { header: 'L1', key: 'c_a' }, { header: 'L2', key: 'c_b' }, { header: 'Commentaire', key: 'com' }];
  ws.addRow({ date: new Date(Date.UTC(2026, 10, 2)), h: '07:30', run: '20261102-1', c_a: 1, c_b: 2 });
  for (let i = 0; i < 5; i++) { const r = ws.addRow({}); for (let c = 1; c <= 5; c++) r.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7D6' } }; }
  for (let i = 2; i <= 7; i++) { ws.getCell(i, 1).numFmt = 'dd/mm/yyyy'; ws.getCell(i, 2).numFmt = '@'; }
  ws.getCell(3, 1).value = new Date(Date.UTC(2026, 10, 4)); ws.getCell(3, 4).value = 1.1; ws.getCell(3, 5).value = '2,2';
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(await wb.xlsx.writeBuffer() as ArrayBuffer);
  const t: unknown[][] = []; (wb2.getWorksheet('Saisie') ?? wb2.worksheets[0]).eachRow({ includeEmpty: false }, (r) => t.push((r.values as unknown[]).slice(1)));
  const out = parseParamTable(t, [{ id: 'a', level_code: 'L1', level_name: null, kind: 'quantitative' }, { id: 'b', level_code: 'L2', level_name: null, kind: 'quantitative' }], { now: new Date(2026, 11, 8) });
  expect(out.rows.map((r) => [r.runCode, r.at?.getHours(), r.at?.getMinutes(), r.values.map((v) => v.value), r.errors])).toEqual([['20261102-1', 7, 30, [1, 2], []], ['20261104-1', 8, 0, [1.1, 2.2], []]]);
});
});
