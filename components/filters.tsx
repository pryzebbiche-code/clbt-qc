'use client';
import { useMemo } from 'react';
import { Field, Input, Select } from '@/components/ui';
import { useApp } from '@/components/providers';
import { PERIODS } from '@/lib/qc/series';

export interface Scope { unitId: string; instrumentId: string; parameterId: string; days: number; customFrom: string; customTo: string }
export const defaultScope: Scope = { unitId: '', instrumentId: '', parameterId: '', days: 30, customFrom: '', customTo: '' };

export function periodRange(s: Pick<Scope, 'days' | 'customFrom' | 'customTo'>): { from: Date; to: Date } {
  if (s.days === 0 && s.customFrom) {
    const from = new Date(s.customFrom + 'T00:00:00'); const to = s.customTo ? new Date(s.customTo + 'T23:59:59') : new Date();
    return { from, to };
  }
  const to = new Date(); return { from: new Date(to.getTime() - s.days * 86400000), to };
}

export function PeriodSelect({ value, onChange, custom }: { value: Scope; onChange: (s: Scope) => void; custom?: boolean }) {
  return (
    <>
      <Field label="Période">
        <Select value={value.days} onChange={(e) => onChange({ ...value, days: Number(e.target.value) })}>
          {PERIODS.map((d) => <option key={d} value={d}>{d} jours</option>)}
          {custom !== false && <option value={0}>Personnalisée</option>}
        </Select>
      </Field>
      {value.days === 0 && <>
        <Field label="Du"><Input type="date" value={value.customFrom} onChange={(e) => onChange({ ...value, customFrom: e.target.value })} /></Field>
        <Field label="Au"><Input type="date" value={value.customTo} onChange={(e) => onChange({ ...value, customTo: e.target.value })} /></Field>
      </>}
    </>
  );
}

/** Sélecteurs en cascade unité → automate → paramètre. */
export function ScopeFilters({ value, onChange, showParameter = true, showPeriod = true, requireInstrument }: { value: Scope; onChange: (s: Scope) => void; showParameter?: boolean; showPeriod?: boolean; requireInstrument?: boolean }) {
  const { ref } = useApp();
  const instruments = useMemo(() => ref.instruments.filter((i) => i.active && (!value.unitId || i.unit_id === value.unitId)), [ref.instruments, value.unitId]);
  const parameters = useMemo(() => {
    const withLevels = new Set(ref.levels.filter((l) => !value.instrumentId || l.instrument_id === value.instrumentId).map((l) => l.parameter_id));
    return ref.parameters.filter((p) => p.active && (!value.unitId || p.unit_id === value.unitId) && withLevels.has(p.id));
  }, [ref.parameters, ref.levels, value.unitId, value.instrumentId]);
  return (
    <>
      <Field label="Unité">
        <Select value={value.unitId} onChange={(e) => onChange({ ...value, unitId: e.target.value, instrumentId: '', parameterId: '' })}>
          <option value="">Toutes les unités</option>{ref.units.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </Select>
      </Field>
      <Field label="Automate">
        <Select value={value.instrumentId} onChange={(e) => onChange({ ...value, instrumentId: e.target.value, parameterId: '' })}>
          <option value="">{requireInstrument ? 'Sélectionner…' : 'Tous les automates'}</option>{instruments.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </Select>
      </Field>
      {showParameter && (
        <Field label="Paramètre">
          <Select value={value.parameterId} onChange={(e) => onChange({ ...value, parameterId: e.target.value })}>
            <option value="">Tous les paramètres</option>{parameters.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      )}
      {showPeriod && <PeriodSelect value={value} onChange={onChange} />}
    </>
  );
}
