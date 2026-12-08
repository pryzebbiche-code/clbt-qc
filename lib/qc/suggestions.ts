/** Causes possibles et actions recommandées affichées avec les alertes (aide à l'investigation, non prescriptive). */
import type { RuleCode, SuspectedError } from './rules';

const RANDOM_CAUSES = ['Bulle, caillot ou erreur de pipetage', 'Mauvaise reconstitution ou homogénéisation du contrôle', 'Erreur de transcription ou de saisie', 'Instabilité ponctuelle de l’automate (lampe, électrode, aiguille)'];
const SYSTEMATIC_CAUSES = ['Changement ou dégradation du lot de réactif', 'Calibration décalée ou périmée', 'Détérioration du matériau de contrôle (stabilité après ouverture)', 'Maintenance en retard, dérive de température ou d’optique'];
const TREND_CAUSES = ['Dégradation progressive du réactif ou du calibrant', 'Usure d’un composant (lampe, électrode)', 'Évaporation du contrôle ouvert'];

export function suggestionsFor(rules: RuleCode[], suspected: SuspectedError | null, rejected: boolean) {
  const causes = suspected === 'systematic' ? SYSTEMATIC_CAUSES : suspected === 'trend' ? TREND_CAUSES : RANDOM_CAUSES;
  const actions = rejected
    ? ['Suspendre la validation des résultats patients de la série concernée', 'Vérifier la saisie puis répéter le contrôle sans écraser le résultat initial',
       suspected === 'random' ? 'Reconstituer un flacon de contrôle neuf si la répétition est discordante' : 'Vérifier lot de réactif, calibration et maintenance ; recalibrer si nécessaire',
       'Évaluer l’impact sur les résultats patients depuis le dernier contrôle conforme', 'Documenter la non-conformité et l’action corrective']
    : ['Examiner les autres niveaux et les résultats précédents', 'Surveiller le prochain contrôle', rules.includes('7T') ? 'Rechercher une cause de tendance (réactif, calibrant, contrôle ouvert)' : 'Aucune action de rejet requise par défaut'];
  return { causes, actions };
}
