/**
 * Moteur d'évaluation des règles de contrôle statistique — indépendant de l'interface.
 * Exécuté côté serveur (route /api/qc/results) avant l'enregistrement transactionnel.
 *
 * Conventions documentées (voir docs/MOTEUR_WESTGARD.md) :
 *  - « dépasse » = strictement supérieur : |z| = 2,000 n'enfreint pas 1_2s.
 *  - Côté de la moyenne : z > 0 ou z < 0 ; z = 0 interrompt une séquence « x ».
 *  - Ordre chronologique : date/heure de série, puis ordre de saisie (seq), puis ordre du niveau.
 *  - Résultats introduits rétrospectivement : seul l'historique antérieur au point est utilisé.
 *  - Répétitions : la dernière mesure d'un niveau dans une série remplace les précédentes pour
 *    l'évaluation des séquences ultérieures ; les mesures initiales et leurs violations sont conservées.
 *  - R_4s n'est jamais appliquée entre deux séries différentes.
 *  - Le moteur ne mélange pas les contextes : l'appelant fournit l'historique d'un seul contexte
 *    analytique (paramètre + automate + méthode + lot de contrôle).
 */
import { RULE_DEFINITIONS, type RuleCode, type RuleScope, type RuleSetting, type Severity, type SuspectedError } from './rules';

export interface QcPoint {
  id: string;
  levelId: string;
  /** Ordre d'affichage du niveau (L1 = 1, L2 = 2…), utilisé pour ordonner les points d'une même série. */
  levelOrder: number;
  runId: string;
  /** Date/heure ISO de la série analytique. */
  runAt: string;
  /** Ordre de saisie strictement croissant (horodatage de création ou compteur). */
  seq: number;
  z: number;
}

export interface Violation {
  rule: RuleCode;
  severity: Severity;
  scope: RuleScope;
  involved: string[];
  suspectedError: SuspectedError;
}

export interface Evaluation {
  pointId: string;
  violations: Violation[];
  /** Pire gravité : 'reject' > 'warning' > 'ok'. */
  status: 'ok' | 'warning' | 'reject';
  /** Nombre de points d'historique postérieurs au point (saisie rétrospective). */
  laterPoints: number;
}

export function zScore(value: number, mean: number, sd: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(mean) || !Number.isFinite(sd) || sd <= 0) return Number.NaN;
  return (value - mean) / sd;
}

const cmpRunAt = (a: QcPoint, b: QcPoint) => {
  const ta = Date.parse(a.runAt), tb = Date.parse(b.runAt);
  return ta - tb;
};

/** Tri chronologique d'une séquence d'un même niveau. */
export function chronological(a: QcPoint, b: QcPoint): number {
  return cmpRunAt(a, b) || a.seq - b.seq || a.levelOrder - b.levelOrder;
}

/** Tri chronologique combiné (inter-niveaux) : série puis ordre des niveaux. */
function combinedOrder(a: QcPoint, b: QcPoint): number {
  return cmpRunAt(a, b) || (a.runId === b.runId ? a.levelOrder - b.levelOrder || a.seq - b.seq : a.seq - b.seq);
}

function isBefore(p: QcPoint, cand: QcPoint): boolean {
  const d = cmpRunAt(p, cand);
  if (d !== 0) return d < 0;
  return p.seq < cand.seq;
}

/** Ne conserve que la dernière mesure (seq max) par couple niveau/série. */
export function latestPerLevelRun(points: QcPoint[]): QcPoint[] {
  const m = new Map<string, QcPoint>();
  for (const p of points) {
    const k = `${p.levelId}|${p.runId}`;
    const cur = m.get(k);
    if (!cur || p.seq > cur.seq) m.set(k, p);
  }
  return [...m.values()];
}

type Side = 1 | -1;
const sideOf = (z: number): Side | 0 => (z > 0 ? 1 : z < 0 ? -1 : 0);

/** Les n derniers points dépassent tous la limite k du même côté (k = 0 : même côté de la moyenne). */
function lastNExceed(seq: QcPoint[], n: number, k: number): QcPoint[] | null {
  if (seq.length < n) return null;
  const w = seq.slice(-n);
  const side = sideOf(w[w.length - 1].z);
  if (side === 0) return null;
  return w.every((p) => side * p.z > k) ? w : null;
}

function twoOfThree(seq: QcPoint[]): QcPoint[] | null {
  if (seq.length < 3) return null;
  const w = seq.slice(-3);
  const cand = w[2];
  const side = sideOf(cand.z);
  if (side === 0 || side * cand.z <= 2) return null;
  const hits = w.filter((p) => side * p.z > 2);
  return hits.length >= 2 ? hits : null;
}

function trend(seq: QcPoint[], n: number): QcPoint[] | null {
  if (seq.length < n) return null;
  const w = seq.slice(-n);
  const up = w.slice(1).every((p, i) => p.z > w[i].z);
  const down = w.slice(1).every((p, i) => p.z < w[i].z);
  return up || down ? w : null;
}

/** Règles de comptage intra-série : au moins n points de la série dépassent k du côté du candidat. */
function inRunCount(run: QcPoint[], cand: QcPoint, n: number, k: number): QcPoint[] | null {
  const side = sideOf(cand.z);
  if (side === 0 || side * cand.z <= k) return null;
  const hits = run.filter((p) => side * p.z > k);
  return hits.length >= n ? hits : null;
}

