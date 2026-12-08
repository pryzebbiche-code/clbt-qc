-- CLBT-QC V1.0 — Migration 4 : données de référence (idempotente).

insert into public.roles(code, label, description, global_scope, sort_order) values
 ('super_admin','Super administrateur','Accès complet, configuration, utilisateurs et autorisations.', true, 1),
 ('chef_service','Chef de service','Supervision générale, statistiques et validation selon habilitation.', true, 2),
 ('responsable_unite','Responsable d''unité','Gestion de son unité et des non-conformités associées.', false, 3),
 ('technicien','Technicien / résident','Saisie et consultation selon les autorisations attribuées.', false, 4),
 ('auditeur','Auditeur','Accès en lecture seule.', true, 5)
on conflict (code) do update set label = excluded.label, description = excluded.description, global_scope = excluded.global_scope, sort_order = excluded.sort_order;

insert into public.permissions(code, label, category) values
 ('results.view','Consulter les résultats CQI','Contrôles'),
 ('results.enter','Saisir des résultats CQI','Contrôles'),
 ('results.correct','Corriger ou annuler un résultat (tracé)','Contrôles'),
 ('runs.validate','Décider de la validation analytique d''une série','Contrôles'),
 ('config.manage','Gérer la configuration (automates, paramètres, lots, niveaux, règles)','Configuration'),
 ('targets.approve','Approuver les valeurs cibles et les exclusions statistiques','Configuration'),
 ('alerts.manage','Prendre en charge et résoudre les alertes','Qualité'),
 ('nc.manage','Documenter les non-conformités et actions correctives','Qualité'),
 ('nc.close','Clôturer une non-conformité','Qualité'),
 ('events.manage','Enregistrer maintenances et calibrations','Qualité'),
 ('reports.export','Générer et exporter des rapports','Rapports'),
 ('audit.read','Consulter le journal d''audit','Administration'),
 ('users.manage','Gérer les utilisateurs et autorisations','Administration'),
 ('settings.manage','Gérer les paramètres généraux et les unités','Administration')
on conflict (code) do update set label = excluded.label, category = excluded.category;

insert into public.role_permissions(role_code, permission_code)
select 'super_admin', code from public.permissions
union all select 'chef_service', unnest(array['results.view','results.correct','runs.validate','targets.approve','alerts.manage','nc.manage','nc.close','events.manage','reports.export','audit.read'])
union all select 'responsable_unite', unnest(array['results.view','results.enter','results.correct','runs.validate','config.manage','targets.approve','alerts.manage','nc.manage','nc.close','events.manage','reports.export'])
union all select 'technicien', unnest(array['results.view','results.enter','alerts.manage','events.manage'])
union all select 'auditeur', unnest(array['results.view','reports.export','audit.read'])
on conflict do nothing;

insert into public.westgard_rules(code, label, description, suspected_error, is_westgard, default_enabled, default_severity, default_within_level, default_within_run, default_across_levels_runs, sort_order) values
 ('1_2s','1₂s','Un résultat dépasse moyenne ± 2 ET (avertissement).','random',true,true,'warning',false,false,false,1),
 ('1_3s','1₃s','Un résultat dépasse moyenne ± 3 ET.','random',true,true,'reject',false,false,false,2),
 ('2_2s','2₂s','Deux résultats consécutifs dépassent la même limite +2 ET ou −2 ET.','systematic',true,true,'reject',true,true,false,3),
 ('R_4s','R₄s','Dans une même série, un résultat dépasse +2 ET et un autre −2 ET (intra-série uniquement).','random',true,true,'reject',false,true,false,4),
 ('4_1s','4₁s','Quatre résultats consécutifs dépassent la même limite +1 ET ou −1 ET.','systematic',true,true,'reject',true,false,true,5),
 ('10x','10ₓ','Dix résultats consécutifs du même côté de la moyenne.','systematic',true,true,'reject',true,false,true,6),
 ('3_1s','3₁s','Trois résultats consécutifs dépassent la même limite +1 ET ou −1 ET.','systematic',true,false,'reject',true,false,true,7),
 ('2of3_2s','2/3₂s','Deux résultats sur trois dépassent la même limite +2 ET ou −2 ET.','systematic',true,false,'reject',true,true,false,8),
 ('6x','6ₓ','Six résultats consécutifs du même côté de la moyenne.','systematic',true,false,'reject',true,false,true,9),
 ('8x','8ₓ','Huit résultats consécutifs du même côté de la moyenne.','systematic',true,false,'reject',true,false,true,10),
 ('9x','9ₓ','Neuf résultats consécutifs du même côté de la moyenne.','systematic',true,false,'reject',true,false,true,11),
 ('12x','12ₓ','Douze résultats consécutifs du même côté de la moyenne.','systematic',true,false,'reject',true,false,true,12),
 ('7T','7T','Sept résultats successifs strictement croissants ou décroissants (tendance, règle complémentaire).','trend',false,false,'warning',true,false,false,13)
on conflict (code) do update set label = excluded.label, description = excluded.description, suspected_error = excluded.suspected_error, is_westgard = excluded.is_westgard;

insert into public.laboratory_units(code, name, color, sort_order) values
 ('BIOCH','Biochimie','#2563EB',1), ('HEMAT','Hématologie','#DC2626',2), ('SERO','Sérologie et immunologie','#7C3AED',3), ('TOXI','Toxicologie','#0D9488',4)
on conflict (code) do nothing;

insert into public.analytical_methods(name, kind, principle) values
 ('Méthode quantitative (générique)','quantitative','À préciser par le laboratoire'),
 ('Immunoessai qualitatif (générique)','qualitative','À préciser par le laboratoire'),
 ('Méthode semi-quantitative (générique)','semi_quantitative','À préciser par le laboratoire')
