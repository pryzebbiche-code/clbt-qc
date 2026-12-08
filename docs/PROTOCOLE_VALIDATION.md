# Protocole de validation du logiciel CLBT-QC V1.0

Objet : démontrer que le logiciel calcule, évalue, enregistre et trace les contrôles qualité internes conformément aux exigences du laboratoire, en appui à la démarche ISO 15189:2022. Le logiciel ne garantit pas à lui seul l'accréditation ; la validation finale est **biologique, informatique et institutionnelle**.

## 1. Niveaux de validation
| Niveau | Contenu | Statut au 08/12/2026 |
|---|---|---|
| V1 — Tests unitaires du moteur et des statistiques | 93 cas (`tests/engine.test.ts`, `tests/stats.test.ts`) | **Exécutés : 93/93 conformes** |
| V2 — Tests SQL (migrations, RLS, intégrité, audit, atomicité) | 57 contrôles (`supabase/tests/10_functional.sql`) + reprise V0.2 + idempotence | **Exécutés sur PostgreSQL 16 local : 57/57 conformes** |
| V3 — Intégration moteur TypeScript ↔ RLS ↔ `qc_commit` | 10 cas (`tests/integration/commit.int.test.ts`) | **Exécutés sur PostgreSQL 16 local : 10/10 conformes** |
| V4 — Compilation | `tsc`, `next lint`, `next build` | **Réussis** |
| V5 — Tests sur Supabase réel (Auth, PostgREST, temps réel) | Scénarios §4 | **À réaliser** par le laboratoire sur le projet démo |
| V6 — Tests utilisateurs (navigateurs, mobiles, PWA, écran de supervision) | Scénarios §5 | **À réaliser** |
| V7 — Validation scientifique par comparaison | Recalcul indépendant (tableur) sur ≥ 3 paramètres × 90 jours de démo | **À réaliser** |

## 2. Cas de test du moteur (résultats attendus = résultats observés pour V1)
| Exigence | Cas | Attendu | Observé |
|---|---|---|---|
| Limites exactes | z = 2,000 ; z = ±3,000 | pas de 1₂s / 1₃s | conforme |
| Au-delà des limites | z = 2,01 ; ±3,01 ; z = 15 | 1₂s ; 1₃s ; rejet | conforme |
| Positifs et négatifs | 2₂s, 4₁s, 1₃s des deux côtés | déclenchées | conforme |
| Séries successives | 2₂s inter-séries, non consécutifs, côtés opposés | oui / non / non | conforme |
| R₄s | même série ±2,1 ; séries différentes ; ±2,0 exact ; écart > 4 ET sans franchir ±2 | oui / non / non / non | conforme |
| Niveaux multiples | 2₂s et 2of3₂s intra-série ; 4₁s et 10ₓ inter-niveaux inter-séries ; indépendance des niveaux | conformes | conforme |
| Règles x | 6ₓ, 8ₓ, 9ₓ, 10ₓ, 12ₓ : n points / n − 1 / interrompu par z = 0 | oui / non / non | conforme |
| 7T | 7 croissants, 7 décroissants, égalité, 6 points | oui / oui / non / non | conforme |
| Données manquantes | série incomplète ; série vide ; valeur « NA » | incomplète ; en attente ; donnée manquante | conforme |
| Répétitions | répétition remplace la mesure dans la séquence ; violation initiale conservée | conformes | conforme |
| Changements de lot | séquence non prolongée sur un autre lot | pas de 2₂s | conforme |
| Changements de cible | z calculés avec la cible en vigueur | 2₂s détectée | conforme |
| Saisie rétrospective | historique postérieur ignoré, compteur de points postérieurs | pas de violation ; laterPoints = 1 | conforme |
| Dates identiques | départage par ordre de saisie | conforme | conforme |
| Erreurs d'unités | µmol/L ≡ μmol/L ≡ umol/L ; mg/dL ≠ mmol/L | conformes | conforme |
| Valeurs non numériques, séparateurs | « 12,5 », « 1 250,4 », « 1.250,4 » (refusé), « abc » | conformes | conforme |
| Statistiques | ET (n − 1), médiane, CV si moyenne > 0, biais, ET = \|biais\| + 1,65 CV, Sigma, divisions par zéro | conformes | conforme |

## 3. Cas de test base de données (V2, V3) — extraits
Compte non approuvé sans accès ; lecture anonyme refusée ; technicien limité à son unité ; insertion directe de résultat refusée ; appel direct de `qc_commit` refusé ; auto-élévation de rôle refusée ; Z-score falsifié refusé **et transaction annulée intégralement** ; saisie hors unité refusée ; auditeur sans écriture ; répétition sans écrasement ; correction justifiée avec donnée d'origine conservée ; modification/suppression de résultat refusée ; journal d'audit non modifiable ; cible approuvée figée ; validation directe d'une série incomplète refusée ; clôture d'alerte sans commentaire refusée ; clôture de NC sans décision du biologiste refusée ; alertes planifiées idempotentes ; reprise V0.2 non destructive et idempotente. Détail : `docs/test-results/sql-tests.txt`, `docs/test-results/vitest.txt`.

## 4. Scénarios V5 à exécuter sur le projet Supabase de démonstration
| # | Scénario | Attendu | Observé | Visa |
|---|---|---|---|---|
| 5.1 | Inscription, validation par l'administrateur, connexion | accès après validation seulement | | |
| 5.2 | Saisie groupée 2 niveaux conformes | enregistrement confirmé, série conforme | | |
| 5.3 | Saisie d'une valeur à +3,5 ET | rejet 1₃s, alerte critique, NC ouverte | | |
| 5.4 | Répétition de 5.3 | 2 résultats conservés, violation initiale visible | | |
| 5.5 | Correction justifiée | valeur d'origine « corrigée », révision et audit | | |
| 5.6 | Technicien d'une autre unité | aucune donnée visible, saisie refusée | | |
| 5.7 | Deux navigateurs ouverts | actualisation temps réel des alertes et cartes | | |
| 5.8 | Coupure réseau pendant la saisie | message « hors ligne », aucun enregistrement implicite | | |
| 5.9 | Tâche planifiée `/api/cron/alerts` | alertes de péremption / contrôles manquants | | |
| 5.10 | Rapport mensuel imprimé en PDF A4 | mise en page, cartes, signatures | | |

## 5. Scénarios V6 (interface)
Chrome/Edge Windows, Safari macOS, Safari iOS (installation PWA), Chrome Android (installation PWA), tablette paysage/portrait, écran de supervision plein écran (16 cartes), mode sombre, navigation clavier dans la saisie groupée, lecteur d'écran sur les statuts (symbole + libellé).

## 6. Critères d'acceptation
100 % des cas V1–V3 conformes ; 100 % des scénarios V5–V6 conformes ou écarts documentés et acceptés par le chef de service ; recalcul indépendant V7 sans écart de règle et écart numérique < 10⁻⁶ sur Z ; revue de sécurité (clés, RLS, sauvegardes) signée par le responsable informatique.
