# Rapport des tests — CLBT-QC V1.0

Date d'exécution : 08/12/2026 · Environnement : Linux, Node 22.23, PostgreSQL 16.15 local (simulation minimale du schéma `auth` de Supabase), Next.js 15.5.29.

| Suite | Commande | Résultat |
|---|---|---|
| Moteur et statistiques | `npm test` | **93/93 réussis** |
| SQL fonctionnels | `npm run test:sql` | **57/57 contrôles réussis** ; reprise V0.2 : 1 cible et 5 résultats repris, tables V0.2 conservées, profil `admin` → `super_admin/active` ; ré-exécution : aucun doublon |
| Intégration TypeScript ↔ PostgreSQL | `npm run test:integration` | **10/10 réussis** |
| Types | `npm run typecheck` | 0 erreur |
| Lint | `npm run lint` | 0 erreur |
| Build de production | `npm run build` | réussi (26 routes) |
| Données de démonstration | chargement de `demo_seed.sql` sur base locale | 2 360 résultats quantitatifs + 90 qualitatifs, 189 violations couvrant les **13 règles**, 84 alertes Westgard + alertes planifiées, 29 NC |

Sorties brutes : `docs/test-results/vitest.txt`, `docs/test-results/sql-tests.txt`.

## Non testé (limites honnêtes)
- Aucun test n'a été exécuté contre un projet **Supabase réel** (Auth/GoTrue, PostgREST, Realtime) : l'intégration a été vérifiée avec PostgreSQL local et une émulation du client limitée aux requêtes de la route de saisie.
- **Aucune page n'a été ouverte dans un navigateur** pendant ce développement : rendu, ergonomie mobile, impression A4, installation PWA et plein écran restent à vérifier (protocole §4–5).
- Tests de charge et tests d'intrusion non réalisés.
