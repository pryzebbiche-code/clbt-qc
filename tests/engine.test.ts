import { describe, it, expect } from 'vitest';
import { evaluatePoint, evaluateBatch, runStatus, zScore, type QcPoint } from '../lib/qc/engine';
import { DEFAULT_RULE_SETTINGS, resolveRuleSettings, RULE_CODES, type RuleCode } from '../lib/qc/rules';

let seq = 0;
const day = (d: number, h = 8) => new Date(Date.UTC(2026, 0, 1 + d, h)).toISOString();
const P = (z: number, d: number, level = 'L1', run?: string, order?: number): QcPoint => ({
  id: `p${++seq}`, levelId: level, levelOrder: order ?? Number(level.slice(1)), runId: run ?? `R${d}`, runAt: day(d), seq, z,
});
/** Seulement la règle testée, dans les portées demandées. */
const only = (code: RuleCode, scopes: { level?: boolean; run?: boolean; across?: boolean } = { level: true }) =>
  resolveRuleSettings(RULE_CODES.map((c) => ({ code: c, enabled: false })), [
    { code, enabled: true, withinLevel: !!scopes.level, withinRun: !!scopes.run, acrossLevelsRuns: !!scopes.across },
  ]);
const rules = (e: ReturnType<typeof evaluatePoint>) => e.violations.map((v) => v.rule);
/** Construit une séquence de z pour un niveau et évalue le dernier point. */
const seqEval = (zs: number[], code: RuleCode, level = 'L1') => {
  const pts = zs.map((z, i) => P(z, i, level));
  return evaluatePoint(pts[pts.length - 1], pts.slice(0, -1), only(code));
};

describe('Z-score', () => {
  it('calcule (x − m) / ET', () => expect(zScore(66, 60, 2)).toBe(3));
  it('refuse un ET nul, négatif ou non numérique', () => {
    expect(zScore(1, 1, 0)).toBeNaN(); expect(zScore(1, 1, -2)).toBeNaN(); expect(zScore(Number.NaN, 1, 1)).toBeNaN();
  });
  it('le moteur refuse un point non calculable', () => expect(() => evaluatePoint(P(Number.NaN, 0), [], DEFAULT_RULE_SETTINGS)).toThrow());
});

describe('1_2s (avertissement)', () => {
  it('exactement à +2 ET : non déclenchée', () => expect(rules(seqEval([2], '1_2s'))).toEqual([]));
  it('au-delà de +2 ET : déclenchée', () => expect(rules(seqEval([2.01], '1_2s'))).toEqual(['1_2s']));
  it('au-delà de −2 ET : déclenchée', () => expect(rules(seqEval([-2.5], '1_2s'))).toEqual(['1_2s']));
  it('gravité par défaut = avertissement, statut warning', () => {
    const e = evaluatePoint(P(2.5, 0), [], DEFAULT_RULE_SETTINGS);
    expect(e.status).toBe('warning'); expect(e.violations[0].severity).toBe('warning');
  });
});

describe('1_3s', () => {
  it('exactement à ±3 ET : non déclenchée', () => { expect(rules(seqEval([3], '1_3s'))).toEqual([]); expect(rules(seqEval([-3], '1_3s'))).toEqual([]); });
  it('au-delà : déclenchée des deux côtés', () => { expect(rules(seqEval([3.01], '1_3s'))).toEqual(['1_3s']); expect(rules(seqEval([-3.4], '1_3s'))).toEqual(['1_3s']); });
  it('valeur aberrante (z = 15) : rejet', () => expect(evaluatePoint(P(15, 0), [], DEFAULT_RULE_SETTINGS).status).toBe('reject'));
});

describe('2_2s', () => {
  it('deux consécutifs > +2 ET, même niveau, inter-séries', () => expect(rules(seqEval([2.1, 2.2], '2_2s'))).toEqual(['2_2s']));
  it('deux consécutifs < −2 ET', () => expect(rules(seqEval([-2.1, -2.2], '2_2s'))).toEqual(['2_2s']));
  it('côtés opposés : non déclenchée', () => expect(rules(seqEval([2.1, -2.2], '2_2s'))).toEqual([]));
  it('limite exacte (2,0) : non déclenchée', () => expect(rules(seqEval([2.0, 2.5], '2_2s'))).toEqual([]));
  it('non consécutifs : non déclenchée', () => expect(rules(seqEval([2.1, 0.5, 2.2], '2_2s'))).toEqual([]));
  it('intra-série, deux niveaux', () => {
    const a = P(2.3, 0, 'L1', 'R'), b = P(2.4, 0, 'L2', 'R');
    const e = evaluatePoint(b, [a], only('2_2s', { run: true }));
    expect(rules(e)).toEqual(['2_2s']); expect(e.violations[0].scope).toBe('within_run');
  });
});

