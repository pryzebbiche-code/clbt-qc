-- CLBT-QC V1.0 — Migration 7 : durcissement (suite au contrôle de sécurité Supabase).
-- Sous PostgreSQL, EXECUTE est accordé à PUBLIC par défaut : le retrait pour « anon » seul ne suffit pas.
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke execute on functions from public, anon;

-- Fonctions utilisées par les politiques RLS ou appelées par l'application (utilisateurs connectés)
grant execute on function
  public.is_active_user(uuid), public.user_role(uuid), public.is_super_admin(uuid), public.can_access_unit(uuid, uuid),
  public.has_perm(text, uuid, uuid), public.unit_of_instrument(uuid), public.unit_of_parameter(uuid), public.unit_of_level(uuid),
  public.unit_of_run(uuid), public.unit_of_nc(uuid), public.current_actor(), public.current_target(uuid, timestamptz),
  public.qc_cancel_result(uuid, text), public.qc_set_exclusion(uuid, boolean, text), public.approve_target_version(uuid, text),
  public.decide_run(uuid, text, text, uuid), public.update_alert_status(uuid, text, text, uuid), public.generate_scheduled_alerts(date),
  public.log_connection(text, text), public.level_stats(timestamptz, timestamptz)
to authenticated;

-- Route serveur (clé service_role) et tâche planifiée
grant execute on function public.qc_commit(uuid, jsonb), public.refresh_run_status(uuid), public.generate_scheduled_alerts(date), public.has_perm_for(uuid, text, uuid, uuid) to service_role;

-- Les fonctions de trigger ne sont jamais appelées directement
revoke execute on function public.tg_set_updated_at(), public.tg_audit(), public.tg_forbid_delete(), public.tg_forbid_change(),
  public.tg_qc_results_guard(), public.tg_target_versions_guard(), public.tg_nc_guard(), public.tg_handle_new_user(), public.tg_profiles_guard()
  from authenticated;

-- search_path figé pour toutes les fonctions
alter function public.current_actor() set search_path = public;
alter function public.tg_set_updated_at() set search_path = public;
alter function public.tg_forbid_delete() set search_path = public;
alter function public.tg_forbid_change() set search_path = public;
alter function public.tg_qc_results_guard() set search_path = public;
alter function public.tg_target_versions_guard() set search_path = public;

-- Table de correspondance V0.2 : accès réservé au propriétaire (aucune politique = aucun accès via l'API)
comment on table public.legacy_v02_map is 'Correspondance des identifiants V0.2 → V1.0 ; accès réservé aux migrations (aucune politique RLS volontairement).';
