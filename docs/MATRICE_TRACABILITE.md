# Matrice de traçabilité exigences → fonctionnalités → tests

| § cahier des charges | Exigence | Implémentation | Test / preuve | État |
|---|---|---|---|---|
| 3 | Next.js App Router, TS, Tailwind, shadcn/ui, Lucide, Recharts, Supabase Auth, RLS | `package.json`, `components/ui` (style shadcn intégré) | `next build` réussi | Fait |
| 3 | Pas de localStorage comme base | Données exclusivement Supabase ; localStorage = préférences d'affichage | revue de code | Fait |
| 4 | PWA installable, manifest, SW, icônes, bouton d'installation, instructions iOS/Android | `app/manifest.ts`, `public/sw.js`, `components/pwa/*` | installation réelle à tester (V6) | Fait, à valider |
| 4 | Notifications push | handler SW prêt ; abonnement/VAPID non implémentés | — | **Reste à faire** |
| 4 | Synchronisation / actualisation automatique | Supabase Realtime + rafraîchissement périodique | test V5.7 | Fait, à valider |
| 4 | État de connexion et de sauvegarde | indicateur en ligne, confirmation d'enregistrement | V5.8 | Fait |
| 5 | 16 espaces | 16 pages `app/(app)/*` | build | Fait |
| 6 | Configuration dynamique illimitée | Administration, Lots | SQL ; V5 | Fait |
| 6 | Quantitatif / qualitatif / semi-quantitatif | `kind` sur paramètres, niveaux | int. « qualitatif non conforme » | Fait (semi-quantitatif traité comme qualitatif) |
| 7 | Niveaux multiples personnalisables, données propres | `control_levels`, `target_versions`, `control_targets` | SQL | Fait |
| 8 | 3 sources de cibles, établissement sur période, exclusions justifiées, versionnement, approbation, chevauchement | `target_versions`, `target_exclusions`, `approve_target_version`, statut de lot « évaluation » | SQL « cible figée », « current_target » | Fait |
| 9 | Saisie individuelle, groupée, clavier, copier-coller, CSV, XLSX, prévisualisation, doublons, unités, décimales, manquants, opérateur, confirmation | `app/(app)/saisie` ; `lib/qc/parse.ts` ; route serveur | tests parse ; int. doublon/unité | Fait |
| 9 | Série incomplète ≠ conforme ; répétition sans écrasement | `refresh_run_status`, `is_repeat` | SQL, int. | Fait |
| 10 | Cartes LJ ±1/2/3 ET, événements, échelle adaptative, zoom, survol, sélection, PNG, PDF, impression, plein écran, code couleur + symboles | `components/charts/lj-chart.tsx` | V6 | Fait, à valider |
| 11 | Monitoring Center 3 modes, grilles 1–16 + personnalisée, filtres, tri, glisser-déposer, agrandir, vues favorites, plein écran, actualisation | `app/(app)/supervision` | V6 | Fait, à valider |
| 12 | Moteur serveur, 13 règles, configurables, intra/inter, R₄s intra-série | `lib/qc/engine.ts`, `server-evaluate.ts`, `qc_commit` | 66 tests moteur, int. | Fait |
| 13 | Statistiques, biais, ET, Sigma avec garde-fous | `lib/qc/stats.ts`, `performance.ts`, `level_stats` | tests stats | Fait |
| 14 | Module qualitatif | niveaux qualitatifs, résultat attendu | int. | Fait |
| 14 | Critères instrumentaux toxicologiques configurables | — | — | **Reste à faire** |
| 15 | Alertes persistantes, statuts, causes/actions, planifiées | `alerts`, `update_alert_status`, `generate_scheduled_alerts`, cron | SQL | Fait (e-mail/push : reste à faire) |
| 16 | NC, champs, validation de série, décision habilitée, pas de blocage SIL prétendu | `non_conformities`, `decide_run` | SQL | Fait |
| 17 | Dashboard, indicateurs cliquables, graphiques, carte thermique, Sigma | `app/(app)/page.tsx`, vues SQL | SQL vues | Fait |
| 18 | 5 profils, validation préalable, désactivation, réinitialisation, permissions unité/automate/fonction, historique connexions | `has_perm_for`, `user_permissions`, `/api/admin/users`, `connection_logs` | SQL | Fait (MFA : config Supabase, enrôlement UI à faire) |
| 19 | Audit sécurisé, aucune suppression silencieuse, correction conservant l'original | `tg_audit`, `tg_forbid_*`, `qc_result_revisions` | SQL | Fait |
| 20 | Rapports périodiques et par périmètre, PDF/Excel/CSV/PNG, A4 | `app/(app)/rapports` | V5.10 | Fait (PDF via impression navigateur) |
| 21 | Schéma normalisé, migrations non destructives | `supabase/migrations/*` | reprise V0.2 + idempotence | Fait |
| 23 | Démo 90 jours distincte, toutes règles, jamais de bascule silencieuse | `scripts/generate-demo-seed.ts`, page `configuration-requise` | chargement local : 13/13 règles | Fait |
| 26 | Jeux de tests par règle, protocole, matrice | ce document, `PROTOCOLE_VALIDATION.md` | — | Fait |
| 27 | Pas de données patients, secrets hors GitHub, en-têtes de sécurité, validation serveur, limitation | `next.config.ts`, zod, limitation de débit | revue | Fait (limitation par instance) |
