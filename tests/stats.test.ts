import { describe, it, expect } from 'vitest';
import { describe as desc, bias, sigmaMetric, totalError, rate } from '../lib/qc/stats';
import { parseDecimal, parseTable, normalizeUnit, toCsv } from '../lib/qc/parse';

describe('Statistiques descriptives', () => {
  it('ET échantillonnal (n − 1)', () => { const d = desc([1, 2, 3]); expect(d.sd).toBe(1); expect(d.variance).toBe(1); expect(d.mean).toBe(2); expect(d.median).toBe(2); });
  it('médiane paire', () => expect(desc([4, 1, 3, 2]).median).toBe(2.5));
  it('CV', () => expect(desc([98, 100, 102]).cv).toBeCloseTo(2, 6));
  it('n = 1 : ET non calculable', () => { const d = desc([5]); expect(d.sd).toBeNull(); expect(d.cv).toBeNull(); });
  it('aucune donnée', () => expect(desc([]).mean).toBeNull());
  it('valeurs non numériques ignorées', () => expect(desc([1, 'x', null, NaN, 3]).n).toBe(2));
  it('moyenne nulle ou négative : CV non calculé', () => { expect(desc([-1, 1]).cv).toBeNull(); expect(desc([-3, -2]).cv).toBeNull(); });
  it('min / max', () => { const d = desc([3, -1, 7]); expect(d.min).toBe(-1); expect(d.max).toBe(7); });
});

describe('Biais, ET, Sigma', () => {
  it('biais relatif', () => expect(bias(102, 100).relative.value).toBeCloseTo(2));
  it('référence absente', () => expect(bias(102, null).relative.value).toBeNull());
  it('référence nulle : division par zéro évitée', () => expect(bias(1, 0).relative.value).toBeNull());
  it('erreur totale = |biais| + 1,65 CV', () => expect(totalError(-2, 2).value).toBeCloseTo(5.3));
  it('Sigma = (TEa − |biais|) / CV', () => expect(sigmaMetric(10, 2, 2).value).toBe(4));
  it('Sigma non calculé sans TEa', () => expect(sigmaMetric(null, 2, 2).value).toBeNull());
  it('Sigma non calculé si CV = 0', () => expect(sigmaMetric(10, 2, 0).value).toBeNull());
  it('taux sur effectif nul', () => expect(rate(1, 0)).toBeNull());
});

describe('Analyse des saisies', () => {
  it('virgule décimale', () => expect(parseDecimal('12,5')).toEqual({ ok: true, value: 12.5 }));
  it('point décimal', () => expect(parseDecimal('12.5')).toEqual({ ok: true, value: 12.5 }));
  it('espaces insécables', () => expect(parseDecimal('1 250,4')).toEqual({ ok: true, value: 1250.4 }));
  it('séparateurs ambigus refusés', () => expect(parseDecimal('1.250,4').ok).toBe(false));
  it('donnée manquante', () => expect(parseDecimal('NA')).toEqual({ ok: false, empty: true }));
  it('texte refusé', () => expect(parseDecimal('abc').ok).toBe(false));
  it('copier-coller Excel', () => expect(parseTable('Créat\t60,1\t120\nUrée\t4\t')).toEqual([['Créat', '60,1', '120'], ['Urée', '4', '']]));
  it('CSV point-virgule avec guillemets', () => expect(parseTable('"a;b";2')).toEqual([['a;b', '2']]));
  it('unités équivalentes', () => { expect(normalizeUnit('μmol/L')).toBe(normalizeUnit('µmol/l')); expect(normalizeUnit('umol/L')).toBe(normalizeUnit('µmol/L')); });
  it('unités différentes détectées', () => expect(normalizeUnit('mg/dL')).not.toBe(normalizeUnit('mmol/L')));
  it('export CSV : neutralise les formules', () => expect(toCsv([['=SUM(A1)']])).toContain("'=SUM"));
});
