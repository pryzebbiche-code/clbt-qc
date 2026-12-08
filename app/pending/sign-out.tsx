'use client';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Button } from '@/components/ui';
export function SignOutButton() {
  const r = useRouter();
  return <Button variant="secondary" onClick={async () => { await supabaseBrowser().auth.signOut(); r.replace('/login'); }}>Se déconnecter</Button>;
}
