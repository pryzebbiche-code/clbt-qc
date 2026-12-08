-- Rôles (niveau cluster) de la simulation de l'environnement Supabase pour tester les migrations sur PostgreSQL local.
-- NE PAS exécuter sur Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role app_owner login nosuperuser createrole password 'owner';
grant anon, authenticated, service_role to app_owner;
