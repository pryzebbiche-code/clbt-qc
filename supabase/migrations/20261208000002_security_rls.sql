-- CLBT-QC V1.0 — Migration 2 : fonctions de sécurité, RLS, triggers d'intégrité et d'audit.

-- ───────────── Fonctions d'autorisation (SECURITY DEFINER, search_path figé) ─────────────
create or replace function public.is_active_user(p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = p_uid and status = 'active');
$$;

create or replace function public.user_role(p_uid uuid default auth.uid())
returns text language sql stable security definer set search_path = public as $$
  select role_code from profiles where id = p_uid and status = 'active';
$$;

create or replace function public.is_super_admin(p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.user_role(p_uid) = 'super_admin', false);
$$;

create or replace function public.can_access_unit(p_unit uuid, p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p join roles r on r.code = p.role_code
    where p.id = p_uid and p.status = 'active'
      and (r.global_scope or p_unit is null or exists (select 1 from user_units uu where uu.user_id = p_uid and uu.unit_id = p_unit))
  );
$$;

-- Permission effective : super_admin > refus explicite > octroi explicite > rôle (dans le périmètre d'unité)
create or replace function public.has_perm_for(p_uid uuid, p_perm text, p_unit uuid default null, p_instrument uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text; v_global boolean;
begin
  select p.role_code, r.global_scope into v_role, v_global
    from profiles p join roles r on r.code = p.role_code
   where p.id = p_uid and p.status = 'active';
  if v_role is null then return false; end if;
  if v_role = 'super_admin' then return true; end if;
  if p_instrument is not null and p_unit is null then
    select unit_id into p_unit from instruments where id = p_instrument;
  end if;
  if exists (select 1 from user_permissions up where up.user_id = p_uid and up.permission_code = p_perm and up.effect = 'deny'
             and (up.unit_id is null or up.unit_id = p_unit) and (up.instrument_id is null or up.instrument_id = p_instrument)) then
    return false;
  end if;
  if exists (select 1 from user_permissions up where up.user_id = p_uid and up.permission_code = p_perm and up.effect = 'grant'
             and (up.unit_id is null or up.unit_id = p_unit) and (up.instrument_id is null or up.instrument_id = p_instrument)) then
    return true;
  end if;
  return exists (select 1 from role_permissions rp where rp.role_code = v_role and rp.permission_code = p_perm)
     and (v_global or p_unit is null or exists (select 1 from user_units uu where uu.user_id = p_uid and uu.unit_id = p_unit));
end $$;

create or replace function public.has_perm(p_perm text, p_unit uuid default null, p_instrument uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm_for(auth.uid(), p_perm, p_unit, p_instrument);
$$;

create or replace function public.unit_of_instrument(p uuid) returns uuid language sql stable security definer set search_path = public as $$ select unit_id from instruments where id = p $$;
create or replace function public.unit_of_parameter(p uuid) returns uuid language sql stable security definer set search_path = public as $$ select unit_id from parameters where id = p $$;
create or replace function public.unit_of_level(p uuid) returns uuid language sql stable security definer set search_path = public as $$ select i.unit_id from control_levels l join instruments i on i.id = l.instrument_id where l.id = p $$;
create or replace function public.unit_of_run(p uuid) returns uuid language sql stable security definer set search_path = public as $$ select i.unit_id from analytical_runs r join instruments i on i.id = r.instrument_id where r.id = p $$;
create or replace function public.unit_of_nc(p uuid) returns uuid language sql stable security definer set search_path = public as $$ select unit_id from non_conformities where id = p $$;

-- Acteur courant (auth.uid() ou acteur transmis par une RPC serveur via set_config)
create or replace function public.current_actor() returns uuid language sql stable as $$
  select coalesce(auth.uid(), nullif(current_setting('app.actor', true), '')::uuid);
$$;

-- ───────────── Triggers génériques ─────────────
create or replace function public.tg_set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create or replace function public.tg_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  v_id := coalesce(to_jsonb(coalesce(new, old)) ->> 'id', to_jsonb(coalesce(new, old)) ->> 'key', to_jsonb(coalesce(new, old)) ->> 'control_level_id', to_jsonb(coalesce(new, old)) ->> 'user_id');
  insert into audit_logs(actor_id, action, table_name, record_id, old_data, new_data, justification)
  values (public.current_actor(), lower(tg_op), tg_table_name, v_id,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
          nullif(current_setting('app.justification', true), ''));
  return coalesce(new, old);
end $$;

create or replace function public.tg_forbid_delete() returns trigger language plpgsql as $$
begin raise exception 'Suppression interdite sur % : utiliser une annulation tracée.', tg_table_name using errcode = '42501'; end $$;

create or replace function public.tg_forbid_change() returns trigger language plpgsql as $$
begin raise exception 'Le journal % est protégé en écriture.', tg_table_name using errcode = '42501'; end $$;

-- Résultats : seules l'état et l'exclusion statistique peuvent évoluer, jamais les valeurs.
create or replace function public.tg_qc_results_guard() returns trigger language plpgsql as $$
begin
  if (new.value is distinct from old.value) or (new.qualitative_value is distinct from old.qualitative_value)
     or (new.z is distinct from old.z) or (new.control_level_id is distinct from old.control_level_id)
     or (new.run_id is distinct from old.run_id) or (new.measured_at is distinct from old.measured_at)
     or (new.operator_id is distinct from old.operator_id) or (new.target_version_id is distinct from old.target_version_id)
     or (new.created_at is distinct from old.created_at) or (new.evaluation_status is distinct from old.evaluation_status) then
    raise exception 'Un résultat enregistré ne peut pas être modifié : créer une correction tracée.' using errcode = '42501';
  end if;
  if old.state <> 'valid' and new.state <> old.state then
    raise exception 'Un résultat corrigé ou annulé ne peut pas être réactivé.' using errcode = '42501';
  end if;
  return new;
end $$;

-- Cibles approuvées : moyenne, ET, source et niveau figés.
create or replace function public.tg_target_versions_guard() returns trigger language plpgsql as $$
begin
  if old.status <> 'draft' and (new.mean <> old.mean or new.sd <> old.sd or new.source <> old.source
     or new.control_level_id <> old.control_level_id or new.version <> old.version or new.effective_from <> old.effective_from) then
    raise exception 'Une version de cible approuvée est figée : créer une nouvelle version.' using errcode = '42501';
  end if;
  if old.status = 'retired' and new.status <> 'retired' then
    raise exception 'Une version retirée ne peut pas être réactivée.' using errcode = '42501';
  end if;
  return new;
end $$;

-- Clôture d'une non-conformité : permission nc.close et décision du biologiste requises.
create or replace function public.tg_nc_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'closed' and old.status <> 'closed' then
    if auth.uid() is not null and not public.has_perm('nc.close', old.unit_id) then
      raise exception 'Clôture réservée au personnel habilité.' using errcode = '42501';
    end if;
    if coalesce(trim(new.biologist_decision), '') = '' then
      raise exception 'La décision du biologiste est obligatoire avant clôture.' using errcode = '23514';
    end if;
    new.closed_at := now(); new.closed_by := public.current_actor();
  elsif old.status = 'closed' and new.status <> 'closed' and not public.has_perm('nc.close', old.unit_id) then
    raise exception 'Réouverture réservée au personnel habilité.' using errcode = '42501';
  end if;
  return new;
end $$;

-- Création automatique du profil (statut « pending ») à l'inscription.
create or replace function public.tg_handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, email, full_name, status, role_code)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'pending', 'technicien')
  on conflict (id) do update set email = excluded.email;
  insert into notification_preferences(user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- Un utilisateur ordinaire ne peut modifier que son nom sur son propre profil.
create or replace function public.tg_profiles_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.has_perm('users.manage') then return new; end if;
  if new.role_code is distinct from old.role_code or new.status is distinct from old.status
     or new.approved_by is distinct from old.approved_by or new.email is distinct from old.email then
    raise exception 'Modification du rôle ou du statut réservée aux administrateurs.' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  -- updated_at
  foreach t in array array['profiles','laboratory_units','instruments','parameters','control_levels','alerts','non_conformities','corrective_actions'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t);
  end loop;
  -- audit
  foreach t in array array['profiles','user_units','user_permissions','roles','role_permissions','laboratory_units','manufacturers','instruments','analytical_methods','parameters',
    'reagent_lots','control_materials','control_lots','control_levels','control_targets','target_versions','target_exclusions','rule_configurations',
    'analytical_runs','qc_results','qc_result_revisions','rule_violations','alerts','non_conformities','corrective_actions','validations',
    'maintenance_events','calibration_events','laboratory_settings'] loop
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function public.tg_audit()', t);
  end loop;
  -- suppression interdite
  foreach t in array array['qc_results','qc_result_revisions','rule_violations','analytical_runs','validations','target_versions','target_exclusions','non_conformities','corrective_actions','alerts'] loop
    execute format('drop trigger if exists forbid_delete on public.%I', t);
    execute format('create trigger forbid_delete before delete on public.%I for each row execute function public.tg_forbid_delete()', t);
  end loop;
end $$;

drop trigger if exists audit_immutable on public.audit_logs;
create trigger audit_immutable before update or delete on public.audit_logs for each row execute function public.tg_forbid_change();
drop trigger if exists revisions_immutable on public.qc_result_revisions;
create trigger revisions_immutable before update on public.qc_result_revisions for each row execute function public.tg_forbid_change();
drop trigger if exists violations_immutable on public.rule_violations;
create trigger violations_immutable before update on public.rule_violations for each row execute function public.tg_forbid_change();
drop trigger if exists qc_results_guard on public.qc_results;
create trigger qc_results_guard before update on public.qc_results for each row execute function public.tg_qc_results_guard();
drop trigger if exists target_versions_guard on public.target_versions;
create trigger target_versions_guard before update on public.target_versions for each row execute function public.tg_target_versions_guard();
drop trigger if exists nc_guard on public.non_conformities;
create trigger nc_guard before update on public.non_conformities for each row execute function public.tg_nc_guard();
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.tg_profiles_guard();
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.tg_handle_new_user();

-- ───────────── Row Level Security ─────────────
do $$
declare t text;
begin
  foreach t in array array['roles','permissions','role_permissions','profiles','laboratory_units','user_units','manufacturers','instruments','analytical_methods',
    'parameters','user_permissions','reagent_lots','control_materials','control_lots','control_levels','control_targets','target_versions','westgard_rules',
    'rule_configurations','analytical_runs','qc_results','qc_result_revisions','rule_violations','maintenance_events','calibration_events','alerts',
    'non_conformities','corrective_actions','validations','target_exclusions','audit_logs','connection_logs','saved_views','notification_preferences','laboratory_settings'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Les anciens policies V0.2 sur profiles sont remplacés.
drop policy if exists own_profile on public.profiles;

-- Référentiels lisibles par tout utilisateur actif
do $$
declare t text;
begin
  foreach t in array array['roles','permissions','role_permissions','laboratory_units','manufacturers','analytical_methods','westgard_rules','control_materials','control_lots','laboratory_settings'] loop
    execute format('drop policy if exists read_active on public.%I', t);
    execute format('create policy read_active on public.%I for select to authenticated using (public.is_active_user())', t);
  end loop;
end $$;

-- Écriture des référentiels globaux
drop policy if exists write_admin on public.roles; create policy write_admin on public.roles for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists write_admin on public.role_permissions; create policy write_admin on public.role_permissions for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists write_admin on public.laboratory_units; create policy write_admin on public.laboratory_units for all to authenticated using (public.has_perm('settings.manage')) with check (public.has_perm('settings.manage'));
drop policy if exists write_admin on public.laboratory_settings; create policy write_admin on public.laboratory_settings for all to authenticated using (public.has_perm('settings.manage')) with check (public.has_perm('settings.manage'));
do $$
declare t text;
begin
  foreach t in array array['manufacturers','analytical_methods','control_materials','control_lots'] loop
    execute format('drop policy if exists write_config on public.%I', t);
    execute format('create policy write_config on public.%I for all to authenticated using (public.has_perm(''config.manage'')) with check (public.has_perm(''config.manage''))', t);
  end loop;
end $$;

-- Profils
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.has_perm('users.manage') or public.is_active_user());
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists profiles_admin on public.profiles;
create policy profiles_admin on public.profiles for update to authenticated using (public.has_perm('users.manage')) with check (public.has_perm('users.manage'));
drop policy if exists uu_read on public.user_units; create policy uu_read on public.user_units for select to authenticated using (user_id = auth.uid() or public.has_perm('users.manage'));
drop policy if exists uu_write on public.user_units; create policy uu_write on public.user_units for all to authenticated using (public.has_perm('users.manage')) with check (public.has_perm('users.manage'));
drop policy if exists up_read on public.user_permissions; create policy up_read on public.user_permissions for select to authenticated using (user_id = auth.uid() or public.has_perm('users.manage'));
drop policy if exists up_write on public.user_permissions; create policy up_write on public.user_permissions for all to authenticated using (public.has_perm('users.manage')) with check (public.has_perm('users.manage'));

-- Instruments, paramètres, niveaux (lecture : unité accessible ; écriture : config.manage dans l'unité)
drop policy if exists instr_read on public.instruments; create policy instr_read on public.instruments for select to authenticated using (public.can_access_unit(unit_id));
drop policy if exists instr_write on public.instruments; create policy instr_write on public.instruments for all to authenticated using (public.has_perm('config.manage', unit_id)) with check (public.has_perm('config.manage', unit_id));
drop policy if exists param_read on public.parameters; create policy param_read on public.parameters for select to authenticated using (public.can_access_unit(unit_id));
drop policy if exists param_write on public.parameters; create policy param_write on public.parameters for all to authenticated using (public.has_perm('config.manage', unit_id)) with check (public.has_perm('config.manage', unit_id));
drop policy if exists lvl_read on public.control_levels; create policy lvl_read on public.control_levels for select to authenticated using (public.can_access_unit(public.unit_of_instrument(instrument_id)));
drop policy if exists lvl_write on public.control_levels; create policy lvl_write on public.control_levels for all to authenticated
  using (public.has_perm('config.manage', public.unit_of_instrument(instrument_id))) with check (public.has_perm('config.manage', public.unit_of_instrument(instrument_id)));
drop policy if exists ct_read on public.control_targets; create policy ct_read on public.control_targets for select to authenticated using (public.can_access_unit(public.unit_of_level(control_level_id)));
drop policy if exists ct_write on public.control_targets; create policy ct_write on public.control_targets for all to authenticated
  using (public.has_perm('config.manage', public.unit_of_level(control_level_id))) with check (public.has_perm('config.manage', public.unit_of_level(control_level_id)));
drop policy if exists rl_read on public.reagent_lots; create policy rl_read on public.reagent_lots for select to authenticated using (public.is_active_user());
drop policy if exists rl_write on public.reagent_lots; create policy rl_write on public.reagent_lots for all to authenticated
  using (public.has_perm('config.manage', coalesce(public.unit_of_instrument(instrument_id), public.unit_of_parameter(parameter_id))))
  with check (public.has_perm('config.manage', coalesce(public.unit_of_instrument(instrument_id), public.unit_of_parameter(parameter_id))));
drop policy if exists rc_read on public.rule_configurations; create policy rc_read on public.rule_configurations for select to authenticated using (public.is_active_user());
drop policy if exists rc_write on public.rule_configurations; create policy rc_write on public.rule_configurations for all to authenticated
  using (public.has_perm('config.manage', coalesce(public.unit_of_level(control_level_id), public.unit_of_instrument(instrument_id), public.unit_of_parameter(parameter_id))))
  with check (public.has_perm('config.manage', coalesce(public.unit_of_level(control_level_id), public.unit_of_instrument(instrument_id), public.unit_of_parameter(parameter_id))));

-- Cibles : création en brouillon par config.manage ; approbation via RPC (targets.approve)
drop policy if exists tv_read on public.target_versions; create policy tv_read on public.target_versions for select to authenticated using (public.can_access_unit(public.unit_of_level(control_level_id)));
drop policy if exists tv_insert on public.target_versions; create policy tv_insert on public.target_versions for insert to authenticated
  with check (status = 'draft' and approved_by is null and public.has_perm('config.manage', public.unit_of_level(control_level_id)));
drop policy if exists tv_update_draft on public.target_versions; create policy tv_update_draft on public.target_versions for update to authenticated
  using (status = 'draft' and public.has_perm('config.manage', public.unit_of_level(control_level_id)))
  with check (status = 'draft' and public.has_perm('config.manage', public.unit_of_level(control_level_id)));
drop policy if exists te_read on public.target_exclusions; create policy te_read on public.target_exclusions for select to authenticated using (public.is_active_user());
drop policy if exists te_write on public.target_exclusions; create policy te_write on public.target_exclusions for insert to authenticated
  with check (public.has_perm('config.manage', public.unit_of_level((select control_level_id from public.target_versions tv where tv.id = target_version_id))));

-- Données CQI : lecture selon l'unité ; écriture uniquement par RPC serveur (aucune politique d'insertion)
drop policy if exists run_read on public.analytical_runs; create policy run_read on public.analytical_runs for select to authenticated using (public.can_access_unit(public.unit_of_instrument(instrument_id)));
drop policy if exists res_read on public.qc_results; create policy res_read on public.qc_results for select to authenticated using (public.can_access_unit(public.unit_of_level(control_level_id)));
drop policy if exists rev_read on public.qc_result_revisions; create policy rev_read on public.qc_result_revisions for select to authenticated using (public.can_access_unit(public.unit_of_level((select control_level_id from public.qc_results r where r.id = result_id))));
drop policy if exists viol_read on public.rule_violations; create policy viol_read on public.rule_violations for select to authenticated using (public.can_access_unit(public.unit_of_run(run_id)));
drop policy if exists val_read on public.validations; create policy val_read on public.validations for select to authenticated using (public.can_access_unit(public.unit_of_run(run_id)));

-- Événements techniques
drop policy if exists mnt_read on public.maintenance_events; create policy mnt_read on public.maintenance_events for select to authenticated using (public.can_access_unit(public.unit_of_instrument(instrument_id)));
drop policy if exists mnt_write on public.maintenance_events; create policy mnt_write on public.maintenance_events for all to authenticated
  using (public.has_perm('events.manage', public.unit_of_instrument(instrument_id), instrument_id)) with check (public.has_perm('events.manage', public.unit_of_instrument(instrument_id), instrument_id));
drop policy if exists cal_read on public.calibration_events; create policy cal_read on public.calibration_events for select to authenticated using (public.can_access_unit(public.unit_of_instrument(instrument_id)));
drop policy if exists cal_write on public.calibration_events; create policy cal_write on public.calibration_events for all to authenticated
  using (public.has_perm('events.manage', public.unit_of_instrument(instrument_id), instrument_id)) with check (public.has_perm('events.manage', public.unit_of_instrument(instrument_id), instrument_id));

-- Alertes : lecture par unité ; mise à jour du statut via RPC update_alert_status
drop policy if exists alert_read on public.alerts; create policy alert_read on public.alerts for select to authenticated using (public.can_access_unit(unit_id));

-- Non-conformités et actions correctives
drop policy if exists nc_read on public.non_conformities; create policy nc_read on public.non_conformities for select to authenticated using (public.can_access_unit(unit_id));
drop policy if exists nc_insert on public.non_conformities; create policy nc_insert on public.non_conformities for insert to authenticated with check (public.has_perm('nc.manage', unit_id) and status <> 'closed');
drop policy if exists nc_update on public.non_conformities; create policy nc_update on public.non_conformities for update to authenticated using (public.has_perm('nc.manage', unit_id)) with check (public.has_perm('nc.manage', unit_id));
drop policy if exists ca_read on public.corrective_actions; create policy ca_read on public.corrective_actions for select to authenticated using (public.can_access_unit(public.unit_of_nc(nc_id)));
drop policy if exists ca_write on public.corrective_actions; create policy ca_write on public.corrective_actions for insert to authenticated with check (public.has_perm('nc.manage', public.unit_of_nc(nc_id)));
drop policy if exists ca_update on public.corrective_actions; create policy ca_update on public.corrective_actions for update to authenticated using (public.has_perm('nc.manage', public.unit_of_nc(nc_id))) with check (public.has_perm('nc.manage', public.unit_of_nc(nc_id)));

-- Journal d'audit : lecture seule (audit.read), aucune écriture directe
drop policy if exists audit_read on public.audit_logs; create policy audit_read on public.audit_logs for select to authenticated using (public.has_perm('audit.read'));
drop policy if exists conn_read on public.connection_logs; create policy conn_read on public.connection_logs for select to authenticated using (user_id = auth.uid() or public.has_perm('audit.read'));
drop policy if exists conn_insert on public.connection_logs; create policy conn_insert on public.connection_logs for insert to authenticated with check (user_id = auth.uid());

-- Préférences personnelles
drop policy if exists sv_own on public.saved_views; create policy sv_own on public.saved_views for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_active_user());
drop policy if exists np_own on public.notification_preferences; create policy np_own on public.notification_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Privilèges : aucun accès anonyme ; le journal d'audit n'est jamais modifiable par les rôles applicatifs.
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on public.audit_logs from authenticated;
revoke update, delete, truncate on public.qc_result_revisions, public.rule_violations from authenticated;
revoke execute on all functions in schema public from anon;
