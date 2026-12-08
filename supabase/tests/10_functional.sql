-- Tests fonctionnels des migrations (exécutés par app_owner, rôles simulés par SET ROLE + claim JWT).
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.expect_error(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then raise notice 'OK (refus attendu) — % : %', p_label, sqlerrm; return; end;
  raise exception 'ÉCHEC — aurait dû être refusé : %', p_label;
end $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin if not coalesce(p_cond, false) then raise exception 'ÉCHEC — %', p_label; end if; raise notice 'OK — %', p_label; end $$;

-- Référentiels
select pg_temp.ok((select count(*) from roles) = 5, '5 profils de rôle');
select pg_temp.ok((select count(*) from westgard_rules) = 13, '13 règles statistiques');
select pg_temp.ok((select count(*) from laboratory_units where code in ('BIOCH','HEMAT','SERO','TOXI')) = 4, '4 unités CLBT préconfigurées');
select pg_temp.ok((select count(*) from parameters) >= 60, 'paramètres indicatifs préconfigurés');

-- Utilisateurs : création → profil en attente
insert into auth.users(id, email, raw_user_meta_data) values
 ('11111111-0000-0000-0000-000000000001', 'admin@clbt.test', '{"full_name":"Admin"}'),
 ('11111111-0000-0000-0000-000000000002', 'tech@clbt.test', '{"full_name":"Technicien Biochimie"}'),
 ('11111111-0000-0000-0000-000000000003', 'audit@clbt.test', '{}'),
 ('11111111-0000-0000-0000-000000000004', 'pending@clbt.test', '{}');
select pg_temp.ok((select status from profiles where id = '11111111-0000-0000-0000-000000000002') = 'pending', 'nouveau compte en attente de validation');
update profiles set status = 'active', role_code = 'super_admin' where id = '11111111-0000-0000-0000-000000000001';
update profiles set status = 'active', role_code = 'technicien' where id = '11111111-0000-0000-0000-000000000002';
update profiles set status = 'active', role_code = 'auditeur' where id = '11111111-0000-0000-0000-000000000003';
insert into user_units select '11111111-0000-0000-0000-000000000002', id from laboratory_units where code = 'BIOCH';

-- Configuration de test : créatinine (3 niveaux) sur un automate de biochimie, valproate en toxicologie
insert into manufacturers(name) values ('Fabricant test');
insert into instruments(id, unit_id, name) select 'aaaaaaaa-0000-0000-0000-000000000001', id, 'Automate Biochimie Test' from laboratory_units where code = 'BIOCH';
insert into instruments(id, unit_id, name) select 'aaaaaaaa-0000-0000-0000-000000000002', id, 'Automate Toxicologie Test' from laboratory_units where code = 'TOXI';
insert into control_materials(id, name) values ('cccccccc-0000-0000-0000-000000000001', 'Contrôle multiparamétrique test');
insert into control_lots(id, material_id, lot_number, expiry_date, opened_on, open_stability_days) values ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'LOT-T1', current_date + 20, current_date - 1, 30);
insert into control_levels(id, parameter_id, instrument_id, control_lot_id, level_code, level_order, measure_unit)
select ('eeeeeeee-0000-0000-0000-00000000000' || n)::uuid, (select id from parameters where name = 'Créatinine'), 'aaaaaaaa-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'L' || n, n, 'µmol/L'
from generate_series(1, 3) n;
insert into control_levels(id, parameter_id, instrument_id, control_lot_id, level_code, level_order)
values ('eeeeeeee-0000-0000-0000-000000000009', (select id from parameters where name = 'Valproate'), 'aaaaaaaa-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001', 'L1', 1);
insert into target_versions(id, control_level_id, version, mean, sd, source, status, effective_from, approved_at) values
 ('ffffffff-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 1, 60, 2, 'manufacturer', 'approved', now() - interval '30 days', now()),
 ('ffffffff-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 1, 120, 4, 'manufacturer', 'approved', now() - interval '30 days', now()),
 ('ffffffff-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000003', 1, 350, 8, 'manufacturer', 'approved', now() - interval '30 days', now()),
 ('ffffffff-0000-0000-0000-000000000009', 'eeeeeeee-0000-0000-0000-000000000009', 1, 50, 3, 'manufacturer', 'approved', now() - interval '30 days', now());
select pg_temp.ok((select round(cv, 4) from target_versions where id = 'ffffffff-0000-0000-0000-000000000001') = 3.3333, 'CV cible calculé (100 × ET / moyenne)');

-- RLS : technicien de biochimie
begin;
set local role authenticated; set local request.jwt.claim.sub = '11111111-0000-0000-0000-000000000002';
select pg_temp.ok((select count(*) from instruments) = 1, 'technicien : ne voit que les automates de son unité');
select pg_temp.ok((select count(*) from control_levels) = 3, 'technicien : ne voit que les niveaux de son unité');
select pg_temp.expect_error($q$insert into qc_results(run_id, control_level_id, value, measured_at, operator_id) values (gen_random_uuid(), 'eeeeeeee-0000-0000-0000-000000000001', 1, now(), auth.uid())$q$, 'insertion directe d''un résultat');
select pg_temp.expect_error($q$select qc_commit(auth.uid(), '{}'::jsonb)$q$, 'appel direct de qc_commit par un utilisateur');
select pg_temp.expect_error($q$update profiles set role_code = 'super_admin' where id = auth.uid()$q$, 'auto-élévation de privilèges');
select pg_temp.expect_error($q$insert into target_versions(control_level_id, version, mean, sd, source) values ('eeeeeeee-0000-0000-0000-000000000001', 9, 1, 1, 'laboratory')$q$, 'création de cible sans config.manage');
select pg_temp.ok((select count(*) from audit_logs) = 0, 'technicien : journal d''audit invisible');
commit;

-- RLS : compte en attente
begin;
set local role authenticated; set local request.jwt.claim.sub = '11111111-0000-0000-0000-000000000004';
select pg_temp.ok((select count(*) from parameters) = 0 and (select count(*) from laboratory_units) = 0, 'compte non approuvé : aucune donnée');
commit;

-- Accès anonyme
begin;
set local role anon;
select pg_temp.expect_error('select count(*) from parameters', 'lecture anonyme');
commit;

-- qc_commit (service_role, comme la route serveur)
begin;
set local role service_role;
select pg_temp.ok((qc_commit('11111111-0000-0000-0000-000000000002', jsonb_build_object(
  'engine_version', 'test', 'run', jsonb_build_object('instrument_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'run_code', 'S1', 'run_at', now() - interval '2 hours'),
  'results', jsonb_build_array(
     jsonb_build_object('id', '99999999-0000-0000-0000-000000000001', 'control_level_id', 'eeeeeeee-0000-0000-0000-000000000001', 'target_version_id', 'ffffffff-0000-0000-0000-000000000001', 'value', 61, 'z', 0.5, 'evaluation_status', 'ok', 'violations', '[]'::jsonb),
     jsonb_build_object('id', '99999999-0000-0000-0000-000000000002', 'control_level_id', 'eeeeeeee-0000-0000-0000-000000000002', 'target_version_id', 'ffffffff-0000-0000-0000-000000000002', 'value', 134, 'z', 3.5, 'evaluation_status', 'reject',
        'violations', jsonb_build_array(jsonb_build_object('rule', '1_3s', 'severity', 'reject', 'scope', 'single', 'involved', jsonb_build_array('99999999-0000-0000-0000-000000000002'), 'suspected_error', 'random')),
        'alert', jsonb_build_object('severity', 'critical', 'title', 'Rejet 1_3s', 'message', 'test', 'rule_code', '1_3s', 'possible_causes', jsonb_build_array('Erreur aléatoire'), 'recommended_actions', jsonb_build_array('Répéter le contrôle'))))
)) ->> 'run_status') = 'rejected', 'qc_commit : série rejetée');
commit;
select pg_temp.ok((select count(*) from rule_violations where rule_code = '1_3s') = 1, 'violation persistée');
select pg_temp.ok((select count(*) from alerts where kind = 'westgard' and severity = 'critical') = 1, 'alerte persistée en base');
select pg_temp.ok((select count(*) from non_conformities where status = 'open') = 1, 'non-conformité ouverte automatiquement');
select pg_temp.ok((select actor_id from audit_logs where table_name = 'qc_results' order by id limit 1) = '11111111-0000-0000-0000-000000000002', 'audit : opérateur tracé comme acteur');

-- Série incomplète
begin; set local role service_role;
select pg_temp.ok((qc_commit('11111111-0000-0000-0000-000000000002', jsonb_build_object('run', jsonb_build_object('instrument_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'run_code', 'S2', 'run_at', now() - interval '1 hour'),
  'results', jsonb_build_array(jsonb_build_object('control_level_id', 'eeeeeeee-0000-0000-0000-000000000001', 'target_version_id', 'ffffffff-0000-0000-0000-000000000001', 'value', 60, 'z', 0, 'evaluation_status', 'ok')))) ->> 'run_status') = 'incomplete', 'série incomplète non déclarée conforme');
commit;

-- Atomicité : Z incohérent → rien n'est enregistré
select count(*) as n_before from qc_results \gset
begin; set local role service_role;
select pg_temp.expect_error($q$select qc_commit('11111111-0000-0000-0000-000000000002', jsonb_build_object('run', jsonb_build_object('instrument_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'run_code', 'S3', 'run_at', now()),
  'results', jsonb_build_array(jsonb_build_object('control_level_id', 'eeeeeeee-0000-0000-0000-000000000001', 'target_version_id', 'ffffffff-0000-0000-0000-000000000001', 'value', 60, 'z', 0, 'evaluation_status', 'ok'),
                               jsonb_build_object('control_level_id', 'eeeeeeee-0000-0000-0000-000000000002', 'target_version_id', 'ffffffff-0000-0000-0000-000000000002', 'value', 120, 'z', 9, 'evaluation_status', 'ok'))))$q$, 'Z-score falsifié');
commit;
select pg_temp.ok((select count(*) from qc_results) = :n_before and not exists (select 1 from analytical_runs where run_code = 'S3'), 'transaction annulée intégralement');

-- Périmètre : technicien de biochimie sur un automate de toxicologie
begin; set local role service_role;
select pg_temp.expect_error($q$select qc_commit('11111111-0000-0000-0000-000000000002', jsonb_build_object('run', jsonb_build_object('instrument_id', 'aaaaaaaa-0000-0000-0000-000000000002', 'run_code', 'T1', 'run_at', now()),
  'results', jsonb_build_array(jsonb_build_object('control_level_id', 'eeeeeeee-0000-0000-0000-000000000009', 'target_version_id', 'ffffffff-0000-0000-0000-000000000009', 'value', 50, 'z', 0, 'evaluation_status', 'ok'))))$q$, 'saisie hors de l''unité autorisée');
select pg_temp.expect_error($q$select qc_commit('11111111-0000-0000-0000-000000000003', jsonb_build_object('run', jsonb_build_object('instrument_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'run_code', 'A1', 'run_at', now()),
  'results', jsonb_build_array(jsonb_build_object('control_level_id', 'eeeeeeee-0000-0000-0000-000000000001', 'target_version_id', 'ffffffff-0000-0000-0000-000000000001', 'value', 60, 'z', 0, 'evaluation_status', 'ok'))))$q$, 'saisie par un auditeur');
commit;

-- Répétition sans écrasement + correction tracée
begin; set local role service_role;
select qc_commit('11111111-0000-0000-0000-000000000002', jsonb_build_object('run', jsonb_build_object('instrument_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'run_code', 'S1', 'run_at', now() - interval '2 hours'),
  'results', jsonb_build_array(jsonb_build_object('control_level_id', 'eeeeeeee-0000-0000-0000-000000000002', 'target_version_id', 'ffffffff-0000-0000-0000-000000000002', 'value', 121, 'z', 0.25, 'evaluation_status', 'ok', 'is_repeat', true, 'repeat_of', '99999999-0000-0000-0000-000000000002'))));
commit;
select pg_temp.ok((select count(*) from qc_results where control_level_id = 'eeeeeeee-0000-0000-0000-000000000002') = 2, 'répétition : résultat initial conservé');
select pg_temp.ok((select count(*) from rule_violations where result_id = '99999999-0000-0000-0000-000000000002') = 1, 'violation initiale conservée après répétition');
select pg_temp.ok((select status from analytical_runs where run_code = 'S1') = 'incomplete', 'statut recalculé sur la dernière mesure (L3 manquant)');

update profiles set role_code = 'responsable_unite' where id = '11111111-0000-0000-0000-000000000002';
begin; set local role service_role;
select qc_commit('11111111-0000-0000-0000-000000000002', jsonb_build_object('run', jsonb_build_object('instrument_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'run_code', 'S1', 'run_at', now() - interval '2 hours'),
  'results', jsonb_build_array(jsonb_build_object('control_level_id', 'eeeeeeee-0000-0000-0000-000000000001', 'target_version_id', 'ffffffff-0000-0000-0000-000000000001', 'value', 62, 'z', 1, 'evaluation_status', 'ok',
     'corrects_id', '99999999-0000-0000-0000-000000000001', 'correction_reason', 'Erreur de transcription'))));
commit;
select pg_temp.ok((select state from qc_results where id = '99999999-0000-0000-0000-000000000001') = 'corrected', 'correction : donnée originale conservée (état corrigé)');
select pg_temp.ok((select count(*) from qc_result_revisions where result_id = '99999999-0000-0000-0000-000000000001' and reason = 'Erreur de transcription') = 1, 'correction : révision justifiée');
select pg_temp.ok((select justification from audit_logs where table_name = 'qc_results' and action = 'update' order by id desc limit 1) = 'Erreur de transcription', 'audit : justification enregistrée');

-- Intégrité
select pg_temp.expect_error($q$update qc_results set value = 1 where id = '99999999-0000-0000-0000-000000000002'$q$, 'modification d''une valeur enregistrée');
select pg_temp.expect_error($q$delete from qc_results where id = '99999999-0000-0000-0000-000000000002'$q$, 'suppression d''un résultat');
select pg_temp.expect_error($q$delete from audit_logs$q$, 'suppression du journal d''audit');
select pg_temp.expect_error($q$update audit_logs set action = 'x'$q$, 'modification du journal d''audit');
select pg_temp.expect_error($q$update target_versions set mean = 61 where id = 'ffffffff-0000-0000-0000-000000000001'$q$, 'modification d''une cible approuvée');

-- Décisions, alertes, cibles (utilisateur authentifié)
begin; set local role authenticated; set local request.jwt.claim.sub = '11111111-0000-0000-0000-000000000002';
select pg_temp.expect_error($q$select decide_run((select id from analytical_runs where run_code = 'S1'), 'validated', null)$q$, 'validation directe d''une série incomplète');
select decide_run((select id from analytical_runs where run_code = 'S1'), 'investigation', 'Investigation en cours');
select pg_temp.expect_error($q$select update_alert_status((select id from alerts where kind = 'westgard' limit 1), 'closed', null)$q$, 'clôture d''alerte sans commentaire');
select update_alert_status((select id from alerts where kind = 'westgard' limit 1), 'acknowledged');
select pg_temp.expect_error($q$select update_alert_status((select id from alerts where kind = 'westgard' limit 1), 'new')$q$, 'retour arrière du statut d''alerte');
insert into target_versions(id, control_level_id, version, mean, sd, source, effective_from, justification)
values ('ffffffff-0000-0000-0000-0000000000a1', 'eeeeeeee-0000-0000-0000-000000000001', 2, 61, 2.1, 'laboratory', now() - interval '1 day', 'Période d''observation de 20 jours');
select approve_target_version('ffffffff-0000-0000-0000-0000000000a1');
select pg_temp.expect_error($q$update non_conformities set status = 'closed' where status = 'open'$q$, 'clôture de NC sans décision du biologiste');
update non_conformities set biologist_decision = 'Résultats patients de la série revus, aucun impact.', status = 'closed' where status = 'open';
commit;
select pg_temp.ok((select effective_to from target_versions where id = 'ffffffff-0000-0000-0000-000000000001') is not null, 'nouvelle cible approuvée : version précédente datée');
select pg_temp.ok((select id from current_target('eeeeeeee-0000-0000-0000-000000000001')) = 'ffffffff-0000-0000-0000-0000000000a1', 'current_target retourne la version en vigueur');
select pg_temp.ok((select id from current_target('eeeeeeee-0000-0000-0000-000000000001', now() - interval '10 days')) = 'ffffffff-0000-0000-0000-000000000001', 'current_target historique (saisie rétrospective)');
select pg_temp.ok((select status from non_conformities limit 1) = 'closed' and (select closed_by from non_conformities limit 1) is not null, 'NC clôturée et signée');

-- Auditeur : lecture seule
begin; set local role authenticated; set local request.jwt.claim.sub = '11111111-0000-0000-0000-000000000003';
select pg_temp.ok((select count(*) from qc_results) > 0 and (select count(*) from audit_logs) > 0, 'auditeur : lecture des résultats et du journal');
select pg_temp.expect_error($q$select update_alert_status((select id from alerts limit 1), 'in_progress')$q$, 'auditeur : action sur une alerte');
select pg_temp.expect_error($q$insert into instruments(unit_id, name) select id, 'X' from laboratory_units limit 1$q$, 'auditeur : écriture de configuration');
commit;

-- Alertes planifiées
select pg_temp.ok(generate_scheduled_alerts() > 0, 'alertes planifiées générées (péremption, contrôles manquants)');
select pg_temp.ok((select count(*) from alerts where kind = 'lot_expiring') >= 1, 'alerte lot proche de la péremption');
select pg_temp.ok(generate_scheduled_alerts() = 0, 'alertes planifiées idempotentes (dédoublonnage)');
\echo 'TESTS SQL FONCTIONNELS : TERMINÉS SANS ÉCHEC'
-- Vues d'agrégation (RLS via security_invoker)
begin; set local role authenticated; set local request.jwt.claim.sub = '11111111-0000-0000-0000-000000000002';
select pg_temp.ok((select sum(n) from v_daily_status) > 0, 'vue v_daily_status lisible par le technicien (son unité)');
select pg_temp.ok((select count(*) from level_stats(now() - interval '1 day', now() + interval '1 day')) > 0, 'fonction level_stats');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = '11111111-0000-0000-0000-000000000004';
select pg_temp.ok(coalesce((select sum(n) from v_daily_status), 0) = 0, 'vues : aucune donnée pour un compte non approuvé');
commit;
\echo 'TESTS DES VUES : TERMINÉS SANS ÉCHEC'
-- Fonctions inaccessibles aux visiteurs non connectés
begin; set local role anon;
commit;
select pg_temp.ok(not has_function_privilege('anon', 'public.generate_scheduled_alerts(date)', 'execute'), 'anonyme : alertes planifiées non exécutables');
select pg_temp.ok(not has_function_privilege('anon', 'public.current_target(uuid, timestamptz)', 'execute'), 'anonyme : lecture d''une cible impossible');
select pg_temp.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')), 'aucune fonction SECURITY DEFINER exécutable par anon');
select pg_temp.ok(has_function_privilege('authenticated', 'public.has_perm(text, uuid, uuid)', 'execute') and has_function_privilege('service_role', 'public.qc_commit(uuid, jsonb)', 'execute') and not has_function_privilege('authenticated', 'public.qc_commit(uuid, jsonb)', 'execute'), 'droits d''exécution attendus (authenticated / service_role)');
\echo 'TESTS ANONYMES : TERMINÉS SANS ÉCHEC'