describe('R_4s', () => {
  it('intra-série : +2,1 et −2,1', () => {
    const a = P(-2.1, 0, 'L1', 'R'), b = P(2.1, 0, 'L2', 'R');
    expect(rules(evaluatePoint(b, [a], only('R_4s')))).toEqual(['R_4s']);
  });
  it('jamais entre deux séries différentes', () => {
    const a = P(-2.5, 0, 'L1', 'R1'), b = P(2.5, 1, 'L2', 'R2');
    expect(rules(evaluatePoint(b, [a], only('R_4s', { level: true, run: true, across: true })))).toEqual([]);
  });
  it('jamais entre deux séries successives d’un même niveau', () => expect(rules(seqEval([-2.5, 2.5], 'R_4s'))).toEqual([]));
  it('limites exactes ±2 : non déclenchée', () => {
    const a = P(-2, 0, 'L1', 'R'), b = P(2.5, 0, 'L2', 'R');
    expect(rules(evaluatePoint(b, [a], only('R_4s')))).toEqual([]);
  });
  it('écart > 4 ET sans franchir ±2 de part et d’autre : non déclenchée (définition officielle)', () => {
    const a = P(-1.5, 0, 'L1', 'R'), b = P(3.0, 0, 'L2', 'R');
    expect(rules(evaluatePoint(b, [a], only('R_4s')))).toEqual([]);
  });
});

describe('4_1s et 3_1s', () => {
  it('4_1s : quatre > +1 ET', () => expect(rules(seqEval([1.1, 1.2, 1.5, 1.1], '4_1s'))).toEqual(['4_1s']));
  it('4_1s : trois seulement', () => expect(rules(seqEval([0.2, 1.2, 1.5, 1.1], '4_1s'))).toEqual([]));
  it('4_1s : limite exacte 1,0', () => expect(rules(seqEval([1.1, 1.0, 1.5, 1.1], '4_1s'))).toEqual([]));
  it('4_1s : côté négatif', () => expect(rules(seqEval([-1.1, -1.2, -1.5, -1.1], '4_1s'))).toEqual(['4_1s']));
  it('4_1s inter-niveaux inter-séries (2 niveaux × 2 séries)', () => {
    const a = P(1.2, 0, 'L1', 'R0'), b = P(1.3, 0, 'L2', 'R0'), c = P(1.1, 1, 'L1', 'R1'), d = P(1.4, 1, 'L2', 'R1');
    const e = evaluatePoint(d, [a, b, c], only('4_1s', { across: true }));
    expect(rules(e)).toEqual(['4_1s']); expect(e.violations[0].scope).toBe('across_levels_runs');
  });
  it('3_1s : trois > +1 ET', () => expect(rules(seqEval([1.1, 1.2, 1.5], '3_1s'))).toEqual(['3_1s']));
});

describe('Règles « x » (même côté de la moyenne)', () => {
  for (const [code, n] of [['6x', 6], ['8x', 8], ['9x', 9], ['10x', 10], ['12x', 12]] as const) {
    it(`${code} : ${n} points du même côté`, () => expect(rules(seqEval(Array(n).fill(0.3), code))).toEqual([code]));
    it(`${code} : ${n - 1} points seulement`, () => expect(rules(seqEval([-0.3, ...Array(n - 1).fill(0.3)], code))).toEqual([]));
    it(`${code} : un z = 0 interrompt la séquence`, () => expect(rules(seqEval([0, ...Array(n - 1).fill(-0.3)], code))).toEqual([]));
  }
  it('10x inter-niveaux : 5 séries × 2 niveaux', () => {
    const pts: QcPoint[] = [];
    for (let d = 0; d < 5; d++) { pts.push(P(0.4, d, 'L1', `R${d}`)); pts.push(P(0.6, d, 'L2', `R${d}`)); }
    const e = evaluatePoint(pts[9], pts.slice(0, 9), only('10x', { across: true }));
    expect(rules(e)).toEqual(['10x']);
  });
});

describe('2of3_2s', () => {
  it('deux sur trois > +2 ET dont le dernier', () => expect(rules(seqEval([2.2, 0.1, 2.3], '2of3_2s'))).toEqual(['2of3_2s']));
  it('dernier point non concerné : non déclenchée (déjà signalée)', () => expect(rules(seqEval([2.2, 2.3, 0.1], '2of3_2s'))).toEqual([]));
  it('côtés opposés', () => expect(rules(seqEval([-2.2, 0.1, 2.3], '2of3_2s'))).toEqual([]));
  it('intra-série, 3 niveaux', () => {
    const a = P(2.2, 0, 'L1', 'R'), b = P(0.1, 0, 'L2', 'R'), c = P(2.5, 0, 'L3', 'R');
    expect(rules(evaluatePoint(c, [a, b], only('2of3_2s', { run: true })))).toEqual(['2of3_2s']);
  });
});

describe('7T (tendance complémentaire)', () => {
  it('7 croissants stricts', () => expect(rules(seqEval([-1, -0.6, -0.2, 0.1, 0.4, 0.8, 1.1], '7T'))).toEqual(['7T']));
  it('7 décroissants stricts', () => expect(rules(seqEval([1, 0.6, 0.2, -0.1, -0.4, -0.8, -1.1], '7T'))).toEqual(['7T']));
  it('égalité : non stricte, non déclenchée', () => expect(rules(seqEval([-1, -0.6, -0.6, 0.1, 0.4, 0.8, 1.1], '7T'))).toEqual([]));
  it('6 points seulement', () => expect(rules(seqEval([-0.6, -0.2, 0.1, 0.4, 0.8, 1.1], '7T'))).toEqual([]));
});

