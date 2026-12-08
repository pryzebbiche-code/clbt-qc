-- CLBT-QC V1.0 — Migration 1 : schéma normalisé (non destructive).
-- Compatible avec une base V0.2 existante : les tables V0.2 (profiles, targets, results)
-- sont conservées ; profiles est enrichie par ALTER TABLE ... ADD COLUMN IF NOT EXISTS.
create extension if not exists pgcrypto;

-- ───────────── Rôles, permissions, profils ─────────────
create table if not exists public.roles (
  code text primary key,
  label text not null,
  description text,
  global_scope boolean not null default false,
  sort_order int not null default 0
);

create table if not exists public.permissions (
  code text primary key,
  label text not null,
  category text not null default 'général'
);

create table if not exists public.role_permissions (
  role_code text not null references public.roles(code) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  primary key (role_code, permission_code)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade
);
alter table public.profiles
  add column if not exists full_name text,
  add column if not exists email text,
  add column if not exists job_title text,
  add column if not exists role_code text,
  add column if not exists status text,
  add column if not exists approved_by uuid,
  add column if not exists approved_at timestamptz,
  add column if not exists disabled_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
-- La contrainte V0.2 (role in admin/operator/auditor) est retirée ; les colonnes V0.2 sont conservées.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles alter column status set default 'pending';
alter table public.profiles alter column role_code set default 'technicien';

-- ───────────── Organisation du laboratoire ─────────────
create table if not exists public.laboratory_units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  color text,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_units (
  user_id uuid not null references public.profiles(id) on delete cascade,
  unit_id uuid not null references public.laboratory_units(id) on delete cascade,
  primary key (user_id, unit_id)
);

create table if not exists public.manufacturers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  country text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.instruments (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.laboratory_units(id),
  name text not null,
  model text,
  manufacturer_id uuid references public.manufacturers(id),
  serial_number text,
  location text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (unit_id, name)
);
create index if not exists instruments_unit_idx on public.instruments(unit_id);

create table if not exists public.analytical_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  principle text,
  kind text not null default 'quantitative' check (kind in ('quantitative','qualitative','semi_quantitative')),
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.parameters (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.laboratory_units(id),
  code text,
  name text not null,
  measure_unit text,
  decimals int not null default 2 check (decimals between 0 and 6),
  kind text not null default 'quantitative' check (kind in ('quantitative','qualitative','semi_quantitative')),
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (unit_id, name)
);
create index if not exists parameters_unit_idx on public.parameters(unit_id);

create table if not exists public.user_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  unit_id uuid references public.laboratory_units(id) on delete cascade,
  instrument_id uuid references public.instruments(id) on delete cascade,
  effect text not null default 'grant' check (effect in ('grant','deny')),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists user_permissions_user_idx on public.user_permissions(user_id);

-- ───────────── Réactifs et matériaux de contrôle ─────────────
create table if not exists public.reagent_lots (
  id uuid primary key default gen_random_uuid(),
  instrument_id uuid references public.instruments(id),
  parameter_id uuid references public.parameters(id),
  manufacturer_id uuid references public.manufacturers(id),
  reagent_name text not null,
  reference text,
  lot_number text not null,
  expiry_date date,
  received_on date,
  opened_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique nulls not distinct (reagent_name, lot_number, parameter_id, instrument_id)
);

create table if not exists public.control_materials (
  id uuid primary key default gen_random_uuid(),
  manufacturer_id uuid references public.manufacturers(id),
  name text not null,
  reference text,
  kind text not null default 'quantitative' check (kind in ('quantitative','qualitative','semi_quantitative')),
  matrix text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique nulls not distinct (name, reference)
);

create table if not exists public.control_lots (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.control_materials(id),
  lot_number text not null,
  manufactured_on date,
  expiry_date date not null,
  opened_on date,
  open_stability_days int check (open_stability_days is null or open_stability_days > 0),
  status text not null default 'active' check (status in ('active','evaluation','quarantine','retired')),
  created_at timestamptz not null default now(),
  unique (material_id, lot_number)
);

