'use client';
import { supabaseBrowser } from '@/lib/supabase/client';
import { fetchAll } from '@/lib/hooks';

export type PointStatus = 'ok' | 'warning' | 'reject' | 'missing' | 'qualitative';
export interface LJPoint {
  id: string; t: number; y: number; value: number | null; z: number | null; status: PointStatus; rules: string[];
  repeat: boolean; excluded: boolean; runCode: string; comment: string | null; levelId: string; levelLabel: string; qualitative?: string | null; reagentLotId: string | null;
}
export interface LJEvent { t: number; kind: 'calibration' | 'maintenance' | 'reagent_lot' | 'corrective' | 'target'; label: string }
export interface ResultRow {
  id: string; seq: number; control_level_id: string; value: number | null; z: number | null; qualitative_value: string | null; measured_at: string; state: string;
  evaluation_status: string; is_repeat: boolean; excluded_from_stats: boolean; comment: string | null; reagent_lot_id: string | null; operator_id: string;
  run_id: string; target_version_id: string | null; analytical_runs: { run_code: string; status: string; decision: string | null; instrument_id: string; run_at: string } | null;
  rule_violations: { rule_code: string; severity: string }[];
}

export const RESULT_SELECT = 'id,seq,control_level_id,value,z,qualitative_value,measured_at,state,evaluation_status,is_repeat,excluded_from_stats,comment,reagent_lot_id,operator_id,run_id,target_version_id,analytical_runs(run_code,status,decision,instrument_id,run_at),rule_violations(rule_code,severity)';

export async function loadResults(levelIds: string[], from: Date, to: Date, includeInactive = false): Promise<ResultRow[]> {
  if (!levelIds.length) return [];
  const sb = supabaseBrowser();
  const out: ResultRow[] = [];
  for (let i = 0; i < levelIds.length; i += 80) {
    const chunk = levelIds.slice(i, i + 80);
    out.push(...await fetchAll<ResultRow>((a, b) => {
      let q = sb.from('qc_results').select(RESULT_SELECT).in('control_level_id', chunk).gte('measured_at', from.toISOString()).lte('measured_at', to.toISOString());
      if (!includeInactive) q = q.eq('state', 'valid');
      return q.order('measured_at').order('seq').range(a, b) as never;
    }));
  }
  return out;
}

export async function loadEvents(instrumentIds: string[], parameterIds: string[], from: Date, to: Date): Promise<(LJEvent & { instrumentId: string; parameterId: string | null })[]> {
  if (!instrumentIds.length) return [];
  const sb = supabaseBrowser();
  const [cal, mnt, nc] = await Promise.all([
    sb.from('calibration_events').select('instrument_id,parameter_id,performed_at,outcome').in('instrument_id', instrumentIds).gte('performed_at', from.toISOString()).lte('performed_at', to.toISOString()),
    sb.from('maintenance_events').select('instrument_id,title,performed_at,status').in('instrument_id', instrumentIds).eq('status', 'done').gte('performed_at', from.toISOString()).lte('performed_at', to.toISOString()),
    sb.from('non_conformities').select('instrument_id,parameter_id,number,corrective_actions(done_at,description)').in('instrument_id', instrumentIds),
  ]);
  const ev: (LJEvent & { instrumentId: string; parameterId: string | null })[] = [];
  for (const c of cal.data ?? []) if (!c.parameter_id || parameterIds.includes(c.parameter_id)) ev.push({ t: Date.parse(c.performed_at), kind: 'calibration', label: `Calibration${c.outcome === 'rejected' ? ' (rejetée)' : ''}`, instrumentId: c.instrument_id, parameterId: c.parameter_id });
  for (const m of mnt.data ?? []) if (m.performed_at) ev.push({ t: Date.parse(m.performed_at), kind: 'maintenance', label: `Maintenance : ${m.title}`, instrumentId: m.instrument_id, parameterId: null });
  for (const n of (nc.data ?? []) as { instrument_id: string; parameter_id: string | null; number: string; corrective_actions: { done_at: string | null; description: string }[] }[]) {
    for (const a of n.corrective_actions ?? []) if (a.done_at && Date.parse(a.done_at) >= from.getTime() && Date.parse(a.done_at) <= to.getTime())
      ev.push({ t: Date.parse(a.done_at), kind: 'corrective', label: `Action corrective ${n.number}`, instrumentId: n.instrument_id, parameterId: n.parameter_id });
  }
  return ev;
}

