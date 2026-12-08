/**
 * Génère supabase/seed/demo_seed.sql : 90 jours de contrôles FICTIFS pour un projet Supabase de DÉMONSTRATION distinct.
 * Usage : npm run demo:seed   (ne jamais exécuter sur la base de production)
 * Les points sont évalués par le même moteur que la production (lib/qc/engine.ts).
 */
import { evaluateBatch, type QcPoint } from '../lib/qc/engine';
import { resolveRuleSettings, type RuleCode, type RuleSetting } from '../lib/qc/rules';
import { suggestionsFor } from '../lib/qc/suggestions';

let seed = 20261208;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const DAYS = 90, OPERATOR = '00000000-0000-0000-0000-00000000de00';
const now = new Date(); now.setUTCHours(7, 30, 0, 0);
const dayAt = (d: number, h = 7.5) => new Date(now.getTime() - (DAYS - d) * 86400000 + (h - 7.5) * 3600000).toISOString();

type Scenario = (day: number, lvl: number) => number; // décalage en ET
interface Param { exact?: (day: number, lvl: number) => number | null; unit: string; name: string; instr: string; levels: { code: string; name: string; mean: number; sd: number }[]; scenario: Scenario; rules?: Partial<RuleSetting>[]; lotChangeDay?: number; tea?: number }
const none: Scenario = () => 0;
const PARAMS: Param[] = [
  { unit: 'BIOCH', name: 'Créatinine', instr: 'Biochimie A1 (démo)', tea: 8, levels: [{ code: 'L1', name: 'Bas', mean: 60, sd: 2 }, { code: 'L2', name: 'Normal', mean: 120, sd: 4 }, { code: 'L3', name: 'Pathologique', mean: 350, sd: 8 }],
    scenario: (d) => (d >= 40 && d < 52 ? 1.6 : 0) }, // décalage systématique puis recalibration (jour 52)
  { unit: 'BIOCH', name: 'Urée', instr: 'Biochimie A1 (démo)', tea: 9, levels: [{ code: 'L1', name: 'Normal', mean: 4, sd: 0.15 }, { code: 'L2', name: 'Élevé', mean: 12, sd: 0.4 }],
    scenario: (d, l) => (d === 18 && l === 0 ? 3.6 : 0), exact: (d, l) => (d === 30 ? (l === 0 ? -2.5 : 2.6) : null) }, // R_4s (jour 30), 1_3s (jour 18)
  { unit: 'BIOCH', name: 'Glycémie', instr: 'Biochimie A1 (démo)', tea: 7, levels: [{ code: 'L1', name: 'Normal', mean: 5.2, sd: 0.15 }, { code: 'L2', name: 'Élevé', mean: 15, sd: 0.4 }],
    scenario: none, exact: (d, l) => (d >= 60 && d < 68 ? (d - 60) * 0.3 - 1 + l * 0.05 : null), rules: [{ code: '7T', enabled: true }] }, // tendance (7T)
  { unit: 'BIOCH', name: 'ALAT', instr: 'Biochimie A1 (démo)', tea: 15, levels: [{ code: 'L1', name: 'Normal', mean: 35, sd: 2 }, { code: 'L2', name: 'Pathologique', mean: 150, sd: 6 }],
    scenario: none, exact: (d, l) => (d >= 70 && d < 83 ? 0.35 + 0.05 * ((d + l) % 4) : null), rules: [{ code: '8x', enabled: true, severity: 'warning' }, { code: '10x', enabled: true, severity: 'warning' }, { code: '12x', enabled: true, severity: 'reject' }], lotChangeDay: 45 }, // 8x/10x/12x ; changement de lot
  { unit: 'BIOCH', name: 'Potassium', instr: 'Biochimie A1 (démo)', tea: 5.8, levels: [{ code: 'L1', name: 'Normal', mean: 4.2, sd: 0.06 }, { code: 'L2', name: 'Élevé', mean: 6.5, sd: 0.09 }], scenario: (d) => (d === 85 ? 2.3 : d === 86 ? 2.4 : 0) },
  { unit: 'HEMAT', name: 'Hémoglobine', instr: 'Hématologie H1 (démo)', tea: 4.1, levels: [{ code: 'L1', name: 'Bas', mean: 6.5, sd: 0.12 }, { code: 'L2', name: 'Normal', mean: 12.5, sd: 0.2 }, { code: 'L3', name: 'Élevé', mean: 16.5, sd: 0.25 }],
    scenario: (d, l) => (d >= 50 && d < 54 && l === 1 ? 1.3 : 0), rules: [{ code: '3_1s', enabled: true }] },
  { unit: 'HEMAT', name: 'Plaquettes', instr: 'Hématologie H1 (démo)', tea: 13.4, levels: [{ code: 'L1', name: 'Bas', mean: 70, sd: 5 }, { code: 'L2', name: 'Normal', mean: 230, sd: 10 }], scenario: none },
  { unit: 'SERO', name: 'TSH', instr: 'Immunoanalyse I1 (démo)', tea: 23.7, levels: [{ code: 'L1', name: 'Bas', mean: 0.4, sd: 0.03 }, { code: 'L2', name: 'Normal', mean: 2.5, sd: 0.15 }, { code: 'L3', name: 'Élevé', mean: 18, sd: 1 }],
    scenario: none, exact: (d, l) => (d === 25 ? [2.4, 0.3, 2.5][l] : d >= 72 && d < 82 ? -0.4 - 0.05 * ((d + l) % 3) : null), rules: [{ code: '2of3_2s', enabled: true }, { code: '6x', enabled: true, severity: 'warning' }, { code: '9x', enabled: true, severity: 'reject' }, { code: '10x', enabled: true, severity: 'warning' }, { code: '2_2s', enabled: true, withinRun: false }] },
  { unit: 'SERO', name: 'Ferritine', instr: 'Immunoanalyse I1 (démo)', tea: 16.9, levels: [{ code: 'L1', name: 'Bas', mean: 25, sd: 1.5 }, { code: 'L2', name: 'Élevé', mean: 400, sd: 20 }], scenario: none },
  { unit: 'TOXI', name: 'Valproate', instr: 'Toxicologie T1 (démo)', tea: 20, levels: [{ code: 'L1', name: 'Infrathérapeutique', mean: 35, sd: 2 }, { code: 'L2', name: 'Toxique', mean: 120, sd: 6 }], scenario: (d) => (d >= 20 && d < 24 ? 1.25 : 0) },
  { unit: 'TOXI', name: 'Carbamazépine', instr: 'Toxicologie T1 (démo)', tea: 20, levels: [{ code: 'L1', name: 'Bas', mean: 4, sd: 0.25 }, { code: 'L2', name: 'Élevé', mean: 12, sd: 0.6 }], scenario: none },
  { unit: 'TOXI', name: 'Lithium', instr: 'Toxicologie T1 (démo)', tea: 10, levels: [{ code: 'L1', name: 'Thérapeutique', mean: 0.8, sd: 0.03 }, { code: 'L2', name: 'Toxique', mean: 2.2, sd: 0.07 }], scenario: (d) => (d === 65 ? 3.4 : 0) },
];


