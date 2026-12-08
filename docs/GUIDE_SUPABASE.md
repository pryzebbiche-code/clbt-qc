# Guide de configuration Supabase

## 1. Projets
Créer **deux projets distincts** : `clbt-qc-prod` (données réelles) et `clbt-qc-demo` (données fictives). Ne jamais charger la démonstration dans le projet de production : le script de démonstration le refuse si `laboratory_settings.environment = "production"`.
Avant la mise en production, vérifier avec la direction de l'EHS et les autorités compétentes les obligations applicables à l'hébergement de données de santé en Algérie (région d'hébergement, convention, éventuel hébergement national). L'application ne collecte aucune donnée nominative de patient.

## 2. Migrations (ordre strict)
Dans **SQL Editor** (ou `supabase db push` avec la CLI), exécuter dans l'ordre les fichiers de `supabase/migrations/` :
1. `20261208000001_core_schema.sql` — schéma normalisé
2. `20261208000002_security_rls.sql` — fonctions d'autorisation, triggers, RLS
3. `20261208000003_qc_functions.sql` — fonctions transactionnelles
4. `20261208000004_reference_data.sql` — rôles, permissions, 13 règles, 4 unités, paramètres indicatifs
5. `20261208000005_migrate_v02_data.sql` — reprise non destructive des données V0.2 (sans effet sur une base neuve)
6. `20261208000006_views_realtime.sql` — vues statistiques et temps réel
7. `20261208000007_security_hardening.sql` — retrait du droit d'exécution PUBLIC/anon sur toutes les fonctions (contrôle de sécurité Supabase)

Les migrations sont **idempotentes** et **non destructives** : sur une base V0.2, les tables `targets` et `results` sont conservées, les données recopiées. **Faire une sauvegarde avant toute migration** (Database › Backups).
Après la migration 1, la production : `insert into laboratory_settings(key, value) values ('environment', '"production"') on conflict (key) do update set value = excluded.value;`

## 3. Authentification
- Authentication › Providers › Email : activé, « Confirm email » activé.
- Authentication › URL Configuration : Site URL = URL Vercel ; Redirect URLs : `https://<domaine>/auth/callback`.
- Politique de mot de passe : 10 caractères minimum (Authentication › Policies), protection contre les mots de passe compromis si disponible.
- MFA : Authentication › Multi-Factor › TOTP activé (l'enrôlement dans l'interface CLBT-QC est prévu en V1.1).
- Limitation des tentatives : réglages « Rate Limits » d'Auth (valeurs par défaut conservées ou durcies).

## 4. Premier super administrateur
1. Créer le compte via l'écran « Demander un compte » de l'application (ou Authentication › Users › Add user).
2. Dans SQL Editor : `update profiles set status = 'active', role_code = 'super_admin' where email = 'adresse@exemple.dz';`
3. Les comptes suivants sont validés depuis **Gestion des utilisateurs**.

## 5. Clés
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` : publiques, protégées par RLS.
- `SUPABASE_SERVICE_ROLE_KEY` : **secret serveur** (Vercel uniquement), jamais dans GitHub ni dans le navigateur.

## 6. Temps réel
La migration 6 ajoute `qc_results`, `alerts`, `non_conformities` à la publication `supabase_realtime`. Vérifier dans Database › Replication.

## 7. Sauvegardes et restauration
- Plan Pro ou supérieur : sauvegardes quotidiennes automatiques ; Point-in-Time Recovery recommandé.
- Export complémentaire mensuel : `pg_dump` (Settings › Database › Connection string) conservé hors Supabase.
- Restauration : Database › Backups › Restore, ou `psql < dump.sql` sur un projet vierge puis réexécution des migrations (idempotentes).
- Politique de conservation : paramètre `audit.retention_years` (informatif) ; aucune purge automatique n'est implémentée.

## 8. Démonstration
Dans le projet **démo** uniquement : migrations 1 à 7, puis `supabase/seed/demo_seed.sql` (chargeur compact de 41 Ko, régénérable par `npm run demo:seed` ; refuse de s'exécuter sur une base marquée production ou déjà chargée). Déployer une seconde application Vercel avec `NEXT_PUBLIC_APP_ENV=demo` (bandeau permanent « DONNÉES FICTIVES »).

## 9. Tests locaux des migrations
`npm run test:sql` (PostgreSQL ≥ 15 local requis) : applique les migrations sur une base neuve et sur une base V0.2, vérifie l'idempotence et exécute 57 contrôles fonctionnels (RLS, atomicité, audit, corrections…).

## 10. Résultat du contrôle de sécurité Supabase (projet démo, 08/12/2026)
Après la migration 7 : aucune fonction exécutable sans connexion ; restent 18 avertissements « Signed-In Users Can Execute SECURITY DEFINER Function », **voulus** (fonctions métier appelées par l'application, qui vérifient elles-mêmes les permissions : `has_perm`, `decide_run`, `update_alert_status`…) et une information sur `legacy_v02_map` (RLS sans politique = aucun accès API, voulu).