const statusOf = (r: ResultRow): PointStatus => r.evaluation_status === 'reject' || r.evaluation_status === 'qualitative_fail' ? 'reject' : r.evaluation_status === 'warning' ? 'warning' : r.z === null ? 'qualitative' : 'ok';

/** Construit les points d'un niveau ; y = Z-score (mode standardisé) ou valeur brute. */
export function buildPoints(rows: ResultRow[], levelId: string, levelLabel: string, mode: 'z' | 'value'): LJPoint[] {
  return rows.filter((r) => r.control_level_id === levelId && (r.z !== null || mode === 'z')).map((r) => ({
    id: r.id, t: Date.parse(r.measured_at), y: mode === 'z' ? Number(r.z ?? 0) : Number(r.value), value: r.value === null ? null : Number(r.value), z: r.z === null ? null : Number(r.z),
    status: statusOf(r), rules: r.rule_violations.map((v) => v.rule_code), repeat: r.is_repeat, excluded: r.excluded_from_stats,
    runCode: r.analytical_runs?.run_code ?? '', comment: r.comment, levelId, levelLabel, qualitative: r.qualitative_value, reagentLotId: r.reagent_lot_id,
  })).filter((p) => Number.isFinite(p.y));
}

/** Jours sans contrôle (fréquence quotidienne) entre le premier résultat et la fin de fenêtre. */
export function missingDays(points: LJPoint[], from: Date, to: Date, levelId: string, levelLabel: string, y: number): LJPoint[] {
  if (!points.length) return [];
  const days = new Set(points.map((p) => new Date(p.t).toISOString().slice(0, 10)));
  const out: LJPoint[] = [];
  const start = new Date(Math.max(from.getTime(), Math.min(...points.map((p) => p.t))));
  const end = Math.min(to.getTime(), Date.now() - 86400000);
  for (let d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())); d.getTime() <= end; d = new Date(d.getTime() + 86400000)) {
    const k = d.toISOString().slice(0, 10);
    if (!days.has(k)) out.push({ id: `miss-${levelId}-${k}`, t: d.getTime() + 12 * 3600000, y, value: null, z: null, status: 'missing', rules: [], repeat: false, excluded: false, runCode: '', comment: 'Contrôle non réalisé', levelId, levelLabel, reagentLotId: null });
  }
  return out;
}

/** Changements de lot de réactif détectés dans la séquence de résultats. */
export function reagentLotChanges(points: LJPoint[], lotName: (id: string) => string): LJEvent[] {
  const ev: LJEvent[] = []; let prev: string | null | undefined;
  for (const p of [...points].sort((a, b) => a.t - b.t)) {
    if (prev !== undefined && p.reagentLotId && p.reagentLotId !== prev) ev.push({ t: p.t - 1, kind: 'reagent_lot', label: `Lot réactif ${lotName(p.reagentLotId)}` });
    if (p.reagentLotId) prev = p.reagentLotId; else if (prev === undefined) prev = null;
  }
  return ev;
}

export const PERIODS = [7, 15, 30, 60, 90, 180, 365] as const;
export const LEVEL_COLORS = ['#2563EB', '#7C3AED', '#0D9488', '#DB2777', '#B45309', '#0891B2', '#4D7C0F', '#9333EA'];
export const LEVEL_SYMBOLS = ['circle', 'square', 'diamond', 'triangle', 'cross', 'star', 'wye', 'circle'] as const;
