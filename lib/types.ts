export type Kind = 'quantitative' | 'qualitative' | 'semi_quantitative';
export interface Unit { id: string; code: string; name: string; color: string | null; sort_order: number; active: boolean }
export interface Instrument { id: string; unit_id: string; name: string; model: string | null; manufacturer_id: string | null; serial_number: string | null; location: string | null; active: boolean }
export interface Method { id: string; name: string; principle: string | null; kind: Kind; active: boolean }
export interface Manufacturer { id: string; name: string; country: string | null; active: boolean }
export interface Parameter { id: string; unit_id: string; code: string | null; name: string; measure_unit: string | null; decimals: number; kind: Kind; sort_order: number; active: boolean }
export interface ControlMaterial { id: string; manufacturer_id: string | null; name: string; reference: string | null; kind: Kind; matrix: string | null; active: boolean }
export interface ControlLot { id: string; material_id: string; lot_number: string; manufactured_on: string | null; expiry_date: string; opened_on: string | null; open_stability_days: number | null; status: 'active' | 'evaluation' | 'quarantine' | 'retired' }
export interface ReagentLot { id: string; instrument_id: string | null; parameter_id: string | null; manufacturer_id: string | null; reagent_name: string; reference: string | null; lot_number: string; expiry_date: string | null; received_on: string | null; opened_on: string | null; active: boolean }
export interface ControlLevel {
  id: string; parameter_id: string; instrument_id: string; method_id: string | null; control_lot_id: string; level_code: string; level_name: string | null;
  level_order: number; measure_unit: string | null; kind: Kind; expected_result: 'positive' | 'negative' | 'near_cutoff' | null;
  frequency: 'per_run' | 'daily' | 'weekly' | 'on_demand'; expected_per_day: number; active: boolean; notes: string | null;
}
export interface TargetVersion {
  id: string; control_level_id: string; version: number; mean: number; sd: number; cv: number | null; source: 'manufacturer' | 'laboratory' | 'peer_group';
  source_detail: string | null; effective_from: string; effective_to: string | null; status: 'draft' | 'approved' | 'retired'; justification: string | null;
  observation_from: string | null; observation_to: string | null; n_used: number | null; created_at: string; approved_at: string | null; approved_by: string | null;
}
export interface ControlTarget { control_level_id: string; tea_percent: number | null; tea_source: string | null; reference_value: number | null; reference_source: string | null; cv_target: number | null }
export interface Run { id: string; instrument_id: string; run_code: string; run_at: string; status: RunStatus; decision: string | null; comment: string | null; is_demo: boolean }
export type RunStatus = 'pending' | 'incomplete' | 'conforming' | 'warning' | 'rejected';
export interface QcResult {
  id: string; seq: number; run_id: string; control_level_id: string; target_version_id: string | null; value: number | null; qualitative_value: string | null;
  z: number | null; measured_at: string; operator_id: string; comment: string | null; is_repeat: boolean; repeat_of: string | null; corrects_id: string | null;
  state: 'valid' | 'corrected' | 'cancelled'; excluded_from_stats: boolean; exclusion_reason: string | null; evaluation_status: string; later_points: number; is_demo: boolean;
}
export interface Violation { id: string; result_id: string; run_id: string; rule_code: string; severity: 'warning' | 'reject'; scope: string; involved_result_ids: string[]; suspected_error: string | null }
export interface Alert {
  id: string; kind: string; severity: 'info' | 'warning' | 'critical'; status: 'new' | 'acknowledged' | 'in_progress' | 'resolved' | 'closed';
  title: string; message: string | null; unit_id: string | null; instrument_id: string | null; parameter_id: string | null; control_level_id: string | null;
  run_id: string | null; result_id: string | null; rule_code: string | null; value: number | null; z: number | null; suspected_error: string | null;
  possible_causes: string[]; recommended_actions: string[]; assigned_to: string | null; resolution_comment: string | null; created_at: string; is_demo: boolean;
}
export interface NonConformity {
  id: string; number: string; alert_id: string | null; run_id: string | null; unit_id: string | null; instrument_id: string | null; parameter_id: string | null;
  status: 'open' | 'investigation' | 'action' | 'verification' | 'closed'; description: string; cause_analysis: string | null; check_control: string | null;
  check_reagent: string | null; check_calibration: string | null; check_maintenance: string | null; handling_error: string | null; new_control_result: string | null;
  patient_impact: string | null; biologist_decision: string | null; effectiveness_check: string | null; opened_at: string; closed_at: string | null; closed_by: string | null; is_demo: boolean;
}
export interface CorrectiveAction { id: string; nc_id: string; action_type: 'curative' | 'corrective' | 'preventive'; description: string; responsible_id: string | null; due_date: string | null; status: 'planned' | 'in_progress' | 'done' | 'verified'; done_at: string | null; efficacy_verified: boolean | null; efficacy_comment: string | null; created_at: string }
export interface Profile { id: string; email: string | null; full_name: string | null; role_code: string; status: 'pending' | 'active' | 'disabled'; job_title: string | null; created_at: string }
export interface MaintenanceEvent { id: string; instrument_id: string; kind: string; title: string; description: string | null; scheduled_for: string | null; performed_at: string | null; status: 'scheduled' | 'done' | 'cancelled'; is_demo: boolean }
export interface CalibrationEvent { id: string; instrument_id: string; parameter_id: string | null; reagent_lot_id: string | null; performed_at: string; outcome: 'accepted' | 'rejected'; comment: string | null; is_demo: boolean }

export const RUN_STATUS_LABEL: Record<string, string> = {
  pending: 'En attente', incomplete: 'Incomplète', conforming: 'Conforme', warning: 'Avertissement', rejected: 'Rejetée',
  investigation: 'En investigation', validated: 'Validée', validated_after_corrective_action: 'Validée après action corrective', rejected_confirmed: 'Rejet confirmé',
};
export const ALERT_STATUS_LABEL: Record<string, string> = { new: 'Nouvelle', acknowledged: 'Prise en charge', in_progress: 'En cours', resolved: 'Résolue', closed: 'Clôturée' };
export const NC_STATUS_LABEL: Record<string, string> = { open: 'Ouverte', investigation: 'Investigation', action: 'Action en cours', verification: 'Vérification d’efficacité', closed: 'Clôturée' };
export const QUAL_LABEL: Record<string, string> = { positive: 'Positif', negative: 'Négatif', near_cutoff: 'Proche du seuil', invalid: 'Invalide', not_done: 'Non réalisé' };
export const SOURCE_LABEL: Record<string, string> = { manufacturer: 'Fabricant', laboratory: 'Laboratoire', peer_group: 'Groupe interlaboratoires' };
export const ROLE_LABEL: Record<string, string> = { super_admin: 'Super administrateur', chef_service: 'Chef de service', responsable_unite: 'Responsable d’unité', technicien: 'Technicien / résident', auditeur: 'Auditeur' };
