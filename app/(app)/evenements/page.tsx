'use client';
import { useState } from 'react';
import { PageHeader, Tabs } from '@/components/ui';
import { useApp } from '@/components/providers';
import { EntityTable } from '@/components/entity-table';
import { useLiveQuery, fetchAll } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { CalibrationEvent, MaintenanceEvent } from '@/lib/types';

export default function EventsPage() {
  const { ref, can, session } = useApp();
  const [tab, setTab] = useState<'maintenance' | 'calibration'>('maintenance');
  const instr = ref.instruments.map((i) => ({ value: i.id, label: i.name }));
  const m = useLiveQuery(() => fetchAll<MaintenanceEvent>((a, b) => supabaseBrowser().from('maintenance_events').select('*').order('created_at', { ascending: false }).range(a, b) as never), []);
  const c = useLiveQuery(() => fetchAll<CalibrationEvent>((a, b) => supabaseBrowser().from('calibration_events').select('*').order('performed_at', { ascending: false }).range(a, b) as never), []);
  return (
    <div>
      <PageHeader title="Événements techniques" description="Maintenances et calibrations : affichés sur les cartes de Levey-Jennings (marqueurs bleus M et C) ; les maintenances programmées génèrent des alertes." />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ value: 'maintenance', label: 'Maintenances' }, { value: 'calibration', label: 'Calibrations' }]} /></div>
      {tab === 'maintenance' ? <EntityTable<MaintenanceEvent> title="Maintenances" table="maintenance_events" rows={m.data ?? []} canEdit={can('events.manage')} onChanged={() => void m.reload()}
        toPayload={(p) => ({ ...p, created_by: session.id, performed_by: p.status === 'done' ? session.id : null })} columns={[
          { key: 'instrument_id', label: 'Automate', type: 'select', options: instr, required: true },
          { key: 'kind', label: 'Type', type: 'select', required: true, default: 'preventive', options: [{ value: 'preventive', label: 'Préventive' }, { value: 'curative', label: 'Curative' }, { value: 'scheduled', label: 'Programmée' }, { value: 'other', label: 'Autre' }] },
          { key: 'title', label: 'Intitulé', required: true },
          { key: 'status', label: 'Statut', type: 'select', required: true, default: 'done', options: [{ value: 'scheduled', label: 'Programmée' }, { value: 'done', label: 'Réalisée' }, { value: 'cancelled', label: 'Annulée' }] },
          { key: 'scheduled_for', label: 'Prévue le', type: 'datetime' }, { key: 'performed_at', label: 'Réalisée le', type: 'datetime' },
          { key: 'description', label: 'Description', type: 'textarea', hideInTable: true },
        ]} />
        : <EntityTable<CalibrationEvent> title="Calibrations" table="calibration_events" rows={c.data ?? []} canEdit={can('events.manage')} onChanged={() => void c.reload()}
          toPayload={(p) => ({ ...p, created_by: session.id, performed_by: session.id })} columns={[
            { key: 'instrument_id', label: 'Automate', type: 'select', options: instr, required: true },
            { key: 'parameter_id', label: 'Paramètre (vide = tous)', type: 'select', options: ref.parameters.map((p) => ({ value: p.id, label: p.name })) },
            { key: 'reagent_lot_id', label: 'Lot de réactif', type: 'select', options: ref.reagentLots.map((r) => ({ value: r.id, label: `${r.reagent_name} · ${r.lot_number}` })) },
            { key: 'performed_at', label: 'Date', type: 'datetime', required: true },
            { key: 'outcome', label: 'Résultat', type: 'select', required: true, default: 'accepted', options: [{ value: 'accepted', label: 'Acceptée' }, { value: 'rejected', label: 'Rejetée' }] },
            { key: 'comment', label: 'Commentaire', type: 'textarea' },
          ]} />}
    </div>
  );
}
