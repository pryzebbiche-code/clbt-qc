import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { evaluateBatch, zScore, type Evaluation, type QcPoint } from './engine';
import { DEFAULT_RULE_SETTINGS, RULE_CODES, RULE_DEFINITIONS, resolveRuleSettings, type RuleCode, type RuleSetting } from './rules';
import { suggestionsFor } from './suggestions';
import { normalizeUnit } from './parse';

export const ENGINE_VERSION = '1.0.0';

export interface EntryInput {
  control_level_id: string; value?: number | null; qualitative_value?: string | null; unit?: string | null;
  reagent_lot_id?: string | null; comment?: string | null; is_repeat?: boolean; corrects_id?: string | null; correction_reason?: string | null;
}
export interface CommitInput { instrument_id: string; run_code: string; run_at: string; run_comment?: string | null; entries: EntryInput[]; confirm_repeats?: boolean }

export class QcInputError extends Error { constructor(message: string, public status = 400, public details?: unknown) { super(message); } }

interface LevelRow { id: string; parameter_id: string; instrument_id: string; method_id: string | null; control_lot_id: string; level_code: string; level_order: number;
  measure_unit: string | null; kind: string; expected_result: string | null; active: boolean; control_lots: { status: string } | null; parameters: { name: string; measure_unit: string | null } | null }
interface RuleRow { rule_code: RuleCode; method_id: string | null; instrument_id: string | null; parameter_id: string | null; control_level_id: string | null;
  enabled: boolean | null; severity: 'warning' | 'reject' | null; within_level: boolean | null; within_run: boolean | null; across_levels_runs: boolean | null }

const SPEC = (r: RuleRow) => (r.control_level_id ? 8 : 0) + (r.parameter_id ? 4 : 0) + (r.instrument_id ? 2 : 0) + (r.method_id ? 1 : 0);

/**
 * Prépare et évalue une saisie (contrôle des droits délégué à RLS via le client utilisateur),
 * puis retourne la charge utile transmise à la fonction transactionnelle qc_commit.
 */