create table if not exists public.control_levels (
  id uuid primary key default gen_random_uuid(),
  parameter_id uuid not null references public.parameters(id),
  instrument_id uuid not null references public.instruments(id),
  method_id uuid references public.analytical_methods(id),
  control_lot_id uuid not null references public.control_lots(id),
  level_code text not null,
  level_name text,
  level_order int not null default 1,
  measure_unit text,
  kind text not null default 'quantitative' check (kind in ('quantitative','qualitative','semi_quantitative')),
  expected_result text check (expected_result is null or expected_result in ('positive','negative','near_cutoff')),
  frequency text not null default 'daily' check (frequency in ('per_run','daily','weekly','on_demand')),
  expected_per_day int not null default 1 check (expected_per_day >= 0),
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (parameter_id, instrument_id, method_id, control_lot_id, level_code)
);
create index if not exists control_levels_ctx_idx on public.control_levels(parameter_id, instrument_id);

-- Objectifs analytiques (TEa, référence pour le biais) par niveau
create table if not exists public.control_targets (
  control_level_id uuid primary key references public.control_levels(id) on delete cascade,
  tea_percent numeric check (tea_percent is null or tea_percent > 0),
  tea_source text,
  reference_value numeric,
  reference_source text,
  cv_target numeric check (cv_target is null or cv_target > 0),
  lower_limit numeric,
  upper_limit numeric,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

-- Valeurs cibles versionnées
create table if not exists public.target_versions (
  id uuid primary key default gen_random_uuid(),
  control_level_id uuid not null references public.control_levels(id),
  version int not null,
  mean numeric not null,
  sd numeric not null check (sd > 0),
  cv numeric generated always as (case when mean > 0 then 100 * sd / mean else null end) stored,
  source text not null check (source in ('manufacturer','laboratory','peer_group')),
  source_detail text,
  observation_from timestamptz,
  observation_to timestamptz,
  n_used int,
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  status text not null default 'draft' check (status in ('draft','approved','retired')),
  justification text,
  created_by uuid,
  created_at timestamptz not null default now(),
  approved_by uuid,
  approved_at timestamptz,
  unique (control_level_id, version),
  check (effective_to is null or effective_to > effective_from)
);
create index if not exists target_versions_level_idx on public.target_versions(control_level_id, status, effective_from);

-- ───────────── Règles statistiques ─────────────
create table if not exists public.westgard_rules (
  code text primary key,
  label text not null,
  description text not null,
  suspected_error text not null check (suspected_error in ('random','systematic','trend')),
  is_westgard boolean not null default true,
  default_enabled boolean not null,
  default_severity text not null check (default_severity in ('warning','reject')),
  default_within_level boolean not null,
  default_within_run boolean not null,
  default_across_levels_runs boolean not null,
  sort_order int not null default 0
);

create table if not exists public.rule_configurations (
  id uuid primary key default gen_random_uuid(),
  rule_code text not null references public.westgard_rules(code),
  method_id uuid references public.analytical_methods(id) on delete cascade,
  instrument_id uuid references public.instruments(id) on delete cascade,
  parameter_id uuid references public.parameters(id) on delete cascade,
  control_level_id uuid references public.control_levels(id) on delete cascade,
  enabled boolean,
  severity text check (severity is null or severity in ('warning','reject')),
  within_level boolean,
  within_run boolean,
  across_levels_runs boolean,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique nulls not distinct (rule_code, method_id, instrument_id, parameter_id, control_level_id)
);

-- ───────────── Séries et résultats ─────────────
create table if not exists public.analytical_runs (
  id uuid primary key default gen_random_uuid(),
  instrument_id uuid not null references public.instruments(id),
  run_code text not null,
  run_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','incomplete','conforming','warning','rejected')),
  decision text check (decision is null or decision in ('investigation','validated','validated_after_corrective_action','rejected_confirmed')),
  decision_by uuid,
  decision_at timestamptz,
  comment text,
  created_by uuid,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  unique (instrument_id, run_code)
);
create index if not exists analytical_runs_instr_time_idx on public.analytical_runs(instrument_id, run_at desc);

create table if not exists public.qc_results (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  run_id uuid not null references public.analytical_runs(id),
  control_level_id uuid not null references public.control_levels(id),
  target_version_id uuid references public.target_versions(id),
  value numeric,
  qualitative_value text check (qualitative_value is null or qualitative_value in ('positive','negative','near_cutoff','invalid','not_done')),
  z numeric,
  measured_at timestamptz not null,
  reagent_lot_id uuid references public.reagent_lots(id),
  operator_id uuid not null,
  comment text,
  is_repeat boolean not null default false,
  repeat_of uuid references public.qc_results(id),
  corrects_id uuid references public.qc_results(id),
  state text not null default 'valid' check (state in ('valid','corrected','cancelled')),
  excluded_from_stats boolean not null default false,
  exclusion_reason text,
  evaluation_status text not null default 'ok' check (evaluation_status in ('ok','warning','reject','qualitative_ok','qualitative_fail','not_evaluated')),
  engine_version text,
  later_points int not null default 0,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  check (value is not null or qualitative_value is not null),
  check (not excluded_from_stats or exclusion_reason is not null)
);
create index if not exists qc_results_level_time_idx on public.qc_results(control_level_id, measured_at);
create index if not exists qc_results_run_idx on public.qc_results(run_id);

create table if not exists public.qc_result_revisions (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.qc_results(id),
  action text not null check (action in ('correction','cancellation','exclusion','inclusion')),
  old_data jsonb,
  new_data jsonb,
  reason text not null check (length(trim(reason)) >= 3),
  revised_by uuid not null,
  revised_at timestamptz not null default now()
);

create table if not exists public.rule_violations (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.qc_results(id),
  run_id uuid not null references public.analytical_runs(id),
  rule_code text not null references public.westgard_rules(code),
  severity text not null check (severity in ('warning','reject')),
  scope text not null check (scope in ('single','within_level','within_run','across_levels_runs')),
  involved_result_ids uuid[] not null default '{}',
  suspected_error text,
  engine_version text,
  detected_at timestamptz not null default now()
);
create index if not exists rule_violations_result_idx on public.rule_violations(result_id);
create index if not exists rule_violations_run_idx on public.rule_violations(run_id);

-- ───────────── Événements techniques ─────────────
create table if not exists public.maintenance_events (
  id uuid primary key default gen_random_uuid(),
  instrument_id uuid not null references public.instruments(id),
  kind text not null default 'preventive' check (kind in ('preventive','curative','scheduled','other')),
  title text not null,
  description text,
  scheduled_for timestamptz,
  performed_at timestamptz,
  status text not null default 'done' check (status in ('scheduled','done','cancelled')),
  performed_by uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create index if not exists maintenance_instr_idx on public.maintenance_events(instrument_id, coalesce(performed_at, scheduled_for));

create table if not exists public.calibration_events (
  id uuid primary key default gen_random_uuid(),
  instrument_id uuid not null references public.instruments(id),
  parameter_id uuid references public.parameters(id),
  reagent_lot_id uuid references public.reagent_lots(id),
  performed_at timestamptz not null,
  outcome text not null default 'accepted' check (outcome in ('accepted','rejected')),
  comment text,
  performed_by uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create index if not exists calibration_instr_idx on public.calibration_events(instrument_id, performed_at);

-- ───────────── Management de la qualité ─────────────
create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('westgard','drift','shift','imprecision','cv_exceeded','missing_control','incomplete_run','lot_expiring','lot_expired','maintenance_due','nc_open','retrospective_entry','qualitative_fail')),
  severity text not null check (severity in ('info','warning','critical')),
  status text not null default 'new' check (status in ('new','acknowledged','in_progress','resolved','closed')),
  title text not null,
  message text,
  unit_id uuid references public.laboratory_units(id),
  instrument_id uuid references public.instruments(id),
  parameter_id uuid references public.parameters(id),
  control_level_id uuid references public.control_levels(id),
  run_id uuid references public.analytical_runs(id),
  result_id uuid references public.qc_results(id),
  rule_code text references public.westgard_rules(code),
  value numeric,
  z numeric,
  suspected_error text,
  possible_causes text[] not null default '{}',
  recommended_actions text[] not null default '{}',
  assigned_to uuid,
  dedupe_key text unique,
  resolution_comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  closed_at timestamptz,
  closed_by uuid,
  is_demo boolean not null default false
);
create index if not exists alerts_status_idx on public.alerts(status, severity, created_at desc);
create index if not exists alerts_unit_idx on public.alerts(unit_id);

create sequence if not exists public.nc_number_seq;
create table if not exists public.non_conformities (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('NC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.nc_number_seq')::text, 4, '0')),
  alert_id uuid references public.alerts(id),
  run_id uuid references public.analytical_runs(id),
  unit_id uuid references public.laboratory_units(id),
  instrument_id uuid references public.instruments(id),
  parameter_id uuid references public.parameters(id),
  status text not null default 'open' check (status in ('open','investigation','action','verification','closed')),
  description text not null,
  cause_analysis text,
  check_control text,
  check_reagent text,
  check_calibration text,
  check_maintenance text,
  handling_error text,
  new_control_result text,
  patient_impact text,
  biologist_decision text,
  effectiveness_check text,
  opened_by uuid,
  opened_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create index if not exists nc_status_idx on public.non_conformities(status, opened_at desc);

