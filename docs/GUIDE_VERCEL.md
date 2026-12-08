# Guide de déploiement Vercel

1. Vercel › Add New › Project › importer le dépôt GitHub `clbt-qc` (préréglage Next.js détecté).
2. Variables d'environnement (Production et Preview) :
   | Variable | Valeur |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clé publique |
   | `SUPABASE_SERVICE_ROLE_KEY` | clé service_role (**secret**) |
   | `CRON_SECRET` | chaîne aléatoire ≥ 32 caractères |
   | `NEXT_PUBLIC_APP_ENV` | `production` (ou `demo` pour le projet de démonstration) |
   | `NEXT_PUBLIC_SITE_URL` | URL publique de l'application |
3. Déployer. Le fichier `vercel.json` programme `/api/cron/alerts` chaque jour à 05:15 UTC (06:15 à Alger) : péremptions, contrôles manquants de la veille, décalages, CV, maintenances, NC ouvertes. Vercel transmet automatiquement `Authorization: Bearer <CRON_SECRET>`.
4. Domaine : Settings › Domains (HTTPS automatique). Mettre à jour la Site URL et les Redirect URLs dans Supabase.
5. Vérifications après déploiement : page de connexion, manifeste (`/manifest.webmanifest`), installation PWA sur Android et iOS, saisie d'un contrôle de test **dans le projet démo**, réception de l'alerte correspondante.
6. Ne jamais déployer en production une version dont `npm test` ou `npm run build` échoue.
