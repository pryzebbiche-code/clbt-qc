# CLBT Quality Control (CLBT-QC) — V1.0

**Maîtriser la qualité, garantir la fiabilité.**
Plateforme de gestion des contrôles qualité internes du Laboratoire Central de Biologie et de Toxicologie (CLBT), EHS Ali Aït Idir, Alger — Biochimie, Hématologie, Sérologie-Immunologie, Toxicologie.

> Logiciel en cours de validation : ne pas utiliser en routine avant l'exécution complète du protocole `docs/PROTOCOLE_VALIDATION.md` et l'autorisation institutionnelle.

## Architecture
| Couche | Choix |
|---|---|
| Interface | Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS 4, composants au style shadcn/ui, Lucide, Recharts 3 |
| PWA | manifeste, service worker sans cache de données, icônes (dont maskable), installation Android/iOS/ordinateur |
| Serveur | Route `POST /api/qc/results` : validation zod, moteur Westgard (TypeScript) puis `qc_commit` (PostgreSQL, transactionnel) |
| Données | Supabase PostgreSQL : 36 tables normalisées (dont la table de correspondance V0.2), RLS sur toutes, fonctions `SECURITY DEFINER`, triggers d'audit et d'immutabilité, vues `security_invoker` |
| Temps réel | Supabase Realtime (résultats, alertes, NC) + rafraîchissement périodique |
| Tâches | Vercel Cron quotidien `/api/cron/alerts` |

```
app/(app)/            16 espaces (tableau de bord, saisie, cartes, supervision, alertes, NC, actions,
                      statistiques, performances, rapports, historique, lots, événements, administration,
                      utilisateurs, paramètres)
app/api/              qc/results (saisie), cron/alerts, admin/users
lib/qc/               engine.ts, rules.ts, stats.ts, parse.ts, server-evaluate.ts, series.ts, performance.ts
components/           ui (kit), shell (navigation), charts (Levey-Jennings), pwa
supabase/migrations/  6 migrations non destructives
supabase/seed/        demo_seed.sql (données FICTIVES, projet de démonstration uniquement)
supabase/tests/       tests SQL exécutables sur PostgreSQL local
tests/                tests unitaires et d'intégration (vitest)
docs/                 audit, moteur, guides, manuels, protocole, rapport de tests, matrice
```

## Démarrage
```bash
npm ci
cp .env.example .env.local      # renseigner URL et clés Supabase
npm run dev                     # http://localhost:3000
```
Sans variables Supabase, l'application affiche « Configuration requise » : **elle ne bascule jamais en mode démonstration**.

## Commandes
| Commande | Rôle |
|---|---|
| `npm test` | tests unitaires (moteur, statistiques, analyse des saisies) |
| `npm run test:sql` | migrations + tests SQL sur PostgreSQL local (super-utilisateur `postgres` requis) |
| `npm run test:integration` | intégration moteur ↔ RLS ↔ `qc_commit` (après `test:sql`) |
| `npm run typecheck` / `npm run lint` / `npm run build` | contrôles de compilation |
| `npm run demo:seed` | régénère les 90 jours de données fictives |
| `npm run icons` | régénère les icônes PWA |

## Documentation
`docs/AUDIT_V0.2.md` · `docs/MOTEUR_WESTGARD.md` · `docs/GUIDE_SUPABASE.md` · `docs/GUIDE_VERCEL.md` · `docs/GUIDE_GITHUB.md` · `docs/MANUEL_ADMINISTRATEUR.md` · `docs/MANUEL_UTILISATEUR.md` · `docs/PROTOCOLE_VALIDATION.md` · `docs/RAPPORT_TESTS.md` · `docs/MATRICE_TRACABILITE.md` · `PROJECT_STATUS.md` · `CHANGELOG.md`

## Sécurité
Aucune donnée nominative de patient. Clé `service_role` uniquement côté serveur (Vercel). RLS sur toutes les tables, vérification des droits dans PostgreSQL, en-têtes HTTP de sécurité, aucun résultat supprimable, journal d'audit protégé. Vérifier les obligations réglementaires algériennes d'hébergement avant la mise en production.
