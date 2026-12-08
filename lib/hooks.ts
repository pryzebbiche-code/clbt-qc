'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PostgrestError } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase/client';

/** Récupère toutes les lignes d'une requête paginée (au-delà de la limite de 1000 lignes de PostgREST). */
export async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>, max = 50000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Charge des données, se rafraîchit sur événement temps réel Supabase et, en secours, par intervalle. */
export function useLiveQuery<T>(loader: () => Promise<T>, deps: unknown[], opts: { tables?: string[]; intervalMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const ref = useRef(loader); ref.current = loader;
  const reload = useCallback(async () => {
    setLoading(true);
    try { setData(await ref.current()); setError(null); setUpdatedAt(new Date()); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); }, deps);
  useEffect(() => {
    const tables = opts.tables ?? [];
    if (!tables.length) return;
    const sb = supabaseBrowser();
    let t: ReturnType<typeof setTimeout> | null = null;
    const ch = sb.channel(`live-${tables.join('-')}-${Math.random().toString(36).slice(2)}`);
    tables.forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => { if (t) clearTimeout(t); t = setTimeout(() => void reload(), 800); }));
    ch.subscribe();
    return () => { if (t) clearTimeout(t); void sb.removeChannel(ch); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.tables?.join(',')]);
  useEffect(() => {
    if (!opts.intervalMs) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, opts.intervalMs);
    return () => clearInterval(id);
  }, [opts.intervalMs, reload]);
  return { data, error, loading, reload, updatedAt };
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}
