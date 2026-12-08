-- CLBT-QC V1.0 — Migration 6 : vues d'agrégation (RLS appliquée via security_invoker) et temps réel.

create or replace view public.v_result_facts with (security_invoker = true) as
select r.id, r.measured_at, (r.measured_at at time zone 'Africa/Algiers')::date as day, date_trunc('month', r.measured_at at time zone 'Africa/Algiers')::date as month,
       r.evaluation_status, r.control_level_id, l.parameter_id, l.instrument_id, i.unit_id, r.run_id, r.is_demo
  from public.qc_results r join public.control_levels l on l.id = r.control_level_id join public.instruments i on i.id = l.instrument_id
 where r.state = 'valid';

create or replace view public.v_daily_status with (security_invoker = true) as
select day, unit_id, parameter_id, instrument_id, count(*) as n,
       count(*) filter (where evaluation_status in ('ok','qualitative_ok')) as n_ok,
       count(*) filter (where evaluation_status = 'warning') as n_warning,
       count(*) filter (where evaluation_status in ('reject','qualitative_fail')) as n_reject
  from public.v_result_facts group by 1, 2, 3, 4;

create or replace view public.v_monthly_conformity with (security_invoker = true) as
select month, unit_id, count(*) as n,
       count(*) filter (where evaluation_status in ('ok','qualitative_ok')) as n_ok,
       count(*) filter (where evaluation_status = 'warning') as n_warning,
       count(*) filter (where evaluation_status in ('reject','qualitative_fail')) as n_reject
  from public.v_result_facts group by 1, 2;

create or replace view public.v_violation_summary with (security_invoker = true) as
select date_trunc('month', r.measured_at at time zone 'Africa/Algiers')::date as month, i.unit_id, l.parameter_id, l.instrument_id, v.rule_code, v.severity, count(*) as n
  from public.rule_violations v join public.qc_results r on r.id = v.result_id
  join public.control_levels l on l.id = r.control_level_id join public.instruments i on i.id = l.instrument_id
 group by 1, 2, 3, 4, 5, 6;

-- Statistiques par niveau sur une période (résultats valides, hors exclusions)
create or replace function public.level_stats(p_from timestamptz, p_to timestamptz)
returns table (control_level_id uuid, n bigint, mean numeric, sd numeric, cv numeric, min numeric, max numeric, median numeric,
               n_ok bigint, n_warning bigint, n_reject bigint, mean_z numeric)
language sql stable security invoker set search_path = public as $$
  select r.control_level_id, count(r.value), avg(r.value), stddev_samp(r.value),
         case when avg(r.value) > 0 and count(r.value) > 1 then 100 * stddev_samp(r.value) / avg(r.value) end,
         min(r.value), max(r.value), percentile_cont(0.5) within group (order by r.value)::numeric,
         count(*) filter (where r.evaluation_status in ('ok','qualitative_ok')), count(*) filter (where r.evaluation_status = 'warning'),
         count(*) filter (where r.evaluation_status in ('reject','qualitative_fail')), avg(r.z)
    from qc_results r
   where r.state = 'valid' and not r.excluded_from_stats and r.measured_at >= p_from and r.measured_at < p_to
   group by r.control_level_id;
$$;
grant execute on function public.level_stats(timestamptz, timestamptz) to authenticated;
grant select on public.v_result_facts, public.v_daily_status, public.v_monthly_conformity, public.v_violation_summary to authenticated;
revoke all on public.v_result_facts, public.v_daily_status, public.v_monthly_conformity, public.v_violation_summary from anon;
revoke all on public.legacy_v02_map from anon, authenticated;
revoke execute on all functions in schema public from anon;

-- Temps réel (Supabase Realtime) : actualisation automatique des résultats et des alertes
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin execute 'alter publication supabase_realtime add table public.qc_results'; exception when duplicate_object then null; end;
    begin execute 'alter publication supabase_realtime add table public.alerts'; exception when duplicate_object then null; end;
    begin execute 'alter publication supabase_realtime add table public.non_conformities'; exception when duplicate_object then null; end;
  end if;
end $$;
