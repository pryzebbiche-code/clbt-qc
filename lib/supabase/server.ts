import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';

/** Client serveur agissant avec la session de l'utilisateur (RLS appliquée). */
export async function supabaseServer(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* appel depuis un Server Component */ }
      },
    },
  });
}

/** Client privilégié (service_role). Serveur uniquement ; jamais exposé au navigateur. */
export function supabaseAdmin(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) throw new Error('SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.');
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface SessionProfile {
  id: string; email: string | null; full_name: string | null; role_code: string; status: string;
  permissions: string[]; units: string[];
}

/** Profil et permissions de l'utilisateur courant (null si non connecté). */
export async function getSessionProfile(): Promise<SessionProfile | null> {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data: p } = await sb.from('profiles').select('id,email,full_name,role_code,status').eq('id', user.id).maybeSingle();
  if (!p) return { id: user.id, email: user.email ?? null, full_name: null, role_code: 'technicien', status: 'pending', permissions: [], units: [] };
  const [{ data: rp }, { data: uu }, { data: up }] = await Promise.all([
    sb.from('role_permissions').select('permission_code').eq('role_code', p.role_code),
    sb.from('user_units').select('unit_id').eq('user_id', user.id),
    sb.from('user_permissions').select('permission_code,effect,unit_id,instrument_id').eq('user_id', user.id),
  ]);
  const perms = new Set((rp ?? []).map((r) => r.permission_code as string));
  for (const x of up ?? []) if (x.effect === 'grant') perms.add(x.permission_code as string);
  // Les refus globaux (sans unité/automate) retirent la permission de l'interface ; la base reste l'arbitre final.
  for (const x of up ?? []) if (x.effect === 'deny' && !x.unit_id && !x.instrument_id) perms.delete(x.permission_code as string);
  if (p.role_code === 'super_admin') ['results.view','results.enter','results.correct','runs.validate','config.manage','targets.approve','alerts.manage','nc.manage','nc.close','events.manage','reports.export','audit.read','users.manage','settings.manage'].forEach((x) => perms.add(x));
  return { ...p, permissions: [...perms], units: (uu ?? []).map((u) => u.unit_id as string) } as SessionProfile;
}
