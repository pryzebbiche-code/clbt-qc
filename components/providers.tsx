'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { fetchAll } from '@/lib/hooks';
import type { ControlLevel, ControlLot, ControlMaterial, ControlTarget, Instrument, Manufacturer, Method, Parameter, Profile, ReagentLot, TargetVersion, Unit } from '@/lib/types';

export interface SessionInfo { id: string; email: string | null; full_name: string | null; role_code: string; status: string; permissions: string[]; units: string[] }
const GLOBAL_ROLES = ['super_admin', 'chef_service', 'auditeur'];

interface Ctx {
  session: SessionInfo;
  /** Contrôle d'affichage uniquement ; l'autorisation réelle est vérifiée par le serveur et par RLS. */
  can: (perm: string, unitId?: string | null) => boolean;
  ref: RefData; refLoading: boolean; refError: string | null; reloadRef: () => Promise<void>;
}
export interface RefData {
  units: Unit[]; instruments: Instrument[]; parameters: Parameter[]; methods: Method[]; manufacturers: Manufacturer[]; materials: ControlMaterial[];
  lots: ControlLot[]; levels: ControlLevel[]; targets: TargetVersion[]; objectives: ControlTarget[]; reagentLots: ReagentLot[]; profiles: Profile[];
  settings: Record<string, unknown>;
}
const empty: RefData = { units: [], instruments: [], parameters: [], methods: [], manufacturers: [], materials: [], lots: [], levels: [], targets: [], objectives: [], reagentLots: [], profiles: [], settings: {} };
const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ session, children }: { session: SessionInfo; children: ReactNode }) {
  const [ref, setRef] = useState<RefData>(empty);
  const [refLoading, setLoading] = useState(true);
  const [refError, setError] = useState<string | null>(null);
  const reloadRef = useCallback(async () => {
    const sb = supabaseBrowser();
    setLoading(true);
    try {
      const q = <T,>(t: string, order = 'name') => fetchAll<T>((a, b) => sb.from(t).select('*').order(order).range(a, b) as never);
      const [units, instruments, parameters, methods, manufacturers, materials, lots, levels, targets, objectives, reagentLots, profiles, settingsRows] = await Promise.all([
        q<Unit>('laboratory_units', 'sort_order'), q<Instrument>('instruments'), q<Parameter>('parameters', 'sort_order'), q<Method>('analytical_methods'),
        q<Manufacturer>('manufacturers'), q<ControlMaterial>('control_materials'), q<ControlLot>('control_lots', 'expiry_date'), q<ControlLevel>('control_levels', 'level_order'),
        q<TargetVersion>('target_versions', 'effective_from'), q<ControlTarget>('control_targets', 'control_level_id'), q<ReagentLot>('reagent_lots', 'lot_number'),
        q<Profile>('profiles', 'full_name'), q<{ key: string; value: unknown }>('laboratory_settings', 'key'),
      ]);
      setRef({ units, instruments, parameters, methods, manufacturers, materials, lots, levels, targets, objectives, reagentLots, profiles,
        settings: Object.fromEntries(settingsRows.map((s) => [s.key, s.value])) });
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reloadRef(); }, [reloadRef]);
  const can = useCallback((perm: string, unitId?: string | null) => {
    if (!session.permissions.includes(perm)) return false;
    if (!unitId || GLOBAL_ROLES.includes(session.role_code)) return true;
    return session.units.includes(unitId);
  }, [session]);
  const value = useMemo(() => ({ session, can, ref, refLoading, refError, reloadRef }), [session, can, ref, refLoading, refError, reloadRef]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp hors AppProvider');
  return c;
}

/** Libellés et index pratiques dérivés des référentiels. */
export function useLookups() {
  const { ref } = useApp();
  return useMemo(() => {
    const m = <T extends { id: string }>(a: T[]) => new Map(a.map((x) => [x.id, x]));
    const units = m(ref.units), instruments = m(ref.instruments), parameters = m(ref.parameters), levels = m(ref.levels), lots = m(ref.lots), materials = m(ref.materials), profiles = m(ref.profiles), methods = m(ref.methods);
    const currentTarget = (levelId: string, at: Date = new Date()) => ref.targets
      .filter((t) => t.control_level_id === levelId && t.status === 'approved' && Date.parse(t.effective_from) <= at.getTime() && (!t.effective_to || Date.parse(t.effective_to) > at.getTime()))
      .sort((a, b) => Date.parse(b.effective_from) - Date.parse(a.effective_from) || b.version - a.version)[0];
    const levelLabel = (id: string) => { const l = levels.get(id); if (!l) return '—'; return `${parameters.get(l.parameter_id)?.name ?? '?'} ${l.level_name && l.level_name !== l.level_code ? `${l.level_code} (${l.level_name})` : l.level_code}`; };
    const userName = (id: string | null | undefined) => (id ? profiles.get(id)?.full_name || profiles.get(id)?.email || 'Utilisateur' : '—');
    return { units, instruments, parameters, levels, lots, materials, profiles, methods, currentTarget, levelLabel, userName };
  }, [ref]);
}
