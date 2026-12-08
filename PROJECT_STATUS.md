# PROJECT_STATUS — CLBT-QC

Dernière mise à jour : 2026-12-08 · Version : **1.0.0 (en validation)**

## Pour reprendre dans une nouvelle conversation
Fournir l'archive du dépôt et ce fichier. Points d'entrée : `lib/qc/engine.ts` (moteur), `lib/qc/server-evaluate.ts` + `app/api/qc/results/route.ts` (saisie serveur), `supabase/migrations/` (schéma, RLS, fonctions), `components/providers.tsx` (référentiels côté client), `app/(app)/*` (16 espaces). Conventions : français dans l'interface, aucune suppression de données réglementaires, toute écriture CQI via `qc_commit`, tests obligatoires avant livraison (`npm test`, `npm run test:sql`, `npm run test:integration`, `npm run build`).

## Opérationnel (codé, compilé, testé hors navigateur)
- Moteur Westgard 13 règles, statistiques, biais/ET/Sigma — tests unitaires.
- Base : schéma, RLS, audit, immutabilité, corrections, annulations, exclusions, cibles versionnées, décisions de série, alertes planifiées, reprise V0.2 — tests SQL.
- Saisie serveur transactionnelle (doublons, unités, qualitatif, rétrospectif, permissions) — tests d'intégration.
- 16 espaces de l'interface — compilation réussie, **non ouverts dans un navigateur**.
- Données de démonstration (13 règles couvertes) — chargées sur PostgreSQL local.

## Environnement de démonstration
- Projet Supabase **clbt-qc-demo** (réf. `goxilwhszqkhrbfmorqw`, région eu-west-3, plan gratuit) créé le 08/12/2026 : migrations 1–7 appliquées, données fictives chargées (2 450 résultats, 13 règles, 29 NC), contrôle de sécurité Supabase traité.

## À valider par le laboratoire (priorité 1)
1. Déployer l'application sur Vercel avec `NEXT_PUBLIC_APP_ENV=demo` et les clés du projet démo ; créer le premier compte puis le promouvoir super administrateur.
2. Exécuter les scénarios V5/V6 du protocole (navigateurs, iOS/Android, impression A4, temps réel).
3. Validation scientifique V7 (recalcul indépendant) et revue des paramètres par défaut des règles par le biologiste.

## Reste à développer (V1.1 et suivantes)
| Priorité | Élément | Note |
|---|---|---|
| Haute | Notifications **push** (VAPID, `web-push`, table d'abonnements, envoi sur alerte critique) | handler déjà présent dans `public/sw.js` ; préférences enregistrées |
| Haute | Notifications **e-mail** (Resend/SMTP via Edge Function ou route serveur) | préférences enregistrées |
| Haute | Critères instrumentaux de toxicologie configurables (temps de rétention, rapport d'ions, étalon interne, exactitude, critères de calibration et d'acceptation de série) | modèle à concevoir avec l'unité de toxicologie |
| Moyenne | Enrôlement MFA (TOTP) dans l'interface | MFA activable côté Supabase |
| Moyenne | Export PDF serveur (actuellement : impression navigateur « Enregistrer en PDF ») | |
| Moyenne | Limitation de débit distribuée (actuellement par instance serverless) | ex. Upstash ou table PostgreSQL |
| Moyenne | Verrou consultatif PostgreSQL pour saisies concurrentes du même niveau | risque faible, documenté |
| Moyenne | Tests de bout en bout Playwright sur le projet démo ; intégration continue GitHub Actions | |
| Basse | Semi-quantitatif : échelle ordinale dédiée (actuellement traité comme qualitatif) | |
| Basse | Logo personnalisable par téléversement (actuellement URL) | |

## Blocages / points d'attention
- Hébergement des données de santé : vérification réglementaire algérienne à mener avant production.
- CLSI C24 non consulté (document payant) : conformité détaillée à vérifier par le laboratoire.
- TEa : aucune valeur par défaut fournie ; sources à documenter par le laboratoire.
