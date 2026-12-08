'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Button, Field, Input, Notice } from '@/components/ui';

export default function NewPassword() {
  const [p1, setP1] = useState(''); const [p2, setP2] = useState(''); const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (p1.length < 10) return setMsg('Au moins 10 caractères.');
    if (p1 !== p2) return setMsg('Les deux saisies diffèrent.');
    const { error } = await supabaseBrowser().auth.updateUser({ password: p1 });
    if (error) return setMsg(error.message);
    router.replace('/');
  };
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={save} className="surface grid w-full max-w-sm gap-4 rounded-2xl p-6">
        <h1 className="text-xl font-semibold">Nouveau mot de passe</h1>
        <Field label="Nouveau mot de passe"><Input type="password" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirmation"><Input type="password" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" /></Field>
        {msg && <Notice tone="bad">{msg}</Notice>}
        <Button type="submit">Enregistrer</Button>
      </form>
    </div>
  );
}