/* ───── Sortie compacte : un document JSON + un chargeur PL/pgSQL (identifiants dérivés par md5 côté base) ───── */
const STATUS: Record<string, string> = { ok: 'o', warning: 'w', reject: 'r' };
const instrList = [...new Set(PARAMS.map((p) => `${p.unit}|${p.instr}`))].map((k) => { const [unit, name] = k.split('|'); return { unit, name }; });
const instrIdx = (name: string) => instrList.findIndex((i) => i.name === name);
interface L { i: number; p: string; u: string; ins: number; lot: 'A' | 'B' | 'Q'; c: string; n: string; o: number; m: number; s: number; act: boolean; from: number; tea?: number; ref?: number; cvt?: number; d: string; z: number[]; st: string; q?: string; exp?: string }
const levels: L[] = [];
const viol: (string | number | number[])[][] = [];
const alerts: (number | string)[][] = [];
const ncs: (number | string)[][] = [];
const ruleconf: Record<string, unknown>[] = [];
const idOf = new Map<string, number>(); // id interne → index global
let g = 0; let seq = 0;
const pending: { lvl: L; d: number; value: number; status: string; repeatOf: string | null; id: string }[] = [];

for (const p of PARAMS) {
  const ins = instrIdx(p.instr);
  const segs = p.lotChangeDay ? [{ lot: 'A' as const, from: 0, to: p.lotChangeDay }, { lot: 'B' as const, from: p.lotChangeDay, to: DAYS }] : [{ lot: 'A' as const, from: 0, to: DAYS }];
  if (p.rules) for (const r of p.rules) ruleconf.push({ p: p.name, u: p.unit, c: r.code, e: r.enabled ?? null, s: r.severity ?? null, wr: r.withinRun ?? null });
  for (const [si, seg] of segs.entries()) {
    const lv: L[] = p.levels.map((l, i) => {
      const mean = si ? +(l.mean * 1.03).toPrecision(6) : l.mean;
      const x: L = { i: levels.length + i, p: p.name, u: p.unit, ins, lot: seg.lot, c: l.code, n: l.name, o: i + 1, m: mean, s: l.sd, act: seg.to === DAYS, from: seg.from,
        ...(p.tea ? { tea: p.tea, ref: +(mean * (1 + 0.004 * gauss())).toFixed(4), cvt: +(100 * l.sd / mean * 1.15).toFixed(2) } : {}), d: '', z: [], st: '' };
      return x;
    });
    levels.push(...lv);
    const settings = resolveRuleSettings((p.rules ?? []) as (Partial<RuleSetting> & { code: RuleCode })[]);
    const history: QcPoint[] = [];
    for (let d = seg.from; d < seg.to; d++) {
      if (rnd() < 0.04 && d < DAYS - 1 && !p.exact?.(d, 0)) continue;
      const runId = `run-${ins}-${d}`, runAt = dayAt(d);
      const cands = lv.map((l, i) => {
        const ex = p.exact?.(d, i);
        const zq = Math.round((ex ?? gauss() * 0.85 + p.scenario(d, i)) * 100);
        return { l, value: zq, point: { id: `x${++seq}`, levelId: String(l.i), levelOrder: l.o, runId, runAt, seq, z: zq / 100 } as QcPoint };
      });
      const evs = evaluateBatch(cands.map((c) => c.point), history, () => settings);
      for (const c of cands) {
        const ev = evs.find((e) => e.pointId === c.point.id)!;
        history.push(c.point);
        pending.push({ lvl: c.l, d, value: c.value, status: STATUS[ev.status], repeatOf: null, id: c.point.id });
        for (const v of ev.violations) viol.push([c.point.id, v.rule, v.severity === 'reject' ? 'r' : 'w', v.scope, v.involved as unknown as number[], v.suspectedError]);
        if (ev.violations.length && d >= DAYS - 45) alerts.push([c.point.id, d < DAYS - 7 ? 'closed' : d < DAYS - 3 ? 'resolved' : 'new']);
        if (ev.status === 'reject') {
          if (!ncs.some((n) => n[0] === `${ins}-${d}` && n[1] === p.name)) ncs.push([`${ins}-${d}`, p.name, p.unit, `${p.name} ${c.l.c}`, ev.violations.map((v) => v.rule).join(', '), d, d < DAYS - 10 ? 1 : 0]);
          if (rnd() < 0.7) {
            const rv = Math.round(gauss() * 60); const rid = `x${++seq}`;
            history.push({ ...c.point, id: rid, seq, z: rv / 100 });
            pending.push({ lvl: c.l, d, value: rv, status: 'o', repeatOf: c.point.id, id: rid });
          }
        }
      }
    }
  }
}
// Index globaux : ordre = niveau, puis ordre chronologique d'insertion dans le niveau
for (const l of levels) {
  const mine = pending.filter((x) => x.lvl === l);
  for (const r of mine) { idOf.set(r.id, g++); l.z.push(r.value); l.st += r.status; }
  l.d = Array.from({ length: DAYS }, (_, d) => { const k = mine.filter((r) => r.d === d).length; return k === 0 ? '.' : String(k); }).join('');
  // une répétition suit toujours immédiatement la mesure initiale du même jour
  for (const r of mine.filter((x) => x.repeatOf)) { const a = idOf.get(r.id)!, b = idOf.get(r.repeatOf!)!; if (a !== b + 1) throw new Error('ordre de répétition'); }
}
const SC: Record<string, string> = { single: 's', within_level: 'l', within_run: 'r', across_levels_runs: 'a' };
const V = viol.map(([id, rule, sev, scope, inv, err]) => [idOf.get(id as string)!, rule, sev, SC[scope as string], (inv as unknown as string[]).map((x) => idOf.get(x)!).join('|'), (err as string)[0]].join(':')).join(' ');
const A = alerts.map(([id, st]) => `${idOf.get(id as string)!}:${(st as string)[0]}`).join(' ');
// Contrôle qualitatif (opiacés) : négatif attendu, un échec au jour 77
const toxIns = instrIdx('Toxicologie T1 (démo)');
levels.push({ i: levels.length, p: 'Opiacés (dépistage)', u: 'TOXI', ins: toxIns, lot: 'Q', c: 'NEG', n: 'Négatif', o: 1, m: 0, s: 1, act: true, from: 0, d: '1'.repeat(DAYS), z: [], st: '', q: Array.from({ length: DAYS }, (_, d) => (d === 77 ? 'p' : 'n')).join(''), exp: 'negative' });

