-- Données V0.2 fictives pour tester la reprise non destructive.
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'admin.v02@example.test');
insert into public.profiles(id, approved, role) values ('00000000-0000-0000-0000-0000000000a1', true, 'admin');
insert into public.targets(id, unit, instrument, parameter, method, reagent, lot, level, measure, mean, sd, rules)
values ('00000000-0000-0000-0000-00000000b001', 'Biochimie', 'Automate V02', 'Créatinine', 'Jaffé', 'R1', 'LOT-A', 'L1', 'µmol/L', 60, 2, array['1_2s','1_3s','2_2s']);
insert into public.results(target_id, run, measured, date, operator, comment)
select '00000000-0000-0000-0000-00000000b001', 'S' || i, 60 + (i % 3) - 1, now() - (10 - i) * interval '1 day', '00000000-0000-0000-0000-0000000000a1', ''
from generate_series(1, 5) i;
