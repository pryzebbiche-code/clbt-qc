import { NextResponse } from 'next/server';
import { z } from 'zod';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';
import { prepareCommit, QcInputError } from '@/lib/qc/server-evaluate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Entry = z.object({
  control_level_id: z.uuid(),
  value: z.number().finite().nullable().optional(),
  qualitative_value: z.enum(['positive', 'negative', 'near_cutoff', 'invalid', 'not_done']).nullable().optional(),
  unit: z.string().max(40).nullable().optional(),
  reagent_lot_id: z.uuid().nullable().optional(),
  comment: z.string().max(1000).nullable().optional(),
  is_repeat: z.boolean().optional(),
  corrects_id: z.uuid().nullable().optional(),
  correction_reason: z.string().max(1000).nullable().optional(),
});
const Body = z.object({
  instrument_id: z.uuid(),
  run_code: z.string().trim().min(1).max(60),
  run_at: z.iso.datetime({ offset: true }),
  run_comment: z.string().max(1000).nullable().optional(),
  confirm_repeats: z.boolean().optional(),
  entries: z.array(Entry).min(1).max(500),
});

// Limitation de débit (best effort, par instance serverless) : 30 requêtes / minute / utilisateur.
const hits = new Map<string, number[]>();
function limited(uid: string) {
  const now = Date.now(); const w = (hits.get(uid) ?? []).filter((t) => now - t < 60000);
  w.push(now); hits.set(uid, w); return w.length > 30;
}

export async function POST(req: Request) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Session expirée : reconnectez-vous.' }, { status: 401 });
  if (limited(user.id)) return NextResponse.json({ error: 'Trop de requêtes, réessayer dans une minute.' }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Données invalides', details: parsed.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`) }, { status: 400 });
  if (Date.parse(parsed.data.run_at) > Date.now() + 10 * 60000) return NextResponse.json({ error: 'La date de série ne peut pas être dans le futur.' }, { status: 400 });
  try {
    const { payload, summary } = await prepareCommit(sb, parsed.data);
    const { data, error } = await supabaseAdmin().rpc('qc_commit', { p_actor: user.id, p_payload: payload });
    if (error) {
      const forbidden = error.code === '42501';
      return NextResponse.json({ error: error.message }, { status: forbidden ? 403 : 400 });
    }
    return NextResponse.json({ saved: true, commit: data, summary });
  } catch (e) {
    if (e instanceof QcInputError) return NextResponse.json({ error: e.message, details: e.details }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Erreur serveur : aucun résultat enregistré.' }, { status: 500 });
  }
}
