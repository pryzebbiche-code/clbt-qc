import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getSessionProfile } from '@/lib/supabase/server';
import { AppProvider } from '@/components/providers';
import { AppShell } from '@/components/shell/app-shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSessionProfile();
  if (!session) redirect('/login');
  if (session.status !== 'active') redirect('/pending');
  return <AppProvider session={session}><AppShell>{children}</AppShell></AppProvider>;
}
