'use client';
import { useMemo, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Notice, Select, Table } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { DEFAULT_RULE_SETTINGS, RULE_CODES, RULE_DEFINITIONS, resolveRuleSettings, type RuleCode, type RuleSetting } from '@/lib/qc/rules';

type ScopeKind = 'global' | 'method' | 'instrument' | 'parameter' | 'param_instr' | 'level';
interface Row { id: string; rule_code: RuleCode; method_id: string | null; instrument_id: string | null; parameter_id: string | null; control_level_id: string | null; enabled: boolean | null; severity: 'warning' | 'reject' | null; within_level: boolean | null; within_run: boolean | null; across_levels_runs: boolean | null }
const spec = (r: Row) => (r.control_level_id ? 8 : 0) + (r.parameter_id ? 4 : 0) + (r.instrument_id ? 2 : 0) + (r.method_id ? 1 : 0);

export function RulesPanel() {
  const { ref, can } = useApp();
  const L = useLookups();
  const [kind, setKind] = useState<ScopeKind>('global');
  const [method, setMethod] = useState(''); const [instr, setInstr] = useState(''); const [param, setParam] = useState(''); const [level, setLevel] = useState('');
  const [draft, setDraft] = useState<RuleSetting[] | null>(null); const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const { data: rows, reload } = useLiveQuery(async () => ((await supabaseBrowser().from('rule_configurations').select('*')).data ?? []) as Row[], []);
  const key = { method_id: kind === 'method' ? method || null : null, instrument_id: ['instrument', 'param_instr'].includes(kind) ? instr || null : null, parameter_id: ['parameter', 'param_instr'].includes(kind) ? param || null : null, control_level_id: kind === 'level' ? level || null : null };
  const ready = kind === 'global' || (kind === 'method' && method) || (kind === 'instrument' && instr) || (kind === 'parameter' && param) || (kind === 'param_instr' && param && instr) || (kind === 'level' && level);
  // Paramétrage effectif au niveau sélectionné (héritage du plus général au plus spécifique)
  const effective = useMemo(() => {
    const lv = L.levels.get(level);
    const match = (r: Row) => kind === 'level' && lv ? (!r.control_level_id || r.control_level_id === lv.id) && (!r.parameter_id || r.parameter_id === lv.parameter_id) && (!r.instrument_id || r.instrument_id === lv.instrument_id) && (!r.method_id || r.method_id === lv.method_id)
      : r.control_level_id === key.control_level_id && r.parameter_id === key.parameter_id && r.instrument_id === key.instrument_id && r.method_id === key.method_id
        || (!r.control_level_id && !r.parameter_id && !r.instrument_id && !r.method_id);
    const layers = (rows ?? []).filter(match).sort((a, b) => spec(a) - spec(b));
    return resolveRuleSettings(...layers.map((r) => [{ code: r.rule_code, ...(r.enabled !== null && { enabled: r.enabled }), ...(r.severity && { severity: r.severity }), ...(r.within_level !== null && { withinLevel: r.within_level }), ...(r.within_run !== null && { withinRun: r.within_run }), ...(r.across_levels_runs !== null && { acrossLevelsRuns: r.across_levels_runs }) }]));
  }, [rows, kind, key.control_level_id, key.parameter_id, key.instrument_id, key.method_id, level, L.levels]);
  const settings = draft ?? effective;
  const own = (rows ?? []).filter((r) => r.control_level_id === key.control_level_id && r.parameter_id === key.parameter_id && r.instrument_id === key.instrument_id && r.method_id === key.method_id);
  const set = (code: RuleCode, p: Partial<RuleSetting>) => setDraft(settings.map((s) => (s.code === code ? { ...s, ...p, ...(code === 'R_4s' ? { withinRun: true, withinLevel: false, acrossLevelsRuns: false } : {}) } : s)));
  const save = async () => {
    const body = settings.map((s) => ({ rule_code: s.code, ...key, enabled: s.enabled, severity: s.severity, within_level: s.withinLevel, within_run: s.withinRun, across_levels_runs: s.acrossLevelsRuns, updated_at: new Date().toISOString() }));
    const { error } = await supabaseBrowser().from('rule_configurations').upsert(body, { onConflict: 'rule_code,method_id,instrument_id,parameter_id,control_level_id' });
    setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: 'Configuration enregistrée (tracée dans le journal d’audit).' }); setDraft(null); void reload();
  };
  const reset = async () => {
    const { error } = await supabaseBrowser().from('rule_configurations').delete().in('id', own.map((r) => r.id));
    setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: 'Ce périmètre hérite de nouveau de la configuration plus générale.' }); setDraft(null); void reload();
  };
  const canEdit = can('config.manage', kind === 'level' ? L.instruments.get(L.levels.get(level)?.instrument_id ?? '')?.unit_id : kind === 'instrument' || kind === 'param_instr' ? L.instruments.get(instr)?.unit_id : kind === 'parameter' ? L.parameters.get(param)?.unit_id : null);
  return <div className="grid gap-4">
    <Notice>Les règles sont résolues du plus général au plus spécifique : laboratoire → méthode → automate → paramètre → paramètre × automate → niveau. R₄s est toujours appliquée intra-série uniquement. Par défaut 1₂s est un avertissement. Choisir les règles selon le nombre de niveaux (N = 2 : 2₂s, 4₁s, 10ₓ ; N = 3 : 2/3₂s, 3₁s, 6ₓ, 9ₓ) et la performance Sigma de la méthode.</Notice>
    <Card><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Field label="Périmètre"><Select value={kind} onChange={(e) => { setKind(e.target.value as ScopeKind); setDraft(null); }}><option value="global">Laboratoire (défaut)</option><option value="method">Méthode</option><option value="instrument">Automate</option><option value="parameter">Paramètre</option><option value="param_instr">Paramètre × automate</option><option value="level">Niveau</option></Select></Field>
      {kind === 'method' && <Field label="Méthode"><Select value={method} onChange={(e) => { setMethod(e.target.value); setDraft(null); }}><option value="">—</option>{ref.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>}
      {['instrument', 'param_instr'].includes(kind) && <Field label="Automate"><Select value={instr} onChange={(e) => { setInstr(e.target.value); setDraft(null); }}><option value="">—</option>{ref.instruments.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select></Field>}
      {['parameter', 'param_instr'].includes(kind) && <Field label="Paramètre"><Select value={param} onChange={(e) => { setParam(e.target.value); setDraft(null); }}><option value="">—</option>{ref.parameters.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
      {kind === 'level' && <Field label="Niveau" className="lg:col-span-2"><Select value={level} onChange={(e) => { setLevel(e.target.value); setDraft(null); }}><option value="">—</option>{ref.levels.filter((l) => l.kind === 'quantitative').map((l) => <option key={l.id} value={l.id}>{L.levelLabel(l.id)} — {L.instruments.get(l.instrument_id)?.name}</option>)}</Select></Field>}
    </CardBody></Card>
    {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    {ready && <Card>
      <CardHeader title="Règles applicables" description={own.length ? <Badge tone="info">Configuration propre à ce périmètre</Badge> : <Badge>Hérité</Badge>}
        actions={canEdit && <>{own.length > 0 && <Button size="sm" variant="secondary" onClick={reset}><RotateCcw />Hériter</Button>}<Button size="sm" onClick={save} disabled={!draft}><Save />Enregistrer</Button></>} />
      <Table><thead><tr><th>Règle</th><th>Définition</th><th>Active</th><th>Gravité</th><th>Intra-niveau (inter-séries)</th><th>Intra-série (inter-niveaux)</th><th>Inter-niveaux inter-séries</th></tr></thead>
        <tbody>{RULE_CODES.map((c) => { const s = settings.find((x) => x.code === c)!; const d = DEFAULT_RULE_SETTINGS.find((x) => x.code === c)!; const dis = !canEdit;
          const box = (k: 'withinLevel' | 'withinRun' | 'acrossLevelsRuns', na: boolean) => na ? <span className="text-muted text-xs">n/a</span> : <input type="checkbox" disabled={dis || !s.enabled} checked={s[k]} onChange={(e) => set(c, { [k]: e.target.checked })} />;
          return <tr key={c}><td className="font-semibold">{RULE_DEFINITIONS[c].label}{!RULE_DEFINITIONS[c].westgard && <Badge className="ml-1" tone="info">complémentaire</Badge>}</td><td className="text-muted max-w-sm text-xs">{RULE_DEFINITIONS[c].description}</td>
            <td><input type="checkbox" disabled={dis} checked={s.enabled} onChange={(e) => set(c, { enabled: e.target.checked })} aria-label={`Activer ${c}`} /></td>
            <td><Select className="h-8 w-36" disabled={dis || !s.enabled} value={s.severity} onChange={(e) => set(c, { severity: e.target.value as 'warning' | 'reject' })}><option value="warning">Avertissement</option><option value="reject">Rejet</option></Select>{s.severity !== d.severity && <div className="text-xs text-amber-700">défaut : {d.severity === 'reject' ? 'rejet' : 'avertissement'}</div>}</td>
            <td>{box('withinLevel', ['1_2s', '1_3s', 'R_4s'].includes(c))}</td><td>{box('withinRun', ['1_2s', '1_3s', '7T'].includes(c))}</td><td>{box('acrossLevelsRuns', ['1_2s', '1_3s', 'R_4s', '2_2s', '2of3_2s'].includes(c) && c !== '2_2s' ? true : ['1_2s', '1_3s', 'R_4s'].includes(c))}</td></tr>; })}</tbody></Table>
    </Card>}
  </div>;
}
