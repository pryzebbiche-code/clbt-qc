/** Calculs statistiques du CQI — gestion explicite des données insuffisantes et des divisions par zéro. */
export interface Descriptive {
  n: number; mean: number | null; median: number | null; sd: number | null; variance: number | null;
  cv: number | null; min: number | null; max: number | null;
}

export function cleanNumbers(values: unknown[]): number[] {
  return values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
}

export function describe(input: unknown[]): Descriptive {
  const v = cleanNumbers(input);
  const n = v.length;
  if (!n) return { n, mean: null, median: null, sd: null, variance: null, cv: null, min: null, max: null };
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sorted = [...v].sort((a, b) => a - b);
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const variance = n > 1 ? v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : null;
  const sd = variance === null ? null : Math.sqrt(variance);
  // CV pertinent uniquement pour une moyenne strictement positive (échelle de rapport).
  const cv = sd !== null && mean > 0 ? (100 * sd) / mean : null;
  return { n, mean, median, sd, variance, cv, min: sorted[0], max: sorted[n - 1] };
}

export interface Guarded { value: number | null; reason?: string }

/** Biais par rapport à une valeur de référence appropriée (pairs, matériau certifié…), et non la cible du CQI. */
export function bias(observedMean: number | null, reference: number | null | undefined): { absolute: Guarded; relative: Guarded } {
  if (observedMean === null) return { absolute: { value: null, reason: 'Moyenne observée indisponible' }, relative: { value: null, reason: 'Moyenne observée indisponible' } };
  if (reference === null || reference === undefined || !Number.isFinite(reference)) {
    return { absolute: { value: null, reason: 'Valeur de référence non définie' }, relative: { value: null, reason: 'Valeur de référence non définie' } };
  }
  const absolute = observedMean - reference;
  if (reference === 0) return { absolute: { value: absolute }, relative: { value: null, reason: 'Référence nulle : biais relatif non calculable' } };
  return { absolute: { value: absolute }, relative: { value: (100 * absolute) / reference } };
}

/** Erreur totale estimée : ET% = |biais%| + 1,65 × CV% (estimation unilatérale à 95 %, documentée). */
export function totalError(biasPct: number | null, cvPct: number | null, k = 1.65): Guarded {
  if (biasPct === null) return { value: null, reason: 'Biais indisponible' };
  if (cvPct === null) return { value: null, reason: 'CV indisponible' };
  return { value: Math.abs(biasPct) + k * cvPct };
}

/** Sigma = (TEa% − |biais%|) / CV%. Non calculé sans TEa documentée, biais valide et CV > 0. */
export function sigmaMetric(teaPct: number | null | undefined, biasPct: number | null, cvPct: number | null): Guarded {
  if (teaPct === null || teaPct === undefined || !(teaPct > 0)) return { value: null, reason: 'TEa non documentée' };
  if (biasPct === null) return { value: null, reason: 'Biais par rapport à une référence non disponible' };
  if (cvPct === null || !(cvPct > 0)) return { value: null, reason: 'CV nul ou indisponible' };
  return { value: (teaPct - Math.abs(biasPct)) / cvPct };
}

export function rate(part: number, total: number): number | null {
  return total > 0 ? (100 * part) / total : null;
}

export const fmt = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