create table if not exists public.corrective_actions (
  id uuid primary key default gen_random_uuid(),
  nc_id uuid not null references public.non_conformities(id),
  action_type text not null default 'corrective' check (action_type in ('curative','corrective','preventive')),
  description text not null,
  responsible_id uuid,
  due_date date,
  status text not null default 'planned' check (status in ('planned','in_progress','done','verified')),
  done_at timestamptz,
  efficacy_verified boolean,
  efficacy_comment text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ca_nc_idx on public.corrective_actions(nc_id);

create table if not exists public.validations (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.analytical_runs(id),
  parameter_id uuid references public.parameters(id),
  decision text not null check (decision in ('investigation','validated','validated_after_corrective_action','rejected_confirmed')),
  comment text,
  validated_by uuid not null,
  validated_at timestamptz not null default now()
);

create table if not exists public.target_exclusions (
  id uuid primary key default gen_random_uuid(),
  target_version_id uuid not null references public.target_versions(id) on delete cascade,
  result_id uuid not null references public.qc_results(id),
  reason text not null check (length(trim(reason)) >= 3),
  excluded_by uuid,
  excluded_at timestamptz not null default now(),
  unique (target_version_id, result_id)
);

-- ───────────── Traçabilité, préférences, paramètres ─────────────
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  table_name text,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  justification text
);
create index if not exists audit_logs_time_idx on public.audit_logs(occurred_at desc);
create index if not exists audit_logs_record_idx on public.audit_logs(table_name, record_id);

create table if not exists public.connection_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  event text not null check (event in ('sign_in','sign_out')),
  user_agent text,
  occurred_at timestamptz not null default now()
);

create table if not exists public.saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  page text not null default 'monitoring',
  name text not null,
  config jsonb not null default '{}',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, page, name)
);

create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  in_app boolean not null default true,
  email boolean not null default false,
  push boolean not null default false,
  min_severity text not null default 'warning' check (min_severity in ('info','warning','critical')),
  push_subscription jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.laboratory_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
