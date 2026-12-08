# Moteur des règles de contrôle — spécification et conventions

Code : `lib/qc/engine.ts`, `lib/qc/rules.ts` (TypeScript pur, sans dépendance à l'interface). Exécution : **côté serveur** dans la route `POST /api/qc/results` (`lib/qc/server-evaluate.ts`), puis enregistrement transactionnel par la fonction PostgreSQL `qc_commit`, qui **recalcule et vérifie le Z-score** (écart > 10⁻⁶ ⇒ refus et annulation complète).

## 1. Références
- Westgard QC, page « Westgard Rules » (westgard.com/mltirule.htm), consultée le 8/12/2026 : définitions de 1₂s (avertissement), 1₃s, 2₂s, R₄s (« within-run, not between-run »), 4₁s, 10ₓ, règles alternatives 2of3₂s, 3₁s, 6ₓ, 9ₓ (N = 3), 8ₓ, 12ₓ, et règle de tendance 7T (non incluse dans les règles de Westgard). La même page indique que les applications informatiques n'ont pas besoin d'utiliser 1₂s comme règle déclenchante.
- CLSI C24 (Statistical Quality Control for Quantitative Measurement Procedures: Principles and Definitions). **Non consulté directement** dans le cadre de ce développement (document payant) : la conformité détaillée à C24 reste à vérifier par le laboratoire.

## 2. Définitions implémentées
| Règle | Condition (z = (x − moyenne cible) / ET cible) | Gravité par défaut | Portées par défaut |
|---|---|---|---|
| 1₂s | \|z\| > 2 | Avertissement | point isolé |
| 1₃s | \|z\| > 3 | Rejet | point isolé |
| 2₂s | 2 consécutifs > +2 ou < −2 | Rejet | intra-niveau, intra-série |
| R₄s | dans une même série : un z > +2 et un autre z < −2 | Rejet | **intra-série uniquement (forcé)** |
| 4₁s | 4 consécutifs > +1 ou < −1 | Rejet | intra-niveau, inter-niveaux inter-séries |
| 10ₓ | 10 consécutifs du même côté (z > 0 ou z < 0) | Rejet | intra-niveau, inter-niveaux inter-séries |
| 3₁s, 6ₓ, 8ₓ, 9ₓ, 12ₓ | idem avec n = 3, 6, 8, 9, 12 | Rejet (désactivées) | intra-niveau, inter-niveaux |
| 2of3₂s | 2 des 3 derniers > +2 (ou < −2), **dont le point courant** | Rejet (désactivée) | intra-niveau, intra-série |
| 7T | 7 valeurs successives strictement croissantes ou décroissantes | Avertissement (désactivée) | intra-niveau |

Conventions : « dépasse » = **strictement** (z = 2,000 n'enfreint pas 1₂s) ; z = 0 interrompt une séquence « même côté » ; égalité de deux valeurs successives interrompt 7T.

## 3. Fenêtres et ordre chronologique
- **Contexte analytique** : même paramètre, automate et méthode ; niveaux des lots **actifs** (les lots « en évaluation » ne se mêlent pas aux séquences inter-niveaux). Chaque niveau étant propre à un lot, les séquences intra-niveau ne traversent jamais un changement de lot.
- **Ordre** : date/heure de série, puis ordre de saisie (identité `seq`), puis ordre du niveau.
- **Historique utilisé** : uniquement les résultats valides **antérieurs** au point évalué (fenêtre de 400 jours). Saisie rétrospective : les points postérieurs ne sont pas réévalués (décisions déjà tracées) ; une alerte « saisie rétrospective » est créée pour revue biologique.
- **Intra-série (inter-niveaux)** : au moins n points de la série dépassent la limite du côté du point courant.
- **Inter-niveaux inter-séries** : séquence combinée (série puis ordre du niveau) ; retenue seulement si la fenêtre contient au moins deux niveaux.
- **Changement de cible** : z calculé avec la version de cible en vigueur à la date de la série (`current_target`) ; les séquences en Z continuent à travers une nouvelle version du même lot.

## 4. Répétitions et corrections
- Une répétition (même niveau, même série) est enregistrée comme nouveau résultat (`is_repeat`, `repeat_of`) : le résultat initial et ses violations sont conservés.
- Pour les évaluations ultérieures, seule la **dernière** mesure d'un niveau dans une série est prise en compte.
- Le statut de série est calculé sur les dernières mesures ; la décision du biologiste (`decide_run`) est enregistrée séparément.
- Correction : nouvelle mesure réévaluée, ancienne marquée « corrigée » (jamais modifiée), révision justifiée et auditée.

## 5. Statut de série
`pending` (aucun résultat) → `rejected` (au moins un rejet) → `incomplete` (niveau attendu manquant : **jamais conforme**) → `warning` → `conforming`. Niveaux attendus : niveaux actifs à fréquence « chaque série » ou « quotidienne » des lots actifs, pour chaque paramètre présent dans la série.

## 6. Configuration
Résolution du plus général au plus spécifique : défauts de la base (`westgard_rules`) → laboratoire → méthode → automate → paramètre → paramètre × automate → niveau (`rule_configurations`). Les contrôles qualitatifs ne sont jamais soumis aux règles statistiques : conformité = résultat obtenu identique au résultat attendu ; « invalide » = non conforme.
