'use client';
import { useState } from 'react';
import { PageHeader, Tabs } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { EntityTable } from '@/components/entity-table';
import type { ControlLot, ControlMaterial, ReagentLot } from '@/lib/types';
import { LotExpiry } from '@/components/lot-expiry';

const KIND = [{ value: 'quantitative', label: 'Quantitatif' }, { value: 'qualitative', label: 'Qualitatif' }, { value: 'semi_quantitative', label: 'Semi-quantitatif' }];
export default function LotsPage() {
  const { ref, can, reloadRef } = useApp();
  const L = useLookups();
  const [tab, setTab] = useState<'control' | 'materials' | 'reagents'>('control');
  const edit = can('config.manage');
  const mfr = ref.manufacturers.map((m) => ({ value: m.id, label: m.name }));
  return (
    <div>
      <PageHeader title="Gestion des lots" description="Matériaux et lots de contrôle, lots de réactifs. Statut « évaluation » : nouveau lot passé en parallèle (période de chevauchement) sans être attendu dans les séries." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: 'control', label: 'Lots de contrôle' }, { value: 'materials', label: 'Matériaux de contrôle' }, { value: 'reagents', label: 'Lots de réactifs' }]} /></div>
      {tab === 'control' && <EntityTable<ControlLot> title="Lots de contrôle" table="control_lots" rows={ref.lots} canEdit={edit} onChanged={reloadRef} columns={[
        { key: 'material_id', label: 'Matériau', type: 'select', required: true, options: ref.materials.map((m) => ({ value: m.id, label: `${m.name}${m.reference ? ' · ' + m.reference : ''}` })) },
        { key: 'lot_number', label: 'N° de lot', required: true },
        { key: 'manufactured_on', label: 'Fabrication', type: 'date' },
        { key: 'expiry_date', label: 'Péremption', type: 'date', required: true },
        { key: 'opened_on', label: 'Ouverture', type: 'date' },
        { key: 'open_stability_days', label: 'Stabilité après ouverture (j)', type: 'number' },
        { key: 'status', label: 'Statut', type: 'select', required: true, default: 'active', options: [{ value: 'active', label: 'Actif' }, { value: 'evaluation', label: 'En évaluation (chevauchement)' }, { value: 'quarantine', label: 'Quarantaine' }, { value: 'retired', label: 'Retiré' }] },
      ]} computed={[{ label: 'Limite d’utilisation', render: (r) => <LotExpiry lot={r} /> }]} />}
      {tab === 'materials' && <EntityTable<ControlMaterial> title="Matériaux de contrôle" table="control_materials" rows={ref.materials} canEdit={edit} onChanged={reloadRef} columns={[
        { key: 'name', label: 'Nom', required: true }, { key: 'reference', label: 'Référence' }, { key: 'manufacturer_id', label: 'Fabricant', type: 'select', options: mfr },
        { key: 'kind', label: 'Type', type: 'select', options: KIND, default: 'quantitative', required: true }, { key: 'matrix', label: 'Matrice' }, { key: 'active', label: 'Actif', type: 'bool' },
      ]} />}
      {tab === 'reagents' && <EntityTable<ReagentLot> title="Lots de réactifs" table="reagent_lots" rows={ref.reagentLots} canEdit={edit} onChanged={reloadRef} columns={[
        { key: 'reagent_name', label: 'Réactif', required: true }, { key: 'reference', label: 'Référence' }, { key: 'lot_number', label: 'N° de lot', required: true },
        { key: 'instrument_id', label: 'Automate', type: 'select', options: ref.instruments.map((i) => ({ value: i.id, label: i.name })) },
        { key: 'parameter_id', label: 'Paramètre', type: 'select', options: ref.parameters.map((p) => ({ value: p.id, label: `${p.name} (${L.units.get(p.unit_id)?.code})` })) },
        { key: 'manufacturer_id', label: 'Fabricant', type: 'select', options: mfr, hideInTable: true },
        { key: 'received_on', label: 'Réception', type: 'date', hideInTable: true }, { key: 'opened_on', label: 'Ouverture', type: 'date' }, { key: 'expiry_date', label: 'Péremption', type: 'date' }, { key: 'active', label: 'Actif', type: 'bool' },
      ]} />}
    </div>
  );
}
