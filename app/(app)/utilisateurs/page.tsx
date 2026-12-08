'use client';
import { useState } from 'react';
import { Ban, CheckCircle2, KeyRound, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Empty, Field, Modal, Notice, PageHeader, Select, Table, Tabs } from '@/components/ui';
import { useApp, useLookups } from '@/components/providers';
import { useLiveQuery } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { ROLE_LABEL, type Profile } from '@/lib/types';
import { fmtDate } from '@/lib/utils';

interface Perm { id: string; user_id: string; permission_code: string; unit_id: string | null; instrument_id: string | null; effect: 'grant' | 'deny' }

export default function UsersPage() {
  const { ref, session, reloadRef } = useApp();
  const [filter, setFilter] = useState<'pending' | 'active' | 'disabled' | 'all'>('pending');
  const [edit, setEdit] = useState<Profile | null>(null);
  const { data, reload } = useLiveQuery(async () => {
    const sb = supabaseBrowser();
    const [p, u] = await Promise.all([sb.from('profiles').select('*').order('created_at', { ascending: false }), sb.from('user_units').select('*')]);
    return { profiles: (p.data ?? []) as Profile[], units: (u.data ?? []) as { user_id: string; unit_id: string }[] };
  }, []);
  const list = (data?.profiles ?? []).filter((p) => filter === 'all' || p.status === filter);
  const pending = (data?.profiles ?? []).filter((p) => p.status === 'pending').length;
  return (
    <div>
      <PageHeader title="Gestion des utilisateurs" description="Validation préalable des comptes, rôles, périmètre par unité, autorisations par fonctionnalité et par automate. Les droits sont appliqués par PostgreSQL (RLS)." />
      {pending > 0 && <Notice tone="warn" className="mb-4">{pending} compte(s) en attente de validation.</Notice>}
      <div className="mb-4"><Tabs value={filter} onChange={setFilter} items={[{ value: 'pending', label: `En attente (${pending})` }, { value: 'active', label: 'Actifs' }, { value: 'disabled', label: 'Désactivés' }, { value: 'all', label: 'Tous' }]} /></div>
      {!list.length ? <Empty>Aucun compte.</Empty> : <Card><Table><thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Unités</th><th>Statut</th><th>Créé le</th><th /></tr></thead><tbody>
        {list.map((p) => <tr key={p.id}><td className="font-medium">{p.full_name || '—'}</td><td>{p.email}</td><td>{ROLE_LABEL[p.role_code] ?? p.role_code}</td>
          <td className="text-xs">{['super_admin', 'chef_service', 'auditeur'].includes(p.role_code) ? 'Toutes (rôle global)' : (data?.units ?? []).filter((u) => u.user_id === p.id).map((u) => ref.units.find((x) => x.id === u.unit_id)?.code).join(', ') || <span className="text-bad">aucune</span>}</td>
          <td><Badge tone={p.status === 'active' ? 'ok' : p.status === 'pending' ? 'warn' : 'missing'}>{p.status === 'active' ? 'Actif' : p.status === 'pending' ? 'En attente' : 'Désactivé'}</Badge></td><td>{fmtDate(p.created_at)}</td>
          <td><Button size="sm" variant="secondary" onClick={() => setEdit(p)}>Gérer</Button></td></tr>)}
      </tbody></Table></Card>}
      {edit && <UserEditor profile={edit} self={edit.id === session.id} userUnits={(data?.units ?? []).filter((u) => u.user_id === edit.id).map((u) => u.unit_id)} onClose={() => { setEdit(null); void reload(); void reloadRef(); }} />}
    </div>
  );
}

