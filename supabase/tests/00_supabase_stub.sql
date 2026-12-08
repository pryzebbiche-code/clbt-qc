-- Simulation minimale du schéma auth Supabase (par base). NE PAS exécuter sur Supabase.
create schema auth authorization app_owner;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
alter table auth.users owner to app_owner;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
alter function auth.uid() owner to app_owner;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter schema public owner to app_owner;
grant usage on schema public to anon, authenticated, service_role;
-- privilèges par défaut équivalents à Supabase
alter default privileges for role app_owner in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role app_owner in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role app_owner in schema public grant execute on functions to anon, authenticated, service_role;
