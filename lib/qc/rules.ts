/**
 * Catalogue des règles de contrôle statistique (règles de Westgard et règles complémentaires).
 * Définitions vérifiées sur la page officielle « Westgard Rules » (westgard.com/mltirule.htm) :
 *  - 1_2s : règle d'avertissement dans la procédure multirègle originale ; ne rejette pas seule la série.
 *  - R_4s : à interpréter uniquement intra-série (« within-run, not between-run »).
 *  - 4_1s et 10x : souvent appliquées inter-séries et inter-niveaux.
 *  - 2of3_2s, 3_1s, 6x, 9x : règles alternatives pour N = 3 ; 8x, 12x : variantes N = 4.
 *  - 7T : règle de tendance, rare, ne fait pas partie des règles de Westgard proprement dites.
 * Les applications informatiques n'ont pas besoin d'utiliser 1_2s comme règle déclenchante :
 * toutes les règles activées sont évaluées systématiquement.
 */
export const RULE_CODES = [
  '1_2s', '1_3s', '2_2s', 'R_4s', '4_1s', '10x',
  '3_1s', '2of3_2s', '6x', '8x', '9x', '12x', '7T',
] as const;

export type RuleCode = (typeof RULE_CODES)[number];
export type Severity = 'warning' | 'reject';
export type RuleScope = 'single' | 'within_level' | 'within_run' | 'across_levels_runs';
export type SuspectedError = 'random' | 'systematic' | 'trend';

export interface RuleSetting {
  code: RuleCode;
  enabled: boolean;
  severity: Severity;
  /** Séquence chronologique d'un même niveau (inter-séries). */
  withinLevel: boolean;
  /** Niveaux différents d'une même série analytique (intra-série, inter-niveaux). */
  withinRun: boolean;
  /** Séquence combinée tous niveaux confondus, séries successives (inter-séries, inter-niveaux). */
  acrossLevelsRuns: boolean;
}

export interface RuleDefinition {
  code: RuleCode;
  label: string;
  description: string;
  suspectedError: SuspectedError;
  /** Règle de Westgard au sens strict (7T = règle complémentaire de tendance). */
  westgard: boolean;
}

export const RULE_DEFINITIONS: Record<RuleCode, RuleDefinition> = {
  '1_2s': { code: '1_2s', label: '1₂s', description: 'Un résultat dépasse moyenne ± 2 ET (avertissement).', suspectedError: 'random', westgard: true },
  '1_3s': { code: '1_3s', label: '1₃s', description: 'Un résultat dépasse moyenne ± 3 ET.', suspectedError: 'random', westgard: true },
  '2_2s': { code: '2_2s', label: '2₂s', description: 'Deux résultats consécutifs dépassent la même limite +2 ET ou −2 ET.', suspectedError: 'systematic', westgard: true },
  'R_4s': { code: 'R_4s', label: 'R₄s', description: 'Dans une même série, un résultat dépasse +2 ET et un autre −2 ET.', suspectedError: 'random', westgard: true },
  '4_1s': { code: '4_1s', label: '4₁s', description: 'Quatre résultats consécutifs dépassent la même limite +1 ET ou −1 ET.', suspectedError: 'systematic', westgard: true },
  '10x': { code: '10x', label: '10ₓ', description: 'Dix résultats consécutifs du même côté de la moyenne.', suspectedError: 'systematic', westgard: true },
  '3_1s': { code: '3_1s', label: '3₁s', description: 'Trois résultats consécutifs dépassent la même limite +1 ET ou −1 ET.', suspectedError: 'systematic', westgard: true },
  '2of3_2s': { code: '2of3_2s', label: '2/3₂s', description: 'Deux résultats sur trois dépassent la même limite +2 ET ou −2 ET.', suspectedError: 'systematic', westgard: true },
  '6x': { code: '6x', label: '6ₓ', description: 'Six résultats consécutifs du même côté de la moyenne.', suspectedError: 'systematic', westgard: true },
  '8x': { code: '8x', label: '8ₓ', description: 'Huit résultats consécutifs du même côté de la moyenne.', suspectedError: 'systematic', westgard: true },
  '9x': { code: '9x', label: '9ₓ', description: 'Neuf résultats consécutifs du même côté de la moyenne.', suspectedError: 'systematic', westgard: true },
  '12x': { code: '12x', label: '12ₓ', description: 'Douze résultats consécutifs du même côté de la moyenne.', suspectedError: 'systematic', westgard: true },
  '7T': { code: '7T', label: '7T', description: 'Sept résultats successifs strictement croissants ou strictement décroissants (tendance, règle complémentaire).', suspectedError: 'trend', westgard: false },
};

const s = (code: RuleCode, enabled: boolean, severity: Severity, withinLevel: boolean, withinRun: boolean, acrossLevelsRuns: boolean): RuleSetting =>
  ({ code, enabled, severity, withinLevel, withinRun, acrossLevelsRuns });

/** Configuration par défaut : multirègle 1_3s/2_2s/R_4s/4_1s/10x avec 1_2s en avertissement. */
export const DEFAULT_RULE_SETTINGS: RuleSetting[] = [
  s('1_2s', true, 'warning', false, false, false),
  s('1_3s', true, 'reject', false, false, false),
  s('2_2s', true, 'reject', true, true, false),
  s('R_4s', true, 'reject', false, true, false),
  s('4_1s', true, 'reject', true, false, true),
  s('10x', true, 'reject', true, false, true),
  s('3_1s', false, 'reject', true, false, true),
  s('2of3_2s', false, 'reject', true, true, false),
  s('6x', false, 'reject', true, false, true),
  s('8x', false, 'reject', true, false, true),
  s('9x', false, 'reject', true, false, true),
  s('12x', false, 'reject', true, false, true),
  s('7T', false, 'warning', true, false, false),
];

/** Fusionne des réglages partiels avec les valeurs par défaut (la valeur la plus spécifique l'emporte). */
export function resolveRuleSettings(...layers: Array<Partial<RuleSetting> & { code: RuleCode }>[]): RuleSetting[] {
  const map = new Map<RuleCode, RuleSetting>(DEFAULT_RULE_SETTINGS.map((r) => [r.code, { ...r }]));
  for (const layer of layers) {
    for (const item of layer) {
      const cur = map.get(item.code);
      if (cur) map.set(item.code, { ...cur, ...item });
    }
  }
  return RULE_CODES.map((c) => map.get(c)!);
}