describe('Ordre chronologique, rétrospectif, dates identiques', () => {
  it('saisie rétrospective : seul l’historique antérieur est utilisé', () => {
    const later = P(2.5, 5); const early = P(2.5, 1); // saisi après mais daté avant
    const e = evaluatePoint(early, [later], only('2_2s'));
    expect(rules(e)).toEqual([]); expect(e.laterPoints).toBe(1);
  });
  it('dates identiques : départage par ordre de saisie', () => {
    const a = P(2.4, 0, 'L1', 'Ra'); const b = { ...P(2.4, 0, 'L1', 'Rb') };
    expect(rules(evaluatePoint(b, [a], only('2_2s')))).toEqual(['2_2s']);
    expect(rules(evaluatePoint(a, [b], only('2_2s')))).toEqual([]);
  });
});

describe('Répétitions', () => {
  it('la répétition remplace la mesure initiale dans la séquence', () => {
    const prev = P(2.3, 0); const first = P(2.4, 1, 'L1', 'R1'); const rep = P(0.2, 1, 'L1', 'R1');
    // la répétition ne forme pas 2_2s avec la mesure initiale de la même série
    expect(rules(evaluatePoint(rep, [prev, first], only('2_2s')))).toEqual([]);
    // le point suivant utilise la répétition (0,2) et non la mesure initiale (2,4)
    const next = P(2.5, 2);
    expect(rules(evaluatePoint(next, [prev, first, rep], only('2_2s')))).toEqual([]);
  });
  it('la violation initiale est conservée (évaluation indépendante)', () => {
    const prev = P(2.3, 0); const first = P(2.4, 1, 'L1', 'R1');
    expect(rules(evaluatePoint(first, [prev], only('2_2s')))).toEqual(['2_2s']);
  });
});

describe('Changements de lot et de cible', () => {
  it('l’appelant restreint l’historique au lot : pas de séquence à travers un changement de lot', () => {
    const oldLot = [P(2.3, 0)].map((p) => ({ ...p, lot: 'A' }));
    const cand = { ...P(2.4, 1), lot: 'B' };
    const hist = oldLot.filter((p) => p.lot === cand.lot);
    expect(rules(evaluatePoint(cand, hist, only('2_2s')))).toEqual([]);
  });
  it('changement de cible : les Z sont calculés avec la cible en vigueur', () => {
    const z1 = zScore(104.2, 100, 2); const z2 = zScore(108.6, 104, 2.2); // nouvelle version de cible
    const a = P(z1, 0), b = P(z2, 1);
    expect(rules(evaluatePoint(b, [a], only('2_2s')))).toEqual(['2_2s']);
  });
});

describe('Niveaux multiples et saisie groupée', () => {
  it('evaluateBatch : chaque point rejoint l’historique (R_4s sur le second niveau)', () => {
    const a = P(-2.6, 0, 'L1', 'R'), b = P(2.6, 0, 'L2', 'R');
    const ev = evaluateBatch([a, b], [], () => DEFAULT_RULE_SETTINGS);
    expect(ev[0].violations.map((v) => v.rule)).toEqual(['1_2s']);
    expect(ev[1].violations.map((v) => v.rule)).toContain('R_4s');
  });
  it('niveaux indépendants : la séquence intra-niveau ignore les autres niveaux', () => {
    const a = P(2.3, 0, 'L2'); const b = P(2.4, 1, 'L1');
    expect(rules(evaluatePoint(b, [a], only('2_2s')))).toEqual([]);
  });
});

describe('Statut de série', () => {
  it('série incomplète ≠ conforme', () => expect(runStatus(['L1', 'L2'], [{ levelId: 'L1', status: 'ok' }])).toBe('incomplete'));
  it('série vide = en attente', () => expect(runStatus(['L1'], [])).toBe('pending'));
  it('rejet prioritaire même incomplète', () => expect(runStatus(['L1', 'L2'], [{ levelId: 'L1', status: 'reject' }])).toBe('rejected'));
  it('complète avec avertissement', () => expect(runStatus(['L1', 'L2'], [{ levelId: 'L1', status: 'ok' }, { levelId: 'L2', status: 'warning' }])).toBe('warning'));
  it('complète conforme', () => expect(runStatus(['L1'], [{ levelId: 'L1', status: 'ok' }])).toBe('conforming'));
});

describe('Configuration des règles', () => {
  it('le réglage le plus spécifique l’emporte', () => {
    const r = resolveRuleSettings([{ code: '1_2s', severity: 'reject' }], [{ code: '1_2s', enabled: false }]);
    const x = r.find((s) => s.code === '1_2s')!; expect(x.severity).toBe('reject'); expect(x.enabled).toBe(false);
  });
  it('13 règles disponibles', () => expect(RULE_CODES).toHaveLength(13));
});
