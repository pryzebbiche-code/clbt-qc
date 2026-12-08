-- CLBT-QC V1.0 — Migration 3 : fonctions métier transactionnelles.

-- Cible approuvée en vigueur à une date donnée
create or replace function public.current_target(p_level uuid, p_at timestamptz default now())
returns public.target_versions language sql stable security definer set search_path = public as $$
  select * from target_versions
   where control_level_id = p_level and status = 'approved'
     and effective_from <= p_at and (effective_to is null or effective_to > p_at)
   order by effective_from desc, version desc limit 1;
$$;

-- Recalcul du statut analytique d'une série (une série incomplète n'est jamais conforme)
create or replace function public.refresh_run_status(p_run uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_instr uuid; v_status text; v_finals int; v_reject boolean; v_warn boolean; v_missing boolean;
begin
  select instrument_id into v_instr from analytical_runs where id = p_run;
  with finals as (
    select distinct on (r.control_level_id) r.control_level_id, r.evaluation_status
      from qc_results r where r.run_id = p_run and r.state = 'valid'
     order by r.control_level_id, r.seq desc
  ), params as (
    select distinct l.parameter_id from finals f join control_levels l on l.id = f.control_level_id
  ), expected as (
    select l.id from control_levels l join control_lots cl on cl.id = l.control_lot_id
     where l.instrument_id = v_instr and l.parameter_id in (select parameter_id from params)
       and l.active and cl.status = 'active' and l.frequency in ('per_run','daily')
  )
  select (select count(*) from finals),
         exists (select 1 from finals where evaluation_status in ('reject','qualitative_fail')),
         exists (select 1 from finals where evaluation_status = 'warning'),
         exists (select 1 from expected e where not exists (select 1 from finals f where f.control_level_id = e.id))
    into v_finals, v_reject, v_warn, v_missing;
  v_status := case when v_finals = 0 then 'pending' when v_reject then 'rejected' when v_missing then 'incomplete'
                   when v_warn then 'warning' else 'conforming' end;
  update analytical_runs set status = v_status where id = p_run and status is distinct from v_status;
  return v_status;
end $$;

/*
  Enregistrement transactionnel d'une saisie (individuelle ou groupée) déjà évaluée par le moteur serveur.
  Appelée uniquement par la route serveur /api/qc/results avec la clé service_role, après vérification
  de la session. Toute erreur annule l'ensemble (résultats, violations, alertes, statut, non-conformités).
*/
create or replace function public.qc_commit(p_actor uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_run jsonb := p_payload -> 'run';
  v_instr uuid := (v_run ->> 'instrument_id')::uuid;
  v_unit uuid; v_run_id uuid; v_status text;
  r jsonb; v jsonb; lvl record; tv record; v_old record; v_tv uuid;
  v_res_id uuid; v_z numeric; v_alert uuid; v_rules text; v_nc uuid; v_engine text := coalesce(p_payload ->> 'engine_version', 'unknown');
  v_out jsonb := '[]'::jsonb; v_rejected_params uuid[] := '{}';
begin
  if p_actor is null or not public.is_active_user(p_actor) then raise exception 'Utilisateur inactif ou non approuvé.' using errcode = '42501'; end if;
  select unit_id into v_unit from instruments where id = v_instr and active;
  if v_unit is null then raise exception 'Automate inconnu ou inactif.' using errcode = '23503'; end if;
  if not public.has_perm_for(p_actor, 'results.enter', v_unit, v_instr) then raise exception 'Saisie non autorisée sur cet automate.' using errcode = '42501'; end if;
  if jsonb_typeof(p_payload -> 'results') <> 'array' or jsonb_array_length(p_payload -> 'results') = 0 then raise exception 'Aucun résultat transmis.' using errcode = '22023'; end if;
  perform set_config('app.actor', p_actor::text, true);

  insert into analytical_runs(instrument_id, run_code, run_at, created_by, comment, is_demo)
  values (v_instr, trim(v_run ->> 'run_code'), (v_run ->> 'run_at')::timestamptz, p_actor, nullif(v_run ->> 'comment', ''), coalesce((v_run ->> 'is_demo')::boolean, false))
  on conflict (instrument_id, run_code) do update set run_code = excluded.run_code
  returning id into v_run_id;

  for r in select * from jsonb_array_elements(p_payload -> 'results') loop
    select l.* into lvl from control_levels l where l.id = (r ->> 'control_level_id')::uuid;
    if lvl.id is null or lvl.instrument_id <> v_instr then raise exception 'Niveau de contrôle incompatible avec l''automate de la série.' using errcode = '23514'; end if;
    if not lvl.active then raise exception 'Niveau de contrôle inactif : %', lvl.level_code using errcode = '23514'; end if;
    v_z := null; v_tv := null;
    if lvl.kind = 'quantitative' then
      if r ->> 'value' is null then raise exception 'Valeur numérique manquante (%).', lvl.level_code using errcode = '23502'; end if;
      select * into tv from target_versions where id = (r ->> 'target_version_id')::uuid and control_level_id = lvl.id and status = 'approved';
      if tv.id is null then raise exception 'Aucune cible approuvée pour le niveau %.', lvl.level_code using errcode = '23514'; end if;
      v_tv := tv.id;
      v_z := ((r ->> 'value')::numeric - tv.mean) / tv.sd;
      if abs(v_z - (r ->> 'z')::numeric) > 1e-6 then raise exception 'Incohérence du Z-score transmis (niveau %).', lvl.level_code using errcode = '22000'; end if;
    elsif r ->> 'qualitative_value' is null then
      raise exception 'Résultat qualitatif manquant (%).', lvl.level_code using errcode = '23502';
    end if;

    if r ->> 'corrects_id' is not null then
      select * into v_old from qc_results where id = (r ->> 'corrects_id')::uuid;
      if v_old.id is null or v_old.state <> 'valid' or v_old.control_level_id <> lvl.id then raise exception 'Résultat à corriger introuvable ou déjà corrigé.' using errcode = '23514'; end if;
      if not public.has_perm_for(p_actor, 'results.correct', v_unit, v_instr) then raise exception 'Correction non autorisée.' using errcode = '42501'; end if;
      if length(trim(coalesce(r ->> 'correction_reason', ''))) < 3 then raise exception 'Justification de correction obligatoire.' using errcode = '23514'; end if;
      perform set_config('app.justification', r ->> 'correction_reason', true);
      update qc_results set state = 'corrected' where id = v_old.id;
    end if;

    insert into qc_results(id, run_id, control_level_id, target_version_id, value, qualitative_value, z, measured_at, reagent_lot_id, operator_id,
                           comment, is_repeat, repeat_of, corrects_id, evaluation_status, engine_version, later_points, is_demo)
    values (coalesce((r ->> 'id')::uuid, gen_random_uuid()), v_run_id, lvl.id, v_tv, (r ->> 'value')::numeric, r ->> 'qualitative_value', v_z,
            coalesce((r ->> 'measured_at')::timestamptz, (v_run ->> 'run_at')::timestamptz), nullif(r ->> 'reagent_lot_id', '')::uuid, p_actor,
            nullif(r ->> 'comment', ''), coalesce((r ->> 'is_repeat')::boolean, false), nullif(r ->> 'repeat_of', '')::uuid, nullif(r ->> 'corrects_id', '')::uuid,
            coalesce(r ->> 'evaluation_status', 'ok'), v_engine, coalesce((r ->> 'later_points')::int, 0), coalesce((v_run ->> 'is_demo')::boolean, false))
    returning id into v_res_id;

    if r ->> 'corrects_id' is not null then
      insert into qc_result_revisions(result_id, action, old_data, new_data, reason, revised_by)
      values ((r ->> 'corrects_id')::uuid, 'correction', jsonb_build_object('value', v_old.value, 'qualitative_value', v_old.qualitative_value),
              jsonb_build_object('value', r -> 'value', 'qualitative_value', r -> 'qualitative_value', 'new_result_id', v_res_id), r ->> 'correction_reason', p_actor);
      perform set_config('app.justification', '', true);
    end if;

    v_rules := null;
    for v in select * from jsonb_array_elements(coalesce(r -> 'violations', '[]'::jsonb)) loop
      insert into rule_violations(result_id, run_id, rule_code, severity, scope, involved_result_ids, suspected_error, engine_version)
      values (v_res_id, v_run_id, v ->> 'rule', v ->> 'severity', v ->> 'scope',
              array(select jsonb_array_elements_text(v -> 'involved')::uuid), v ->> 'suspected_error', v_engine);
      v_rules := concat_ws(', ', v_rules, v ->> 'rule');
    end loop;

    v_alert := null;
    if r -> 'alert' is not null and jsonb_typeof(r -> 'alert') = 'object' then
      insert into alerts(kind, severity, title, message, unit_id, instrument_id, parameter_id, control_level_id, run_id, result_id, rule_code,
                         value, z, suspected_error, possible_causes, recommended_actions, is_demo)
      values (coalesce(r -> 'alert' ->> 'kind', 'westgard'), r -> 'alert' ->> 'severity', r -> 'alert' ->> 'title', r -> 'alert' ->> 'message',
              v_unit, v_instr, lvl.parameter_id, lvl.id, v_run_id, v_res_id, nullif(r -> 'alert' ->> 'rule_code', ''),
              (r ->> 'value')::numeric, v_z, r -> 'alert' ->> 'suspected_error',
              array(select jsonb_array_elements_text(coalesce(r -> 'alert' -> 'possible_causes', '[]'::jsonb))),
              array(select jsonb_array_elements_text(coalesce(r -> 'alert' -> 'recommended_actions', '[]'::jsonb))),
              coalesce((v_run ->> 'is_demo')::boolean, false))
      returning id into v_alert;
    end if;
    if coalesce((r ->> 'later_points')::int, 0) > 0 then
      insert into alerts(kind, severity, title, message, unit_id, instrument_id, parameter_id, control_level_id, run_id, result_id, is_demo)
      values ('retrospective_entry', 'info', 'Saisie rétrospective', format('%s résultat(s) postérieur(s) ont été évalués sans ce point ; revue biologique recommandée.', r ->> 'later_points'),
              v_unit, v_instr, lvl.parameter_id, lvl.id, v_run_id, v_res_id, coalesce((v_run ->> 'is_demo')::boolean, false));
    end if;

    if r ->> 'evaluation_status' in ('reject','qualitative_fail') then
      select id into v_nc from non_conformities where run_id = v_run_id and parameter_id = lvl.parameter_id and status <> 'closed' limit 1;
      if v_nc is null then
        insert into non_conformities(alert_id, run_id, unit_id, instrument_id, parameter_id, description, opened_by, is_demo)
        values (v_alert, v_run_id, v_unit, v_instr, lvl.parameter_id,
                format('Rejet du contrôle %s (%s) — règle(s) : %s.', lvl.level_code, (select name from parameters where id = lvl.parameter_id), coalesce(v_rules, 'critère qualitatif')),
                p_actor, coalesce((v_run ->> 'is_demo')::boolean, false))
        returning id into v_nc;
      end if;
      v_rejected_params := array_append(v_rejected_params, lvl.parameter_id);
    end if;

    v_out := v_out || jsonb_build_object('id', v_res_id, 'control_level_id', lvl.id, 'z', v_z, 'evaluation_status', r ->> 'evaluation_status', 'alert_id', v_alert, 'nc_id', v_nc);
    v_nc := null;
  end loop;

  v_status := public.refresh_run_status(v_run_id);
  return jsonb_build_object('run_id', v_run_id, 'run_status', v_status, 'results', v_out);
end $$;

-- Annulation tracée d'un résultat (jamais de suppression)
create or replace function public.qc_cancel_result(p_result uuid, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select r.*, i.unit_id, i.id as instr into v from qc_results r join analytical_runs ar on ar.id = r.run_id join instruments i on i.id = ar.instrument_id where r.id = p_result;
  if v.id is null then raise exception 'Résultat introuvable.'; end if;
  if not public.has_perm('results.correct', v.unit_id, v.instr) then raise exception 'Annulation non autorisée.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Justification obligatoire.' using errcode = '23514'; end if;
  if v.state <> 'valid' then raise exception 'Résultat déjà corrigé ou annulé.'; end if;
  perform set_config('app.justification', p_reason, true);
  update qc_results set state = 'cancelled' where id = p_result;
  insert into qc_result_revisions(result_id, action, old_data, new_data, reason, revised_by)
  values (p_result, 'cancellation', jsonb_build_object('state', 'valid'), jsonb_build_object('state', 'cancelled'), p_reason, auth.uid());
  return public.refresh_run_status(v.run_id);
end $$;

-- Exclusion/inclusion statistique documentée
create or replace function public.qc_set_exclusion(p_result uuid, p_excluded boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select r.*, public.unit_of_level(r.control_level_id) as unit_id into v from qc_results r where r.id = p_result;
  if v.id is null then raise exception 'Résultat introuvable.'; end if;
  if not public.has_perm('targets.approve', v.unit_id) then raise exception 'Exclusion réservée au biologiste habilité.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Justification obligatoire.' using errcode = '23514'; end if;
  perform set_config('app.justification', p_reason, true);
  update qc_results set excluded_from_stats = p_excluded, exclusion_reason = case when p_excluded then p_reason else null end where id = p_result;
  insert into qc_result_revisions(result_id, action, old_data, new_data, reason, revised_by)
  values (p_result, case when p_excluded then 'exclusion' else 'inclusion' end,
          jsonb_build_object('excluded_from_stats', v.excluded_from_stats), jsonb_build_object('excluded_from_stats', p_excluded), p_reason, auth.uid());
end $$;

-- Approbation d'une version de cible
create or replace function public.approve_target_version(p_version uuid, p_justification text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from target_versions where id = p_version;
  if v.id is null or v.status <> 'draft' then raise exception 'Version introuvable ou déjà approuvée.'; end if;
  if not public.has_perm('targets.approve', public.unit_of_level(v.control_level_id)) then raise exception 'Approbation réservée au biologiste habilité.' using errcode = '42501'; end if;
  perform set_config('app.justification', coalesce(p_justification, v.justification, ''), true);
  update target_versions set effective_to = v.effective_from
   where control_level_id = v.control_level_id and status = 'approved' and id <> v.id
     and effective_from < v.effective_from and (effective_to is null or effective_to > v.effective_from);
  update target_versions set status = 'retired'
   where control_level_id = v.control_level_id and status = 'approved' and id <> v.id and effective_from >= v.effective_from;
  update target_versions set status = 'approved', approved_by = auth.uid(), approved_at = now(),
         justification = coalesce(p_justification, justification) where id = p_version;
end $$;

-- Décision analytique sur une série (personnel habilité)
create or replace function public.decide_run(p_run uuid, p_decision text, p_comment text, p_parameter uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select r.*, i.unit_id into v from analytical_runs r join instruments i on i.id = r.instrument_id where r.id = p_run;
  if v.id is null then raise exception 'Série introuvable.'; end if;
  if not public.has_perm('runs.validate', v.unit_id, v.instrument_id) then raise exception 'Décision réservée au personnel habilité.' using errcode = '42501'; end if;
  if p_decision = 'validated' and v.status in ('rejected','incomplete','pending') then
    raise exception 'Une série % ne peut pas être validée directement : documenter l''action corrective ou compléter la série.', v.status using errcode = '23514';
  end if;
  if p_decision in ('validated_after_corrective_action','rejected_confirmed','investigation') and length(trim(coalesce(p_comment, ''))) < 3 then
    raise exception 'Commentaire obligatoire pour cette décision.' using errcode = '23514';
  end if;
  perform set_config('app.justification', coalesce(p_comment, ''), true);
  insert into validations(run_id, parameter_id, decision, comment, validated_by) values (p_run, p_parameter, p_decision, p_comment, auth.uid());
  update analytical_runs set decision = p_decision, decision_by = auth.uid(), decision_at = now() where id = p_run;
end $$;

-- Gestion du cycle de vie d'une alerte
create or replace function public.update_alert_status(p_alert uuid, p_status text, p_comment text default null, p_assign uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v record; v_rank jsonb := '{"new":0,"acknowledged":1,"in_progress":2,"resolved":3,"closed":4}';
begin
  select * into v from alerts where id = p_alert;
  if v.id is null then raise exception 'Alerte introuvable.'; end if;
  if not public.has_perm('alerts.manage', v.unit_id, v.instrument_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if not (v_rank ? p_status) then raise exception 'Statut inconnu.'; end if;
  if (v_rank ->> p_status)::int < (v_rank ->> v.status)::int then raise exception 'Retour à un statut antérieur interdit.'; end if;
  if p_status in ('resolved','closed') and length(trim(coalesce(p_comment, v.resolution_comment, ''))) < 3 then
    raise exception 'Commentaire de résolution obligatoire.' using errcode = '23514';
  end if;
  perform set_config('app.justification', coalesce(p_comment, ''), true);
  update alerts set status = p_status,
         assigned_to = coalesce(p_assign, assigned_to, case when p_status in ('acknowledged','in_progress') then auth.uid() end),
         resolution_comment = coalesce(p_comment, resolution_comment),
         resolved_at = case when p_status in ('resolved','closed') then coalesce(resolved_at, now()) else resolved_at end,
         closed_at = case when p_status = 'closed' then now() else closed_at end,
         closed_by = case when p_status = 'closed' then auth.uid() else closed_by end
   where id = p_alert;
end $$;

/*
  Alertes planifiées (à appeler quotidiennement : route /api/cron/alerts ou pg_cron).
  Seuils dans laboratory_settings : alerts.lot_expiry_days (30), alerts.shift_window (10),
  alerts.shift_mean_z (1.0), alerts.cv_window (20), alerts.nc_open_days (30).
*/
create or replace function public.generate_scheduled_alerts(p_day date default current_date)
returns int language plpgsql security definer set search_path = public as $$
declare
  n int := 0; k int;
  v_exp int := coalesce((select (value #>> '{}')::int from laboratory_settings where key = 'alerts.lot_expiry_days'), 30);
  v_win int := coalesce((select (value #>> '{}')::int from laboratory_settings where key = 'alerts.shift_window'), 10);
  v_shift numeric := coalesce((select (value #>> '{}')::numeric from laboratory_settings where key = 'alerts.shift_mean_z'), 1.0);
  v_cvwin int := coalesce((select (value #>> '{}')::int from laboratory_settings where key = 'alerts.cv_window'), 20);
  v_ncdays int := coalesce((select (value #>> '{}')::int from laboratory_settings where key = 'alerts.nc_open_days'), 30);
begin
  if auth.uid() is not null and not public.is_super_admin() then raise exception 'Réservé à l''administrateur ou au planificateur.' using errcode = '42501'; end if;

  -- Lots de contrôle proches de la péremption / périmés (y compris stabilité après ouverture)
  insert into alerts(kind, severity, title, message, unit_id, instrument_id, parameter_id, control_level_id, dedupe_key)
  select case when x.limit_date < p_day then 'lot_expired' else 'lot_expiring' end,
         case when x.limit_date < p_day then 'critical' else 'warning' end,
         case when x.limit_date < p_day then 'Lot de contrôle périmé' else 'Lot de contrôle proche de la péremption' end,
         format('Lot %s (%s %s) — limite d''utilisation : %s.', x.lot_number, x.pname, x.level_code, to_char(x.limit_date, 'DD/MM/YYYY')),
         x.unit_id, x.instrument_id, x.parameter_id, x.lvl_id,
         format('%s:%s:%s', case when x.limit_date < p_day then 'lot_expired' else 'lot_expiring' end, x.lvl_id, x.limit_date)
    from (select l.id lvl_id, l.level_code, l.instrument_id, l.parameter_id, p.name pname, p.unit_id, cl.lot_number,
                 least(cl.expiry_date, case when cl.opened_on is not null and cl.open_stability_days is not null then cl.opened_on + cl.open_stability_days end) limit_date
            from control_levels l join control_lots cl on cl.id = l.control_lot_id join parameters p on p.id = l.parameter_id
           where l.active and cl.status in ('active','evaluation')) x
   where x.limit_date <= p_day + v_exp
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Contrôles non réalisés la veille (fréquence quotidienne)
  insert into alerts(kind, severity, title, message, unit_id, instrument_id, parameter_id, control_level_id, dedupe_key)
  select 'missing_control', 'warning', 'Contrôle non réalisé',
         format('%s %s sur %s : aucun contrôle enregistré le %s.', p.name, l.level_code, i.name, to_char(p_day - 1, 'DD/MM/YYYY')),
         p.unit_id, l.instrument_id, l.parameter_id, l.id, format('missing:%s:%s', l.id, p_day - 1)
    from control_levels l join control_lots cl on cl.id = l.control_lot_id join parameters p on p.id = l.parameter_id join instruments i on i.id = l.instrument_id
   where l.active and cl.status = 'active' and l.frequency = 'daily' and l.expected_per_day > 0
     and not exists (select 1 from qc_results r where r.control_level_id = l.id and r.state = 'valid'
                      and r.measured_at >= (p_day - 1)::timestamptz and r.measured_at < p_day::timestamptz)
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Décalage de moyenne : moyenne des Z des N derniers résultats ≥ seuil
  insert into alerts(kind, severity, title, message, unit_id, instrument_id, parameter_id, control_level_id, z, suspected_error, dedupe_key)
  select 'shift', 'warning', 'Décalage de moyenne suspecté',
         format('Moyenne des %s derniers Z-scores : %s.', v_win, round(s.mz, 2)), p.unit_id, l.instrument_id, l.parameter_id, l.id, s.mz, 'systematic',
         format('shift:%s:%s', l.id, p_day)
    from control_levels l join parameters p on p.id = l.parameter_id
    join lateral (select avg(z) mz, count(*) c from (select z from qc_results r where r.control_level_id = l.id and r.state = 'valid' and r.z is not null
                  and not r.excluded_from_stats order by r.measured_at desc, r.seq desc limit v_win) q) s on true
   where l.active and s.c >= v_win and abs(s.mz) >= v_shift
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Imprécision : CV observé > CV objectif
  insert into alerts(kind, severity, title, message, unit_id, instrument_id, parameter_id, control_level_id, dedupe_key)
  select 'cv_exceeded', 'warning', 'CV supérieur à l''objectif',
         format('CV observé %s %% (n = %s) > objectif %s %%.', round(s.cv, 2), s.c, ct.cv_target), p.unit_id, l.instrument_id, l.parameter_id, l.id,
         format('cv:%s:%s', l.id, p_day)
    from control_levels l join parameters p on p.id = l.parameter_id join control_targets ct on ct.control_level_id = l.id
    join lateral (select case when avg(value) > 0 and count(*) > 1 then 100 * stddev_samp(value) / avg(value) end cv, count(*) c
                    from (select value from qc_results r where r.control_level_id = l.id and r.state = 'valid' and r.value is not null
                          and not r.excluded_from_stats order by r.measured_at desc, r.seq desc limit v_cvwin) q) s on true
   where l.active and ct.cv_target is not null and s.c >= least(v_cvwin, 10) and s.cv > ct.cv_target
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Maintenances programmées échues ou dues sous 24 h
  insert into alerts(kind, severity, title, message, unit_id, instrument_id, dedupe_key)
  select 'maintenance_due', case when m.scheduled_for < now() then 'warning' else 'info' end, 'Maintenance programmée',
         format('%s — %s, prévue le %s.', i.name, m.title, to_char(m.scheduled_for, 'DD/MM/YYYY HH24:MI')), i.unit_id, i.id, format('maint:%s', m.id)
    from maintenance_events m join instruments i on i.id = m.instrument_id
   where m.status = 'scheduled' and m.scheduled_for < now() + interval '1 day'
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Non-conformités non clôturées au-delà du délai
  insert into alerts(kind, severity, title, message, unit_id, instrument_id, parameter_id, dedupe_key)
  select 'nc_open', 'warning', 'Non-conformité non clôturée', format('%s ouverte depuis le %s.', nc.number, to_char(nc.opened_at, 'DD/MM/YYYY')),
         nc.unit_id, nc.instrument_id, nc.parameter_id, format('ncopen:%s:%s', nc.id, date_trunc('week', p_day::timestamptz)::date)
    from non_conformities nc where nc.status <> 'closed' and nc.opened_at < now() - make_interval(days => v_ncdays)
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;

-- Journal de connexion
create or replace function public.log_connection(p_event text, p_user_agent text default null)
returns void language sql security definer set search_path = public as $$
  insert into connection_logs(user_id, event, user_agent) select auth.uid(), p_event, left(p_user_agent, 300) where auth.uid() is not null;
$$;

-- Privilèges d'exécution
revoke execute on function public.qc_commit(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.refresh_run_status(uuid) from public, anon, authenticated;
revoke execute on function public.has_perm_for(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.qc_cancel_result(uuid, text), public.qc_set_exclusion(uuid, boolean, text), public.approve_target_version(uuid, text),
  public.decide_run(uuid, text, text, uuid), public.update_alert_status(uuid, text, text, uuid), public.generate_scheduled_alerts(date),
  public.log_connection(text, text), public.has_perm(text, uuid, uuid), public.current_target(uuid, timestamptz), public.is_active_user(uuid) to authenticated;
-- Sur Supabase, les nouvelles fonctions sont exécutables par défaut par « anon » : retrait systématique.
revoke execute on all functions in schema public from anon;
