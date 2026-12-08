import { NextResponse } from 'next/server';
import { z } from 'zod';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const Body = z.object({ user_id: z.uuid(), action: z.enum(['disable', 'enable', 'reset_password']) });

/** Actions d'administration nécessitant la clé service_role (blocage de connexion, lien de réinitialisation). */
export async function POST(req: Request) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  const { data: allowed } = await sb.rpc('has_perm', { p_perm: 'users.manage' });
  if (!allowed) return NextResponse.json({ error: 'Action réservée aux administrateurs.' }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  const { user_id, action } = parsed.data;
  if (user_id === user.id && action === 'disable') return NextResponse.json({ error: 'Impossible de désactiver son propre compte.' }, { status: 400 });
  const admin = supabaseAdmin();
  if (action === 'reset_password') {
    const { data: target } = await admin.auth.admin.getUserById(user_id);
    if (!target.user?.email) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });
    const { error } = await admin.auth.resetPasswordForEmail(target.user.email, { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ''}/auth/callback?next=/login/nouveau-mot-de-passe` });
    return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
  }
  const { error } = await admin.auth.admin.updateUserById(user_id, { ban_duration: action === 'disable' ? '876000h' : 'none' });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  // Le statut applicatif est mis à jour avec la session de l'administrateur (tracé dans l'audit).
  const { error: e2 } = await sb.from('profiles').update({ status: action === 'disable' ? 'disabled' : 'active', disabled_at: action === 'disable' ? new Date().toISOString() : null }).eq('id', user_id);
  return e2 ? NextResponse.json({ error: e2.message }, { status: 400 }) : NextResponse.json({ ok: true });
}
