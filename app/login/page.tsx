'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Button, Field, Input, Notice } from '@/components/ui';
import { Logo } from '@/components/shell/logo';
import { IS_DEMO } from '@/lib/env';

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get('next') || '/';
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ tone: 'bad' | 'ok' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sb = supabaseBrowser();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      if (mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await sb.rpc('log_connection', { p_event: 'sign_in', p_user_agent: navigator.userAgent });
        router.replace(next.startsWith('/') ? next : '/'); router.refresh();
      } else if (mode === 'signup') {
        if (password.length < 10) throw new Error('Le mot de passe doit comporter au moins 10 caractères.');
        const { error } = await sb.auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: `${location.origin}/auth/callback` } });
        if (error) throw error;
        setMsg({ tone: 'ok', text: 'Demande enregistrée. Confirmez votre adresse e-mail ; le compte sera activé après validation par l’administrateur.' });
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/login/nouveau-mot-de-passe` });
        if (error) throw error;
        setMsg({ tone: 'ok', text: 'Si un compte existe pour cette adresse, un lien de réinitialisation a été envoyé.' });
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      setMsg({ tone: 'bad', text: /invalid login/i.test(m) ? 'Identifiants incorrects.' : /rate/i.test(m) ? 'Trop de tentatives : patientez avant de réessayer.' : m });
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      {mode === 'signup' && <Field label="Nom et prénom" required><Input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></Field>}
      <Field label="Adresse e-mail" required><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></Field>
      {mode !== 'reset' && <Field label="Mot de passe" required><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'signup' ? 10 : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></Field>}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Button type="submit" size="lg" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <KeyRound />}{mode === 'login' ? 'Se connecter' : mode === 'signup' ? 'Demander un compte' : 'Envoyer le lien'}</Button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        {mode !== 'login' ? <button type="button" className="text-medical hover:underline" onClick={() => { setMode('login'); setMsg(null); }}>Retour à la connexion</button>
          : <><button type="button" className="text-medical hover:underline" onClick={() => { setMode('signup'); setMsg(null); }}>Demander un compte</button>
              <button type="button" className="text-medical hover:underline" onClick={() => { setMode('reset'); setMsg(null); }}>Mot de passe oublié</button></>}
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-night p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3"><Logo className="size-11" /><div><div className="text-lg font-semibold">CLBT Quality Control</div><div className="text-sm text-blue-200/80">CLBT-QC</div></div></div>
        <div>
          <h1 className="max-w-lg text-4xl font-semibold leading-tight">Maîtriser la qualité,<br />garantir la fiabilité.</h1>
          <p className="mt-4 max-w-md text-blue-100/80">Plateforme de gestion des contrôles qualité internes du Laboratoire Central de Biologie et de Toxicologie — Biochimie, Hématologie, Sérologie-Immunologie, Toxicologie.</p>
          <svg viewBox="0 0 400 120" className="mt-10 w-full max-w-lg opacity-80" aria-hidden>
            {[20, 40, 60, 80, 100].map((y, i) => <line key={y} x1="0" x2="400" y1={y} y2={y} stroke={i === 2 ? '#93C5FD' : i % 2 ? '#F59E0B' : '#DC2626'} strokeDasharray={i === 2 ? '' : '4 4'} strokeOpacity=".5" />)}
            <polyline fill="none" stroke="#fff" strokeWidth="2" points="0,62 30,55 60,66 90,58 120,61 150,52 180,64 210,57 240,70 270,60 300,48 330,63 360,59 400,61" />
          </svg>
        </div>
        <div className="text-sm text-blue-200/70">EHS Ali Aït Idir · Alger — Démarche ISO 15189:2022</div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><Logo className="size-10" /><div><div className="font-semibold">CLBT Quality Control</div><div className="text-muted text-xs">Maîtriser la qualité, garantir la fiabilité.</div></div></div>
          <h2 className="text-2xl font-semibold">Connexion</h2>
          <p className="text-muted mb-6 mt-1 flex items-center gap-1.5 text-sm"><ShieldCheck className="size-4 text-ok" />Accès réservé au personnel habilité</p>
          {IS_DEMO && <Notice tone="warn" className="mb-4">Environnement de démonstration — données fictives.</Notice>}
          <Suspense><LoginForm /></Suspense>
        </div>
      </div>
    </div>
  );
}
