-- CLBT-QC V1.0 — Migration 5 : reprise non destructive des données V0.2 (tables targets, results, profiles).
-- Les tables V0.2 sont conservées intactes. Idempotente grâce à la table de correspondance legacy_v02_map.
create table if not exists public.legacy_v02_map (kind text not null, legacy_id text not null, new_id uuid not null, primary key (kind, legacy_id));
alter table public.legacy_v02_map enable row level security;

do $$
declare t record; r record; v_unit uuid; v_instr uuid; v_param uuid; v_method uuid; v_mat uuid; v_lot uuid; v_level uuid; v_tv uuid; v_run uuid; v_res uuid; v_admin uuid;
begin
  -- Profils V0.2 : approved/role → status/role_code
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'approved') then
    execute $q$update public.profiles set
      status = coalesce(status, case when approved then 'active' else 'pending' end),
      role_code = coalesce(role_code, case role when 'admin' then 'super_admin' when 'auditor' then 'auditeur' else 'technicien' end)
      where status is null or role_code is null$q$;
  end if;
  update public.profiles set status = coalesce(status, 'pending'), role_code = coalesce(role_code, 'technicien') where status is null or role_code is null;
  update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;
  insert into public.notification_preferences(user_id) select id from public.profiles on conflict do nothing;

  if to_regclass('public.targets') is null then return; end if;
  -- Les migrations s'exécutent sans auth.uid() : l'acteur tracé est le premier super administrateur.
  select id into v_admin from public.profiles where role_code = 'super_admin' and status = 'active' order by created_at limit 1;
  if v_admin is not null then perform set_config('app.actor', v_admin::text, true); end if;
  perform set_config('app.justification', 'Reprise des données V0.2', true);

  for t in execute 'select * from public.targets order by created_at' loop
    continue when exists (select 1 from public.legacy_v02_map where kind = 'target' and legacy_id = t.id::text);
    select id into v_unit from public.laboratory_units where lower(name) = lower(t.unit) or lower(code) = lower(t.unit) limit 1;
    if v_unit is null then
      insert into public.laboratory_units(code, name) values (upper(left(regexp_replace(t.unit, '\W', '', 'g'), 8)) || '_' || left(md5(t.unit), 4), t.unit) returning id into v_unit;
    end if;
    insert into public.instruments(unit_id, name) values (v_unit, t.instrument) on conflict (unit_id, name) do update set name = excluded.name returning id into v_instr;
    insert into public.parameters(unit_id, name, measure_unit) values (v_unit, t.parameter, t.measure) on conflict (unit_id, name) do update set name = excluded.name returning id into v_param;
    insert into public.analytical_methods(name) values (t.method) on conflict (name) do update set name = excluded.name returning id into v_method;
    insert into public.control_materials(name, reference) values ('Contrôle V0.2', null) on conflict (name, reference) do update set name = excluded.name returning id into v_mat;
    insert into public.control_lots(material_id, lot_number, expiry_date, status) values (v_mat, t.lot, date '2099-12-31', 'active')
      on conflict (material_id, lot_number) do update set lot_number = excluded.lot_number returning id into v_lot;
    insert into public.control_levels(parameter_id, instrument_id, method_id, control_lot_id, level_code, level_name, level_order, measure_unit, notes)
    values (v_param, v_instr, v_method, v_lot, t.level, t.level, coalesce(nullif(regexp_replace(t.level, '\D', '', 'g'), '')::int, 1), t.measure,
            'Repris de V0.2 — réactif : ' || t.reagent || ' ; date de péremption du lot à compléter')
    on conflict (parameter_id, instrument_id, method_id, control_lot_id, level_code) do update set notes = excluded.notes returning id into v_level;
    insert into public.target_versions(control_level_id, version, mean, sd, source, source_detail, effective_from, status, justification, approved_at)
    values (v_level, coalesce((select max(version) from public.target_versions where control_level_id = v_level), 0) + 1, t.mean, t.sd, 'laboratory', 'Cible V0.2',
            coalesce(t.created_at, now()) - interval '100 years', 'approved', 'Reprise V0.2 — à revoir et réapprouver', now())
    returning id into v_tv;
    insert into public.rule_configurations(rule_code, control_level_id, enabled)
    select w.code, v_level, w.code = any(t.rules) from public.westgard_rules w
    on conflict (rule_code, method_id, instrument_id, parameter_id, control_level_id) do nothing;
    insert into public.legacy_v02_map values ('target', t.id::text, v_level);

    for r in execute 'select * from public.results where target_id = $1 order by date, created_at' using t.id loop
      continue when exists (select 1 from public.legacy_v02_map where kind = 'result' and legacy_id = r.id::text);
      insert into public.analytical_runs(instrument_id, run_code, run_at, created_by, status)
      values (v_instr, r.run, r.date, r.operator, 'pending') on conflict (instrument_id, run_code) do update set run_code = excluded.run_code returning id into v_run;
      insert into public.qc_results(run_id, control_level_id, target_version_id, value, z, measured_at, operator_id, comment, evaluation_status, engine_version)
      values (v_run, v_level, v_tv, r.measured, (r.measured - t.mean) / t.sd, r.date, r.operator, nullif(r.comment, ''), 'not_evaluated', 'v0.2-import')
      returning id into v_res;
      insert into public.legacy_v02_map values ('result', r.id::text, v_res);
    end loop;
  end loop;
  -- Les résultats repris ne sont pas réévalués automatiquement : une revue biologique est requise.
  perform public.refresh_run_status(id) from public.analytical_runs where status = 'pending';
end $$;

-- Les politiques V0.2 sur targets/results restent en place ; ces tables deviennent en lecture seule.
do $$ begin
  if to_regclass('public.targets') is not null then
    execute 'drop policy if exists add_targets on public.targets';
    execute 'drop policy if exists add_results on public.results';
  end if;
end $$;