const doc = { days: DAYS, instruments: instrList, levels: levels.map(({ i: _i, z, ...l }) => ({ ...l, z: z.join(',') })), ruleconf, violations: V, alerts: A, ncs, suggestions: {
  random: suggestionsFor(['1_3s'], 'random', true), systematic: suggestionsFor(['2_2s'], 'systematic', true), trend: suggestionsFor(['7T'], 'trend', true), warning: suggestionsFor(['1_2s'], 'random', false) } };
// Une ligne par niveau : relecture et transmission par morceaux
const json = JSON.stringify(doc).replace(/\$/g, '').replace(/},\{"p"/g, '},\n{"p"').replace(/"violations"/, '\n"violations"').replace(/"alerts"/, '\n"alerts"').replace(/"ncs"/, '\n"ncs"');
const loader = `-- ⚠ DONNÉES FICTIVES DE DÉMONSTRATION — générées par scripts/generate-demo-seed.ts. NE PAS EXÉCUTER EN PRODUCTION.
-- Chargeur compact : ${pending.length + DAYS} résultats, ${V.length} violations ; dates recalculées à partir de la date de chargement.
do $loader$
declare
  j jsonb := $json$${json}$json$::jsonb;
  base timestamptz := date_trunc('day', now()) + interval '7 hours 30 minutes' - (j->>'days')::int * interval '1 day';
  op uuid := '00000000-0000-0000-0000-00000000de00';
  mat uuid := md5('clbtqc-demo-material')::uuid;
  lots jsonb := jsonb_build_object('A', md5('clbtqc-demo-lot-A')::uuid, 'B', md5('clbtqc-demo-lot-B')::uuid, 'Q', md5('clbtqc-demo-lot-Q')::uuid);
  x jsonb; l jsonb; k int := 0; li int := -1; g int := 0; i int; dd int; rep int; zs text[]; lid uuid; iid uuid; tv uuid; nc uuid; v text[];
begin
  if exists (select 1 from laboratory_settings where key = 'environment' and value #>> '{}' = 'production') then
    raise exception 'Base de production : chargement des données de démonstration refusé.';
  end if;
  if exists (select 1 from qc_results where is_demo) then raise exception 'Données de démonstration déjà chargées.'; end if;
  insert into laboratory_settings(key, value) values ('environment', '"demo"') on conflict (key) do update set value = excluded.value;
  perform set_config('app.justification', 'Chargement des données de démonstration', true);
  insert into manufacturers(name) values ('Fabricant fictif (démo)') on conflict (name) do nothing;
  insert into control_materials(id, name, reference, manufacturer_id) values (mat, 'Contrôle multiparamétrique (démo)', 'DEMO-QC', (select id from manufacturers where name = 'Fabricant fictif (démo)'));
  insert into control_lots(id, material_id, lot_number, expiry_date, opened_on, open_stability_days, status) values
    ((lots->>'A')::uuid, mat, 'DEMO-2026-A', (base + interval '210 days')::date, base::date, 365, 'active'),
    ((lots->>'B')::uuid, mat, 'DEMO-2026-B', (base + interval '110 days')::date, (base + interval '45 days')::date, 365, 'active'),
    ((lots->>'Q')::uuid, mat, 'DEMO-QUAL-1', (base + interval '100 days')::date, base::date, 120, 'active');
  for x in select * from jsonb_array_elements(j->'instruments') loop
    insert into instruments(id, unit_id, name, model, location) values (md5('clbtqc-demo-instr-' || k)::uuid, (select id from laboratory_units where code = x->>'unit'), x->>'name', 'Automate fictif', 'Démonstration');
    k := k + 1;
  end loop;
  for x in select * from jsonb_array_elements(j->'ruleconf') loop
    insert into rule_configurations(rule_code, parameter_id, enabled, severity, within_run)
    values (x->>'c', (select p.id from parameters p join laboratory_units u on u.id = p.unit_id where p.name = x->>'p' and u.code = x->>'u'),
            (x->>'e')::boolean, x->>'s', (x->>'wr')::boolean) on conflict do nothing;
  end loop;
  for l in select * from jsonb_array_elements(j->'levels') loop
    li := li + 1; lid := md5('clbtqc-demo-level-' || li)::uuid; iid := md5('clbtqc-demo-instr-' || (l->>'ins'))::uuid;
    insert into control_levels(id, parameter_id, instrument_id, control_lot_id, level_code, level_name, level_order, measure_unit, kind, expected_result, frequency, active)
    values (lid, (select p.id from parameters p join laboratory_units u on u.id = p.unit_id where p.name = l->>'p' and u.code = l->>'u'), iid, (lots->>(l->>'lot'))::uuid,
            l->>'c', l->>'n', (l->>'o')::int, (select p.measure_unit from parameters p join laboratory_units u on u.id = p.unit_id where p.name = l->>'p' and u.code = l->>'u'),
            case when l ? 'q' then 'qualitative' else 'quantitative' end, l->>'exp', 'daily', (l->>'act')::boolean);
    tv := null;
    if not l ? 'q' then
      insert into target_versions(control_level_id, version, mean, sd, source, source_detail, effective_from, status, justification, approved_at)
      values (lid, 1, (l->>'m')::numeric, (l->>'s')::numeric, case when l->>'lot' = 'B' then 'laboratory' else 'manufacturer' end,
              case when l->>'lot' = 'B' then 'Établie sur la période de chevauchement (démo)' else 'Notice fabricant (démo)' end,
              base + ((l->>'from')::int - 1) * interval '1 day', 'approved', 'Données de démonstration', now()) returning id into tv;
      if l ? 'tea' then
        insert into control_targets(control_level_id, tea_percent, tea_source, reference_value, reference_source, cv_target)
        values (lid, (l->>'tea')::numeric, 'Valeur fictive (démo)', (l->>'ref')::numeric, 'Moyenne de pairs fictive (démo)', (l->>'cvt')::numeric);
      end if;
    end if;
    i := 0; zs := string_to_array(l->>'z', ',');
    for dd in 0 .. (j->>'days')::int - 1 loop
      continue when substr(l->>'d', dd + 1, 1) = '.';
      insert into analytical_runs(id, instrument_id, run_code, run_at, created_by, is_demo)
      values (md5('clbtqc-demo-run-' || (l->>'ins') || '-' || dd)::uuid, iid, 'D' || lpad(dd::text, 3, '0') || '-1', base + dd * interval '1 day', op, true)
      on conflict (instrument_id, run_code) do nothing;
      if l ? 'q' then
        insert into qc_results(id, run_id, control_level_id, qualitative_value, measured_at, operator_id, evaluation_status, engine_version, is_demo)
        values (md5('clbtqc-demo-q-' || dd)::uuid, md5('clbtqc-demo-run-' || (l->>'ins') || '-' || dd)::uuid, lid,
                case substr(l->>'q', dd + 1, 1) when 'p' then 'positive' else 'negative' end, base + dd * interval '1 day', op,
                case substr(l->>'q', dd + 1, 1) when 'p' then 'qualitative_fail' else 'qualitative_ok' end, 'demo-1.0.0', true);
        continue;
      end if;
      for rep in 1 .. substr(l->>'d', dd + 1, 1)::int loop
        i := i + 1;
        insert into qc_results(id, run_id, control_level_id, target_version_id, value, z, measured_at, operator_id, evaluation_status, engine_version, is_repeat, repeat_of, is_demo)
        values (md5('clbtqc-demo-r-' || g)::uuid, md5('clbtqc-demo-run-' || (l->>'ins') || '-' || dd)::uuid, lid, tv,
                (l->>'m')::numeric + zs[i]::numeric / 100 * (l->>'s')::numeric, zs[i]::numeric / 100, base + dd * interval '1 day', op,
                case substr(l->>'st', i, 1) when 'r' then 'reject' when 'w' then 'warning' else 'ok' end, 'demo-1.0.0',
                rep > 1, case when rep > 1 then md5('clbtqc-demo-r-' || (g - 1))::uuid end, true);
        g := g + 1;
      end loop;
    end loop;
  end loop;
  insert into rule_violations(result_id, run_id, rule_code, severity, scope, involved_result_ids, suspected_error, engine_version, detected_at)
  select r.id, r.run_id, p[2], case p[3] when 'r' then 'reject' else 'warning' end,
         case p[4] when 's' then 'single' when 'l' then 'within_level' when 'r' then 'within_run' else 'across_levels_runs' end,
         array(select md5('clbtqc-demo-r-' || e)::uuid from unnest(string_to_array(p[5], '|')) e),
         case p[6] when 'r' then 'random' when 's' then 'systematic' else 'trend' end, 'demo-1.0.0', r.measured_at
    from unnest(string_to_array(j->>'violations', ' ')) t cross join lateral (select string_to_array(t, ':') p) q
    join qc_results r on r.id = md5('clbtqc-demo-r-' || q.p[1])::uuid;
  insert into alerts(kind, severity, status, title, message, unit_id, instrument_id, parameter_id, control_level_id, run_id, result_id, rule_code, value, z,
                     suspected_error, possible_causes, recommended_actions, resolution_comment, created_at, is_demo)
  select 'westgard', case when r.evaluation_status = 'reject' then 'critical' else 'warning' end,
         case split_part(a, ':', 2) when 'c' then 'closed' when 'r' then 'resolved' else 'new' end,
         (case when r.evaluation_status = 'reject' then 'Rejet ' else 'Avertissement ' end) || vv.rules || ' — ' || p.name || ' ' || l2.level_code,
         format('Valeur %s (Z = %s)', r.value, round(r.z, 2)), i2.unit_id, l2.instrument_id, l2.parameter_id, l2.id, r.run_id, r.id, vv.rc, r.value, r.z, vv.err,
         array(select jsonb_array_elements_text(sg->'causes')), array(select jsonb_array_elements_text(sg->'actions')),
         case when split_part(a, ':', 2) <> 'n' then 'Investigation réalisée (démo)' end, r.measured_at, true
    from unnest(string_to_array(j->>'alerts', ' ')) a
    join qc_results r on r.id = md5('clbtqc-demo-r-' || split_part(a, ':', 1))::uuid
    join control_levels l2 on l2.id = r.control_level_id join parameters p on p.id = l2.parameter_id join instruments i2 on i2.id = l2.instrument_id
    cross join lateral (select string_agg(rule_code, ', ') rules, (array_agg(rule_code order by severity desc))[1] rc, (array_agg(suspected_error order by severity desc))[1] err
                          from rule_violations where result_id = r.id) vv
    cross join lateral (select case when r.evaluation_status <> 'reject' then j->'suggestions'->'warning' else coalesce(j->'suggestions'->vv.err, j->'suggestions'->'random') end sg) s2;
  for x in select * from jsonb_array_elements(j->'ncs') loop
    nc := gen_random_uuid();
    insert into non_conformities(id, run_id, unit_id, instrument_id, parameter_id, status, description, cause_analysis, patient_impact, biologist_decision, opened_at, is_demo)
    values (nc, md5('clbtqc-demo-run-' || (x->>0))::uuid, (select id from laboratory_units where code = x->>2), md5('clbtqc-demo-instr-' || split_part(x->>0, '-', 1))::uuid,
            (select p.id from parameters p join laboratory_units u on u.id = p.unit_id where p.name = x->>1 and u.code = x->>2), 'open',
            format('Rejet du contrôle %s — règle(s) : %s (démo).', x->>3, x->>4),
            case when (x->>6)::int = 1 then 'Analyse fictive : dérive de calibration (démo).' end,
            case when (x->>6)::int = 1 then 'Aucun impact retenu (démo).' end,
            case when (x->>6)::int = 1 then 'Série revalidée après recalibration (démo).' end, base + (x->>5)::int * interval '1 day', true);
    insert into corrective_actions(nc_id, action_type, description, due_date, status, done_at, efficacy_verified, efficacy_comment)
    values (nc, 'corrective', 'Recalibration et répétition du contrôle (démo)', (base + ((x->>5)::int + 3) * interval '1 day')::date,
            case when (x->>6)::int = 1 then 'verified' else 'planned' end, case when (x->>6)::int = 1 then base + ((x->>5)::int + 1) * interval '1 day' end,
            (x->>6)::int = 1, case when (x->>6)::int = 1 then 'Contrôles suivants conformes (démo)' end);
    if (x->>6)::int = 1 then update non_conformities set status = 'closed' where id = nc; end if;
  end loop;
  iid := md5('clbtqc-demo-instr-0')::uuid;
  insert into calibration_events(instrument_id, parameter_id, performed_at, outcome, comment, is_demo) values
    (iid, (select id from parameters where name = 'Créatinine' limit 1), base + interval '52 days' - interval '30 minutes', 'accepted', 'Recalibration après décalage (démo)', true),
    (iid, null, base + interval '15 days' - interval '30 minutes', 'accepted', 'Calibration périodique (démo)', true);
  insert into maintenance_events(instrument_id, kind, title, performed_at, scheduled_for, status, is_demo) values
    (iid, 'preventive', 'Maintenance hebdomadaire (démo)', base + interval '35 days' - interval '90 minutes', null, 'done', true),
    (md5('clbtqc-demo-instr-' || ${instrIdx('Hématologie H1 (démo)')})::uuid, 'curative', 'Changement de lampe (démo)', base + interval '55 days' - interval '90 minutes', null, 'done', true),
    (iid, 'scheduled', 'Maintenance trimestrielle (démo)', null, now() + interval '12 hours', 'scheduled', true);
  perform refresh_run_status(id) from analytical_runs where is_demo;
  perform generate_scheduled_alerts();
end $loader$;
`;
process.stdout.write(loader);
process.stderr.write(`Démo compacte : ${pending.length} résultats quantitatifs + ${DAYS} qualitatifs, ${V.length} violations, ${A.length} alertes, ${ncs.length} NC, ${(loader.length / 1024).toFixed(0)} Ko.\n`);