on conflict (name) do nothing;

-- Paramètres indicatifs (entièrement modifiables depuis l'interface)
with u as (select id, code from public.laboratory_units), src(ucode, name, unit, kind, ord) as (values
 ('BIOCH','Glycémie','mmol/L','quantitative',1),('BIOCH','Urée','mmol/L','quantitative',2),('BIOCH','Créatinine','µmol/L','quantitative',3),
 ('BIOCH','Acide urique','µmol/L','quantitative',4),('BIOCH','Cholestérol total','mmol/L','quantitative',5),('BIOCH','Triglycérides','mmol/L','quantitative',6),
 ('BIOCH','HDL-cholestérol','mmol/L','quantitative',7),('BIOCH','LDL-cholestérol','mmol/L','quantitative',8),('BIOCH','ASAT','UI/L','quantitative',9),
 ('BIOCH','ALAT','UI/L','quantitative',10),('BIOCH','GGT','UI/L','quantitative',11),('BIOCH','PAL','UI/L','quantitative',12),
 ('BIOCH','Bilirubine totale','µmol/L','quantitative',13),('BIOCH','Sodium','mmol/L','quantitative',14),('BIOCH','Potassium','mmol/L','quantitative',15),
 ('BIOCH','Chlore','mmol/L','quantitative',16),('BIOCH','Calcium','mmol/L','quantitative',17),('BIOCH','Phosphore','mmol/L','quantitative',18),
 ('BIOCH','Magnésium','mmol/L','quantitative',19),('BIOCH','CRP','mg/L','quantitative',20),('BIOCH','Protéines totales','g/L','quantitative',21),
 ('BIOCH','Albumine','g/L','quantitative',22),('BIOCH','Amylase','UI/L','quantitative',23),('BIOCH','Lipase','UI/L','quantitative',24),
 ('HEMAT','Globules rouges','T/L','quantitative',1),('HEMAT','Globules blancs','G/L','quantitative',2),('HEMAT','Hémoglobine','g/dL','quantitative',3),
 ('HEMAT','Hématocrite','%','quantitative',4),('HEMAT','Plaquettes','G/L','quantitative',5),('HEMAT','VGM','fL','quantitative',6),
 ('HEMAT','TCMH','pg','quantitative',7),('HEMAT','CCMH','g/dL','quantitative',8),('HEMAT','Neutrophiles','%','quantitative',9),
 ('HEMAT','Lymphocytes','%','quantitative',10),('HEMAT','Monocytes','%','quantitative',11),('HEMAT','Éosinophiles','%','quantitative',12),
 ('HEMAT','Basophiles','%','quantitative',13),('HEMAT','TP','%','quantitative',14),('HEMAT','TCA','s','quantitative',15),
 ('HEMAT','INR','','quantitative',16),('HEMAT','Fibrinogène','g/L','quantitative',17),
 ('SERO','TSH','mUI/L','quantitative',1),('SERO','FT3','pmol/L','quantitative',2),('SERO','FT4','pmol/L','quantitative',3),
 ('SERO','Ferritine','µg/L','quantitative',4),('SERO','Vitamine D (25-OH)','nmol/L','quantitative',5),('SERO','PSA total','µg/L','quantitative',6),
 ('SERO','Ag HBs','','qualitative',7),('SERO','Ac anti-VHC','','qualitative',8),('SERO','Ac anti-VIH','','qualitative',9),
 ('TOXI','Valproate','mg/L','quantitative',1),('TOXI','Carbamazépine','mg/L','quantitative',2),('TOXI','Phénobarbital','mg/L','quantitative',3),
 ('TOXI','Phénytoïne','mg/L','quantitative',4),('TOXI','Lamotrigine','mg/L','quantitative',5),('TOXI','Lévétiracétam','mg/L','quantitative',6),
 ('TOXI','Lithium','mmol/L','quantitative',7),('TOXI','Méthadone','ng/mL','quantitative',8),('TOXI','Prégabaline','mg/L','quantitative',9),
 ('TOXI','Paracétamol','mg/L','quantitative',10),('TOXI','Salicylés','mg/L','quantitative',11),('TOXI','Benzodiazépines (dépistage)','','qualitative',12),
 ('TOXI','Opiacés (dépistage)','','qualitative',13),('TOXI','Cocaïne (dépistage)','','qualitative',14),('TOXI','Cannabinoïdes (dépistage)','','qualitative',15),
 ('TOXI','Amphétamines (dépistage)','','qualitative',16),('TOXI','Plomb sanguin','µg/L','quantitative',17))
insert into public.parameters(unit_id, name, measure_unit, kind, sort_order)
select u.id, src.name, nullif(src.unit, ''), src.kind, src.ord from src join u on u.code = src.ucode
on conflict (unit_id, name) do nothing;

insert into public.laboratory_settings(key, value) values
 ('lab.name', '"Laboratoire Central de Biologie et de Toxicologie"'),
 ('lab.institution', '"EHS Ali Aït Idir — Alger"'),
 ('lab.head', '"Pr Younes ZEBBICHE"'),
 ('lab.slogan', '"Maîtriser la qualité, garantir la fiabilité."'),
 ('lab.logo_url', '"/icons/icon-192.png"'),
 ('alerts.lot_expiry_days', '30'), ('alerts.shift_window', '10'), ('alerts.shift_mean_z', '1.0'),
 ('alerts.cv_window', '20'), ('alerts.nc_open_days', '30'),
 ('audit.retention_years', '10')
on conflict (key) do nothing;
