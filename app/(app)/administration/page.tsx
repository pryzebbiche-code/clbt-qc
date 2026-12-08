'use client';
import { useState } from 'react';
import { PageHeader, Tabs } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { EntityTable } from '@/components/entity-table';
import type { ControlLevel, Instrument, Manufacturer, Method, Parameter, Unit } from '@/lib/types';
import { TargetsPanel } from './targets';
import { RulesPanel } from './rules';
import { ObjectivesPanel } from './objectives';

const KIND = [{ value: 'quantitative', label: 'Quantitatif' }, { value: 'qualitative', label: 'Qualitatif' }, { value: 'semi_quantitative', label: 'Semi-quantitatif' }];
type Tab = 'units' | 'instruments' | 'manufacturers' | 'methods' | 'parameters' | 'levels' | 'targets' | 'objectives' | 'rules';

export default function AdminPage() {
  const { ref, can, reloadRef } = useApp();
  const L = useLookups();
  const [tab, setTab] = useState<Tab>('levels');
  const edit = can('config.manage');
  const units = ref.units.map((u) => ({ value: u.id, label: u.name }));
  return (
    <div>
      <PageHeader title="Administration" description="Configuration dynamique du laboratoire, sans intervention dans le code. Aucun élément n’est supprimé : les éléments obsolètes sont désactivés." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[
        { value: 'levels', label: 'Niveaux de contrôle' }, { value: 'targets', label: 'Valeurs cibles' }, { value: 'objectives', label: 'Objectifs analytiques' }, { value: 'rules', label: 'Règles' },
        { value: 'parameters', label: 'Paramètres' }, { value: 'instruments', label: 'Automates' }, { value: 'methods', label: 'Méthodes' }, { value: 'manufacturers', label: 'Fabricants' }, { value: 'units', label: 'Unités' }]} /></div>
      {tab === 'units' && <EntityTable<Unit> title="Unités" table="laboratory_units" rows={ref.units} canEdit={can('settings.manage')} onChanged={reloadRef} columns={[
        { key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Nom', required: true }, { key: 'color', label: 'Couleur (#RRGGBB)' }, { key: 'sort_order', label: 'Ordre', type: 'number', default: 0 }, { key: 'active', label: 'Active', type: 'bool' }]} />}
      {tab === 'instruments' && <EntityTable<Instrument> title="Automates" table="instruments" rows={ref.instruments} canEdit={edit} onChanged={reloadRef} columns={[
        { key: 'unit_id', label: 'Unité', type: 'select', options: units, required: true }, { key: 'name', label: 'Nom', required: true }, { key: 'model', label: 'Modèle' },
        { key: 'manufacturer_id', label: 'Fabricant', type: 'select', options: ref.manufacturers.map((m) => ({ value: m.id, label: m.name })) }, { key: 'serial_number', label: 'N° de série' }, { key: 'location', label: 'Emplacement' }, { key: 'active', label: 'Actif', type: 'bool' }]} />}
      {tab === 'manufacturers' && <EntityTable<Manufacturer> title="Fabricants" table="manufacturers" rows={ref.manufacturers} canEdit={edit} onChanged={reloadRef} columns={[{ key: 'name', label: 'Nom', required: true }, { key: 'country', label: 'Pays' }, { key: 'active', label: 'Actif', type: 'bool' }]} />}
      {tab === 'methods' && <EntityTable<Method> title="Méthodes analytiques" table="analytical_methods" rows={ref.methods} canEdit={edit} onChanged={reloadRef} columns={[{ key: 'name', label: 'Nom', required: true }, { key: 'principle', label: 'Principe' }, { key: 'kind', label: 'Type', type: 'select', options: KIND, required: true, default: 'quantitative' }, { key: 'active', label: 'Active', type: 'bool' }]} />}
      {tab === 'parameters' && <EntityTable<Parameter> title="Paramètres analytiques" table="parameters" rows={ref.parameters} canEdit={edit} onChanged={reloadRef} columns={[
        { key: 'unit_id', label: 'Unité', type: 'select', options: units, required: true }, { key: 'name', label: 'Nom', required: true }, { key: 'code', label: 'Code' }, { key: 'measure_unit', label: 'Unité de mesure' },
        { key: 'decimals', label: 'Décimales', type: 'number', default: 2 }, { key: 'kind', label: 'Type', type: 'select', options: KIND, required: true, default: 'quantitative' }, { key: 'sort_order', label: 'Ordre', type: 'number', default: 0 }, { key: 'active', label: 'Actif', type: 'bool' }]} />}
      {tab === 'levels' && <EntityTable<ControlLevel> title="Niveaux de contrôle" description="Un niveau = paramètre × automate × méthode × lot de contrôle. Chaque niveau dispose de ses propres cibles, règles et statistiques." table="control_levels" rows={ref.levels} canEdit={edit} onChanged={reloadRef}
        computed={[{ label: 'Cible en vigueur', render: (l) => { const t = L.currentTarget(l.id); return l.kind !== 'quantitative' ? '—' : t ? `${t.mean} ± ${t.sd} (v${t.version})` : <span className="text-bad">aucune</span>; } }]}
        columns={[
          { key: 'parameter_id', label: 'Paramètre', type: 'select', required: true, options: ref.parameters.map((p) => ({ value: p.id, label: `${p.name} (${L.units.get(p.unit_id)?.code})` })) },
          { key: 'instrument_id', label: 'Automate', type: 'select', required: true, options: ref.instruments.map((i) => ({ value: i.id, label: i.name })) },
          { key: 'method_id', label: 'Méthode', type: 'select', options: ref.methods.map((m) => ({ value: m.id, label: m.name })), hideInTable: true },
          { key: 'control_lot_id', label: 'Lot de contrôle', type: 'select', required: true, options: ref.lots.map((l) => ({ value: l.id, label: `${L.materials.get(l.material_id)?.name} · ${l.lot_number}` })) },
          { key: 'level_code', label: 'Code (L1, L2…)', required: true }, { key: 'level_name', label: 'Libellé (bas, normal, pathologique, positif…)' },
          { key: 'level_order', label: 'Ordre', type: 'number', default: 1, hideInTable: true }, { key: 'measure_unit', label: 'Unité de mesure' },
          { key: 'kind', label: 'Type', type: 'select', options: KIND, required: true, default: 'quantitative' },
          { key: 'expected_result', label: 'Résultat attendu (qualitatif)', type: 'select', options: [{ value: 'positive', label: 'Positif' }, { value: 'negative', label: 'Négatif' }, { value: 'near_cutoff', label: 'Proche du seuil' }], hideInTable: true },
          { key: 'frequency', label: 'Fréquence', type: 'select', required: true, default: 'daily', options: [{ value: 'per_run', label: 'Chaque série' }, { value: 'daily', label: 'Quotidienne' }, { value: 'weekly', label: 'Hebdomadaire' }, { value: 'on_demand', label: 'À la demande' }] },
          { key: 'expected_per_day', label: 'Contrôles / jour', type: 'number', default: 1, hideInTable: true }, { key: 'notes', label: 'Notes', type: 'textarea', hideInTable: true }, { key: 'active', label: 'Actif', type: 'bool' },
        ]} />}
      {tab === 'targets' && <TargetsPanel />}
      {tab === 'objectives' && <ObjectivesPanel />}
      {tab === 'rules' && <RulesPanel />}
    </div>
  );
}
