import { bias, sigmaMetric, totalError } from './stats';
import type { ControlLevel, ControlTarget, TargetVersion } from '@/lib/types';

export interface LevelStatsRow { control_level_id: string; n: number; mean: number | null; sd: number | null; cv: number | null; min: number | null; max: number | null; median: number | null; n_ok: number; n_warning: number; n_reject: number; mean_z: number | null }
export interface Performance {
  level: ControlLevel; stats: LevelStatsRow; target?: TargetVersion; objective?: ControlTarget;
  reference: number | null; referenceSource: string | null; biasPct: number | null; biasAbs: number | null; deviationFromTargetPct: number | null;
  te: number | null; sigma: number | null; sigmaReason?: string; cvExceeded: boolean; conformity: number | null; rejectRate: number | null;
}

/**
 * Performance analytique d'un niveau. Le biais n'est calculé que par rapport à une référence appropriée :
 * valeur de référence documentée (control_targets.reference_value) ou, à défaut, cible issue d'un groupe interlaboratoires.
 * L'écart à la cible du CQI est présenté séparément et n'entre pas dans le calcul Sigma.
 */
export function performance(level: ControlLevel, s: LevelStatsRow, target?: TargetVersion, objective?: ControlTarget): Performance {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const mean = num(s.mean), cv = num(s.cv);
  let reference: number | null = null, referenceSource: string | null = null;
  if (objective?.reference_value !== null && objective?.reference_value !== undefined) { reference = Number(objective.reference_value); referenceSource = objective.reference_source ?? 'Valeur de référence'; }
  else if (target?.source === 'peer_group') { reference = Number(target.mean); referenceSource = `Groupe interlaboratoires${target.source_detail ? ' — ' + target.source_detail : ''}`; }
  const b = bias(mean, reference);
  const dev = mean !== null && target ? bias(mean, Number(target.mean)).relative.value : null;
  const te = totalError(b.relative.value, cv);
  const sg = sigmaMetric(num(objective?.tea_percent), b.relative.value, cv);
  const total = Number(s.n_ok) + Number(s.n_warning) + Number(s.n_reject);
  return {
    level, stats: s, target, objective, reference, referenceSource, biasPct: b.relative.value, biasAbs: b.absolute.value, deviationFromTargetPct: dev,
    te: te.value, sigma: sg.value, sigmaReason: sg.reason, cvExceeded: !!(objective?.cv_target && cv !== null && cv > Number(objective.cv_target)),
    conformity: total ? (100 * (Number(s.n_ok) + Number(s.n_warning))) / total : null, rejectRate: total ? (100 * Number(s.n_reject)) / total : null,
  };
}
export const sigmaTone = (s: number | null) => (s === null ? 'missing' : s >= 6 ? 'ok' : s >= 4 ? 'info' : s >= 3 ? 'warn' : 'bad') as 'ok' | 'info' | 'warn' | 'bad' | 'missing';
export const sigmaLabel = (s: number | null) => (s === null ? 'Non calculé' : s >= 6 ? 'Classe mondiale' : s >= 5 ? 'Excellent' : s >= 4 ? 'Bon' : s >= 3 ? 'Marginal' : 'Insuffisant');