function UserEditor({ profile, self, userUnits, onClose }: { profile: Profile; self: boolean; userUnits: string[]; onClose: () => void }) {
  const { ref, session } = useApp();
  const L = useLookups();
  const [role, setRole] = useState(profile.role_code); const [units, setUnits] = useState<string[]>(userUnits);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [np, setNp] = useState({ permission_code: '', unit_id: '', instrument_id: '', effect: 'grant' });
  const sb = supabaseBrowser();
  const perms = useLiveQuery(async () => ((await sb.from('user_permissions').select('*').eq('user_id', profile.id)).data ?? []) as Perm[], [profile.id]);
  const permList = useLiveQuery(async () => (await sb.from('permissions').select('code,label').order('category')).data ?? [], []);
  const saveRoleUnits = async (activate?: boolean) => {
    setMsg(null);
    const patch: Record<string, unknown> = { role_code: role };
    if (activate) Object.assign(patch, { status: 'active', approved_by: session.id, approved_at: new Date().toISOString() });
    const { error } = await sb.from('profiles').update(patch).eq('id', profile.id);
    if (error) return setMsg({ tone: 'bad', text: error.message });
    const toAdd = units.filter((u) => !userUnits.includes(u)), toDel = userUnits.filter((u) => !units.includes(u));
    if (toAdd.length) { const r = await sb.from('user_units').insert(toAdd.map((unit_id) => ({ user_id: profile.id, unit_id }))); if (r.error) return setMsg({ tone: 'bad', text: r.error.message }); }
    if (toDel.length) { const r = await sb.from('user_units').delete().eq('user_id', profile.id).in('unit_id', toDel); if (r.error) return setMsg({ tone: 'bad', text: r.error.message }); }
    setMsg({ tone: 'ok', text: activate ? 'Compte validé et activé.' : 'Modifications enregistrées.' });
  };
  const adminAction = async (action: 'disable' | 'enable' | 'reset_password') => {
    const res = await fetch('/api/admin/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: profile.id, action }) });
    const j = await res.json().catch(() => ({}));
    setMsg(res.ok ? { tone: 'ok', text: action === 'reset_password' ? 'Lien de réinitialisation envoyé par e-mail.' : action === 'disable' ? 'Compte désactivé (connexion bloquée).' : 'Compte réactivé.' } : { tone: 'bad', text: j.error ?? 'Erreur' });
  };
  const needsUnits = !['super_admin', 'chef_service', 'auditeur'].includes(role);
  return (
    <Modal wide open onClose={onClose} title={`${profile.full_name || profile.email} — ${profile.email}`}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-3">
          <Field label="Rôle"><Select value={role} onChange={(e) => setRole(e.target.value)} disabled={self}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <div className="text-muted text-xs">{ref.units.length && needsUnits ? 'Rôle limité aux unités cochées :' : 'Rôle à portée globale (toutes les unités).'}</div>
          {needsUnits && <div className="grid grid-cols-2 gap-2">{ref.units.map((u) => <label key={u.id} className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={units.includes(u.id)} onChange={(e) => setUnits(e.target.checked ? [...units, u.id] : units.filter((x) => x !== u.id))} />{u.name}</label>)}</div>}
          {needsUnits && !units.length && <Notice tone="warn">Aucune unité : l’utilisateur ne verra aucune donnée.</Notice>}
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="flex flex-wrap gap-2">
            {profile.status === 'pending' && <Button variant="success" onClick={() => saveRoleUnits(true)}><CheckCircle2 />Valider et activer</Button>}
            <Button onClick={() => saveRoleUnits()}><Save />Enregistrer rôle et unités</Button>
            {!self && profile.status !== 'disabled' && <Button variant="danger" onClick={() => adminAction('disable')}><Ban />Désactiver</Button>}
            {!self && profile.status === 'disabled' && <Button variant="secondary" onClick={() => adminAction('enable')}>Réactiver</Button>}
            <Button variant="secondary" onClick={() => adminAction('reset_password')}><KeyRound />Réinitialiser le mot de passe</Button>
          </div>
          <Notice><ShieldCheck className="mr-1 inline size-4" />L’authentification multifacteur (TOTP) s’active dans Supabase Auth (Authentication › Multi-Factor) ; voir le guide d’administration.</Notice>
        </div>
        <div className="grid content-start gap-3">
          <h3 className="font-semibold">Autorisations spécifiques (octroi ou refus)</h3>
          <p className="text-muted text-xs">Priorité : refus explicite &gt; octroi explicite &gt; rôle. Limiter à une unité ou un automate si nécessaire.</p>
          <Table><thead><tr><th>Permission</th><th>Portée</th><th>Effet</th><th /></tr></thead><tbody>
            {(perms.data ?? []).map((p) => <tr key={p.id}><td>{p.permission_code}</td><td className="text-xs">{p.instrument_id ? L.instruments.get(p.instrument_id)?.name : p.unit_id ? L.units.get(p.unit_id)?.name : 'Global'}</td><td><Badge tone={p.effect === 'grant' ? 'ok' : 'bad'}>{p.effect === 'grant' ? 'Octroi' : 'Refus'}</Badge></td>
              <td><Button size="icon" variant="ghost" aria-label="Retirer" onClick={async () => { await sb.from('user_permissions').delete().eq('id', p.id); void perms.reload(); }}><Trash2 /></Button></td></tr>)}
          </tbody></Table>
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={np.permission_code} onChange={(e) => setNp({ ...np, permission_code: e.target.value })}><option value="">Permission…</option>{(permList.data as { code: string; label: string }[] ?? []).map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}</Select>
            <Select value={np.effect} onChange={(e) => setNp({ ...np, effect: e.target.value })}><option value="grant">Octroi</option><option value="deny">Refus</option></Select>
            <Select value={np.unit_id} onChange={(e) => setNp({ ...np, unit_id: e.target.value, instrument_id: '' })}><option value="">Toutes les unités</option>{ref.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
            <Select value={np.instrument_id} onChange={(e) => setNp({ ...np, instrument_id: e.target.value })}><option value="">Tous les automates</option>{ref.instruments.filter((i) => !np.unit_id || i.unit_id === np.unit_id).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>
            <Button size="sm" disabled={!np.permission_code} onClick={async () => {
              const { error } = await sb.from('user_permissions').insert({ user_id: profile.id, permission_code: np.permission_code, effect: np.effect, unit_id: np.unit_id || (np.instrument_id ? L.instruments.get(np.instrument_id)?.unit_id : null) || null, instrument_id: np.instrument_id || null, created_by: session.id });
              if (error) setMsg({ tone: 'bad', text: error.message }); else { setNp({ permission_code: '', unit_id: '', instrument_id: '', effect: 'grant' }); void perms.reload(); }
            }}><Plus />Ajouter</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
