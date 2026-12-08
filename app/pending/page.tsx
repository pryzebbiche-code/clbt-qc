import { redirect } from 'next/navigation';
import { getSessionProfile } from '@/lib/supabase/server';
import { Logo } from '@/components/shell/logo';
import { SignOutButton } from './sign-out';

export const dynamic = 'force-dynamic';
export default async function Pending() {
  const s = await getSessionProfile();
  if (!s) redirect('/login');
  if (s.status === 'active') redirect('/');
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="surface max-w-md rounded-2xl p-8 text-center">
        <Logo className="mx-auto size-12" />
        <h1 className="mt-4 text-xl font-semibold">{s.status === 'disabled' ? 'Compte désactivé' : 'Compte en attente de validation'}</h1>
        <p className="text-muted mt-2 text-sm">{s.status === 'disabled' ? 'Ce compte a été désactivé par l’administrateur.' : 'Votre demande a bien été enregistrée. Un administrateur doit valider votre compte et vos autorisations avant tout accès aux données.'}</p>
        <p className="text-muted mt-1 text-sm">{s.email}</p>
        <div className="mt-6"><SignOutButton /></div>
      </div>
    </div>
  );
}
