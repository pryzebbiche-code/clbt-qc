-- Configuration minimale pour les tests d'intégration (exécutée par app_owner).
insert into auth.users(id, email) values ('22222222-0000-0000-0000-000000000001', 'tech.int@clbt.test'), ('22222222-0000-0000-0000-000000000002', 'tox.int@clbt.test');
update profiles set status = 'active', role_code = 'responsable_unite';
insert into user_units select '22222222-0000-0000-0000-000000000001', id from laboratory_units where code = 'BIOCH';
insert into user_units select '22222222-0000-0000-0000-000000000002', id from laboratory_units where code = 'TOXI';
insert into instruments(id, unit_id, name) select 'aaaaaaaa-1111-0000-0000-000000000001', id, 'Automate INT' from laboratory_units where code = 'BIOCH';
insert into instruments(id, unit_id, name) select 'aaaaaaaa-1111-0000-0000-000000000002', id, 'Immuno INT' from laboratory_units where code = 'TOXI';
insert into control_materials(id, name) values ('cccccccc-1111-0000-0000-000000000001', 'Contrôle INT');
insert into control_lots(id, material_id, lot_number, expiry_date) values ('dddddddd-1111-0000-0000-000000000001', 'cccccccc-1111-0000-0000-000000000001', 'INT-1', current_date + 200);
insert into control_levels(id, parameter_id, instrument_id, control_lot_id, level_code, level_order, measure_unit)
select ('eeeeeeee-1111-0000-0000-00000000000' || n)::uuid, (select id from parameters where name = 'Créatinine'), 'aaaaaaaa-1111-0000-0000-000000000001', 'dddddddd-1111-0000-0000-000000000001', 'L' || n, n, 'µmol/L' from generate_series(1, 2) n;
insert into control_levels(id, parameter_id, instrument_id, control_lot_id, level_code, level_order, kind, expected_result)
values ('eeeeeeee-1111-0000-0000-000000000009', (select id from parameters where name = 'Opiacés (dépistage)'), 'aaaaaaaa-1111-0000-0000-000000000002', 'dddddddd-1111-0000-0000-000000000001', 'NEG', 1, 'qualitative', 'negative');
insert into target_versions(control_level_id, version, mean, sd, source, status, effective_from, approved_at) values
 ('eeeeeeee-1111-0000-0000-000000000001', 1, 60, 2, 'manufacturer', 'approved', now() - interval '60 days', now()),
 ('eeeeeeee-1111-0000-0000-000000000002', 1, 120, 4, 'manufacturer', 'approved', now() - interval '60 days', now());
