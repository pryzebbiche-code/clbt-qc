'use client';
export interface SubmitEntry { control_level_id: string; value?: number | null; qualitative_value?: string | null; unit?: string | null; reagent_lot_id?: string | null; comment?: string | null; is_repeat?: boolean; corrects_id?: string | null; correction_reason?: string | null }
export interface SubmitBody { instrument_id: string; run_code: string; run_at: string; run_comment?: string | null; confirm_repeats?: boolean; entries: SubmitEntry[] }
export interface SubmitSummary { id: string; control_level_id: string; label: string; z: number | null; evaluation_status: string; violations: { rule: string; severity: string; scope: string }[]; later_points: number; is_repeat: boolean }
export type SubmitResult =
  | { ok: true; runId: string; runStatus: string; summary: SubmitSummary[] }
  | { ok: false; status: number; error: string; details?: unknown };

/** Envoie une saisie à la route serveur (évaluation Westgard + enregistrement transactionnel). */
export async function submitResults(body: SubmitBody): Promise<SubmitResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, status: 0, error: 'Hors ligne : aucune donnée n’a été enregistrée. Rétablir la connexion puis renvoyer.' };
  try {
    const res = await fetch('/api/qc/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: j.error ?? `Erreur ${res.status}`, details: j.details };
    return { ok: true, runId: j.commit.run_id, runStatus: j.commit.run_status, summary: j.summary };
  } catch {
    return { ok: false, status: 0, error: 'Le serveur n’a pas répondu : l’enregistrement n’est pas confirmé. Vérifier l’historique avant de renvoyer.' };
  }
}