type Detector = (seq: QcPoint[]) => QcPoint[] | null;
const SEQUENTIAL: Partial<Record<RuleCode, Detector>> = {
  '2_2s': (q) => lastNExceed(q, 2, 2),
  '4_1s': (q) => lastNExceed(q, 4, 1),
  '3_1s': (q) => lastNExceed(q, 3, 1),
  '2of3_2s': twoOfThree,
  '6x': (q) => lastNExceed(q, 6, 0),
  '8x': (q) => lastNExceed(q, 8, 0),
  '9x': (q) => lastNExceed(q, 9, 0),
  '10x': (q) => lastNExceed(q, 10, 0),
  '12x': (q) => lastNExceed(q, 12, 0),
  '7T': (q) => trend(q, 7),
};
const IN_RUN: Partial<Record<RuleCode, [number, number]>> = {
  '2_2s': [2, 2], '4_1s': [4, 1], '3_1s': [3, 1], '2of3_2s': [2, 2],
  '6x': [6, 0], '8x': [8, 0], '9x': [9, 0], '10x': [10, 0], '12x': [12, 0],
};

/**
 * Évalue un point candidat au regard de l'historique d'un même contexte analytique.
 * @param history points du même contexte (le candidat peut y figurer, il est ignoré).
 */
export function evaluatePoint(cand: QcPoint, history: QcPoint[], settings: RuleSetting[]): Evaluation {
  if (!Number.isFinite(cand.z)) throw new Error('Z-score non calculable (valeur ou cible invalide).');
  const others = history.filter((p) => p.id !== cand.id && Number.isFinite(p.z));
  const laterPoints = others.filter((p) => !isBefore(p, cand)).length;
  const prior = latestPerLevelRun(others.filter((p) => isBefore(p, cand)))
    // le candidat remplace une mesure antérieure du même niveau dans la même série (répétition)
    .filter((p) => !(p.levelId === cand.levelId && p.runId === cand.runId));

  const levelSeq = [...prior.filter((p) => p.levelId === cand.levelId).sort(chronological), cand];
  const runSet = [...prior.filter((p) => p.runId === cand.runId && p.levelId !== cand.levelId), cand];
  const combined = [...prior.sort(combinedOrder), cand];

  const out: Violation[] = [];
  const push = (rule: RuleCode, severity: Severity, scope: RuleScope, pts: QcPoint[]) => {
    if (out.some((v) => v.rule === rule)) return;
    out.push({ rule, severity, scope, involved: pts.map((p) => p.id), suspectedError: RULE_DEFINITIONS[rule].suspectedError });
  };

  for (const st of settings) {
    if (!st.enabled) continue;
    const r = st.code;
    if (r === '1_3s') { if (Math.abs(cand.z) > 3) push(r, st.severity, 'single', [cand]); continue; }
    if (r === '1_2s') { if (Math.abs(cand.z) > 2) push(r, st.severity, 'single', [cand]); continue; }
    if (r === 'R_4s') {
      // Intra-série uniquement, quel que soit le réglage.
      const opp = runSet.find((p) => p.id !== cand.id && ((cand.z > 2 && p.z < -2) || (cand.z < -2 && p.z > 2)));
      if (opp) push(r, st.severity, 'within_run', [opp, cand]);
      continue;
    }
    if (st.withinRun && IN_RUN[r] && runSet.length > 1) {
      const [n, k] = IN_RUN[r]!;
      const hit = inRunCount(runSet, cand, n, k);
      if (hit && hit.length > 1) { push(r, st.severity, 'within_run', hit); continue; }
    }
    const det = SEQUENTIAL[r];
    if (!det) continue;
    if (st.withinLevel) {
      const hit = det(levelSeq);
      if (hit) { push(r, st.severity, 'within_level', hit); continue; }
    }
    if (st.acrossLevelsRuns) {
      const hit = det(combined);
      // n'est retenue que si la fenêtre combine réellement plusieurs niveaux
      if (hit && new Set(hit.map((p) => p.levelId)).size > 1) push(r, st.severity, 'across_levels_runs', hit);
    }
  }
  const status = out.some((v) => v.severity === 'reject') ? 'reject' : out.length ? 'warning' : 'ok';
  return { pointId: cand.id, violations: out, status, laterPoints };
}

/**
 * Évalue successivement plusieurs points (saisie groupée) : chaque point évalué rejoint l'historique.
 */
export function evaluateBatch(cands: QcPoint[], history: QcPoint[], settingsFor: (p: QcPoint) => RuleSetting[]): Evaluation[] {
  const hist = [...history];
  const ordered = [...cands].sort(chronological);
  const res: Evaluation[] = [];
  for (const c of ordered) {
    res.push(evaluatePoint(c, hist, settingsFor(c)));
    hist.push(c);
  }
  return res;
}

export type RunStatus = 'pending' | 'incomplete' | 'conforming' | 'warning' | 'rejected';

/** Statut analytique d'une série : une série incomplète n'est jamais déclarée conforme. */
export function runStatus(expectedLevelIds: string[], finals: { levelId: string; status: Evaluation['status'] }[]): RunStatus {
  if (!finals.length) return 'pending';
  if (finals.some((f) => f.status === 'reject')) return 'rejected';
  const done = new Set(finals.map((f) => f.levelId));
  if (expectedLevelIds.some((id) => !done.has(id))) return 'incomplete';
  return finals.some((f) => f.status === 'warning') ? 'warning' : 'conforming';
}