export async function prepareCommit(sb: SupabaseClient, input: CommitInput) {
  const ids = [...new Set(input.entries.map((e) => e.control_level_id))];
  if (ids.length !== input.entries.length) throw new QcInputError('Un même niveau est saisi deux fois dans la même requête.');
  const { data: levels, error: le } = await sb.from('control_levels')
    .select('id,parameter_id,instrument_id,method_id,control_lot_id,level_code,level_order,measure_unit,kind,expected_result,active,control_lots(status),parameters(name,measure_unit)')
    .in('id', ids);
  if (le) throw new QcInputError(le.message, 500);
  const byId = new Map((levels as unknown as LevelRow[]).map((l) => [l.id, l]));
  for (const id of ids) {
    const l = byId.get(id);
    if (!l) throw new QcInputError('Niveau de contrôle inaccessible ou inexistant.', 403);
    if (l.instrument_id !== input.instrument_id) throw new QcInputError(`Le niveau ${l.level_code} n'appartient pas à l'automate sélectionné.`);
    if (!l.active) throw new QcInputError(`Le niveau ${l.level_code} est inactif.`);
  }

  // Série existante et doublons
  const { data: run } = await sb.from('analytical_runs').select('id,run_at').eq('instrument_id', input.instrument_id).eq('run_code', input.run_code.trim()).maybeSingle();
  const existing = new Map<string, { id: string }>();
  if (run) {
    const { data: ex } = await sb.from('qc_results').select('id,control_level_id,seq').eq('run_id', run.id).eq('state', 'valid').order('seq');
    for (const r of ex ?? []) existing.set(r.control_level_id as string, { id: r.id as string });
  }
  const runAt = run?.run_at ?? input.run_at;
  const duplicates = input.entries.filter((e) => existing.has(e.control_level_id) && !e.is_repeat && !e.corrects_id);
  if (duplicates.length && !input.confirm_repeats) {
    throw new QcInputError('Un résultat existe déjà pour ce niveau dans cette série. Confirmer qu’il s’agit d’une répétition (le résultat initial sera conservé).', 409,
      duplicates.map((d) => byId.get(d.control_level_id)?.level_code));
  }

  // Cibles en vigueur à la date de la série
  const targets = new Map<string, { id: string; mean: number; sd: number }>();
  for (const id of ids) {
    const l = byId.get(id)!;
    if (l.kind !== 'quantitative') continue;
    const { data: tv, error } = await sb.rpc('current_target', { p_level: id, p_at: runAt });
    const t = Array.isArray(tv) ? tv[0] : tv;
    if (error || !t || !t.id) throw new QcInputError(`Aucune valeur cible approuvée en vigueur pour ${l.parameters?.name ?? ''} ${l.level_code} à cette date.`);
    targets.set(id, { id: t.id, mean: Number(t.mean), sd: Number(t.sd) });
  }

  // Contexte analytique : même paramètre, automate et méthode ; niveaux des lots actifs + niveaux saisis
  const ctxLevels = new Map<string, LevelRow>();
  for (const l of byId.values()) {
    let q = sb.from('control_levels').select('id,parameter_id,instrument_id,method_id,control_lot_id,level_code,level_order,measure_unit,kind,expected_result,active,control_lots(status),parameters(name,measure_unit)')
      .eq('instrument_id', l.instrument_id).eq('parameter_id', l.parameter_id).eq('kind', 'quantitative');
    q = l.method_id ? q.eq('method_id', l.method_id) : q.is('method_id', null);
    const { data } = await q;
    for (const c of (data ?? []) as unknown as LevelRow[]) if (c.control_lots?.status === 'active' || byId.has(c.id)) ctxLevels.set(c.id, c);
  }
  const ctxIds = [...ctxLevels.keys()];
  const since = new Date(Date.parse(runAt) - 400 * 86400000).toISOString();
  const history: QcPoint[] = [];
  for (let from = 0; ctxIds.length; from += 1000) {
    const { data, error } = await sb.from('qc_results').select('id,seq,run_id,control_level_id,z,measured_at')
      .in('control_level_id', ctxIds).eq('state', 'valid').not('z', 'is', null).gte('measured_at', since).order('seq').range(from, from + 999);
    if (error) throw new QcInputError(error.message, 500);
    for (const r of data ?? []) {
      const lv = ctxLevels.get(r.control_level_id as string)!;
      history.push({ id: r.id as string, levelId: lv.id, levelOrder: lv.level_order, runId: r.run_id as string, runAt: r.measured_at as string, seq: Number(r.seq), z: Number(r.z) });
    }
    if (!data || data.length < 1000) break;
  }

  // Règles : valeurs par défaut de la base, puis configurations de la plus générale à la plus spécifique
  const { data: wr } = await sb.from('westgard_rules').select('code,default_enabled,default_severity,default_within_level,default_within_run,default_across_levels_runs');
  const base: RuleSetting[] = wr?.length
    ? RULE_CODES.map((c) => { const w = wr.find((x) => x.code === c); return w ? { code: c, enabled: w.default_enabled, severity: w.default_severity, withinLevel: w.default_within_level, withinRun: w.default_within_run, acrossLevelsRuns: w.default_across_levels_runs } : DEFAULT_RULE_SETTINGS.find((d) => d.code === c)!; })
    : DEFAULT_RULE_SETTINGS;
  const { data: rc } = await sb.from('rule_configurations').select('rule_code,method_id,instrument_id,parameter_id,control_level_id,enabled,severity,within_level,within_run,across_levels_runs');
  const settingsFor = (levelId: string): RuleSetting[] => {
    const l = ctxLevels.get(levelId) ?? byId.get(levelId)!;
    const rows = ((rc ?? []) as RuleRow[]).filter((r) => (!r.control_level_id || r.control_level_id === l.id) && (!r.parameter_id || r.parameter_id === l.parameter_id)
      && (!r.instrument_id || r.instrument_id === l.instrument_id) && (!r.method_id || r.method_id === l.method_id)).sort((a, b) => SPEC(a) - SPEC(b));
    return resolveRuleSettings(base, ...rows.map((r) => [{
      code: r.rule_code,
      ...(r.enabled !== null && { enabled: r.enabled }), ...(r.severity !== null && { severity: r.severity }),
      ...(r.within_level !== null && { withinLevel: r.within_level }), ...(r.within_run !== null && { withinRun: r.within_run }),
      ...(r.across_levels_runs !== null && { acrossLevelsRuns: r.across_levels_runs }),
    }]));
  };

  // Construction des points candidats
  const runKey = run?.id ?? `new:${input.run_code}`;
  const prepared = input.entries.map((e, i) => {
    const l = byId.get(e.control_level_id)!;
    if (e.unit && l.measure_unit && normalizeUnit(e.unit) !== normalizeUnit(l.measure_unit)) {
      throw new QcInputError(`Unité incompatible pour ${l.parameters?.name} ${l.level_code} : « ${e.unit} » au lieu de « ${l.measure_unit} ».`);
    }
    const id = randomUUID();
    if (l.kind === 'quantitative') {
      if (typeof e.value !== 'number' || !Number.isFinite(e.value)) throw new QcInputError(`Valeur numérique invalide pour ${l.parameters?.name} ${l.level_code}.`);
      const t = targets.get(l.id)!;
      const z = zScore(e.value, t.mean, t.sd);
      return { e, l, id, t, z, point: { id, levelId: l.id, levelOrder: l.level_order, runId: runKey, runAt, seq: 1e15 + i, z } as QcPoint };
    }
    if (!e.qualitative_value) throw new QcInputError(`Résultat qualitatif manquant pour ${l.parameters?.name} ${l.level_code}.`);
    return { e, l, id, t: null, z: null, point: null };
  });
  const quant = prepared.filter((p) => p.point);
  const evals = new Map<string, Evaluation>();
  for (const ev of evaluateBatch(quant.map((p) => p.point!), history, (p) => settingsFor(p.levelId))) evals.set(ev.pointId, ev);

  const results = prepared.map((p) => {
    const lvlName = `${p.l.parameters?.name ?? ''} ${p.l.level_code}`;
    let status: string; let alert: Record<string, unknown> | null = null;
    const ev = p.point ? evals.get(p.id)! : null;
    if (ev) {
      status = ev.status;
      if (ev.violations.length) {
        const worst = ev.violations.find((v) => v.severity === 'reject') ?? ev.violations[0];
        const rejected = ev.status === 'reject';
        const s = suggestionsFor(ev.violations.map((v) => v.rule), worst.suspectedError, rejected);
        alert = {
          kind: 'westgard', severity: rejected ? 'critical' : 'warning', rule_code: worst.rule, suspected_error: worst.suspectedError,
          title: `${rejected ? 'Rejet' : 'Avertissement'} ${ev.violations.map((v) => RULE_DEFINITIONS[v.rule].label).join(', ')} — ${lvlName}`,
          message: `Valeur ${p.e.value} (Z = ${p.z!.toFixed(2)}) ; ${ev.violations.map((v) => RULE_DEFINITIONS[v.rule].description).join(' ')}`,
          possible_causes: s.causes, recommended_actions: s.actions,
        };
      }
    } else {
      const q = p.e.qualitative_value!;
      status = q === 'not_done' ? 'not_evaluated' : q !== 'invalid' && p.l.expected_result && q === p.l.expected_result ? 'qualitative_ok' : 'qualitative_fail';
      if (status === 'qualitative_fail') {
        alert = { kind: 'qualitative_fail', severity: 'critical', title: `Contrôle qualitatif non conforme — ${lvlName}`,
          message: `Résultat « ${q} », attendu « ${p.l.expected_result ?? 'non défini'} ».`, possible_causes: ['Réactif ou kit défaillant', 'Erreur de manipulation', 'Contrôle dégradé ou mal identifié'],
          recommended_actions: ['Ne pas valider la série qualitative', 'Répéter le contrôle', 'Documenter la non-conformité'] };
      }
    }
    const repeatOf = existing.get(p.l.id)?.id ?? null;
    return {
      id: p.id, control_level_id: p.l.id, target_version_id: p.t?.id ?? null, value: p.l.kind === 'quantitative' ? p.e.value : null,
      qualitative_value: p.l.kind === 'quantitative' ? null : p.e.qualitative_value, z: p.z, measured_at: runAt,
      reagent_lot_id: p.e.reagent_lot_id || null, comment: p.e.comment || null,
      is_repeat: Boolean(p.e.is_repeat || (repeatOf && !p.e.corrects_id)), repeat_of: p.e.corrects_id ? null : repeatOf,
      corrects_id: p.e.corrects_id || null, correction_reason: p.e.correction_reason || null,
      evaluation_status: status, later_points: ev?.laterPoints ?? 0,
      violations: (ev?.violations ?? []).map((v) => ({ rule: v.rule, severity: v.severity, scope: v.scope, involved: v.involved.filter((x) => /^[0-9a-f-]{36}$/.test(x)), suspected_error: v.suspectedError })),
      alert,
    };
  });

  return {
    payload: { engine_version: ENGINE_VERSION, run: { instrument_id: input.instrument_id, run_code: input.run_code.trim(), run_at: runAt, comment: input.run_comment ?? null, is_demo: process.env.NEXT_PUBLIC_APP_ENV === 'demo' }, results },
    summary: results.map((r) => ({ id: r.id, control_level_id: r.control_level_id, label: `${byId.get(r.control_level_id)?.parameters?.name} ${byId.get(r.control_level_id)?.level_code}`,
      z: r.z, evaluation_status: r.evaluation_status, violations: r.violations, later_points: r.later_points, is_repeat: r.is_repeat })),
  };
}
