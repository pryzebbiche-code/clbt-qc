'use client';
import { useEffect, useState } from 'react';
import { Bell, Save, Smartphone } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, Notice, PageHeader, Select } from '@/components/ui';
import { useApp } from '@/components/providers';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useTheme } from '@/components/shell/app-shell';

const SETTINGS: { key: string; label: string; type: 'text' | 'number'; hint?: string }[] = [
  { key: 'lab.name', label: 'Nom du laboratoire', type: 'text' }, { key: 'lab.institution', label: 'Établissement', type: 'text' }, { key: 'lab.head', label: 'Chef de service', type: 'text' },
  { key: 'lab.slogan', label: 'Slogan', type: 'text' }, { key: 'lab.logo_url', label: 'URL du logo (rapports)', type: 'text', hint: 'Fichier placé dans /public ou URL HTTPS' },
  { key: 'alerts.lot_expiry_days', label: 'Alerte de péremption (jours)', type: 'number' }, { key: 'alerts.shift_window', label: 'Fenêtre de décalage (n résultats)', type: 'number' },
  { key: 'alerts.shift_mean_z', label: 'Seuil de décalage (|Z moyen|)', type: 'number' }, { key: 'alerts.cv_window', label: 'Fenêtre de calcul du CV (n)', type: 'number' },
  { key: 'alerts.nc_open_days', label: 'NC non clôturée après (jours)', type: 'number' }, { key: 'audit.retention_years', label: 'Conservation des données d’audit (années)', type: 'number', hint: 'Politique documentaire ; la purge n’est jamais automatique' },
];

export default function SettingsPage() {
  const { ref, can, reloadRef, session } = useApp();
  const { dark, toggle } = useTheme();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [prefs, setPrefs] = useState({ in_app: true, email: false, push: false, min_severity: 'warning' });
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [notif, setNotif] = useState<string>('');
  useEffect(() => { setVals(Object.fromEntries(SETTINGS.map((s) => [s.key, ref.settings[s.key] === undefined ? '' : String(ref.settings[s.key])]))); }, [ref.settings]);
  useEffect(() => { void supabaseBrowser().from('notification_preferences').select('*').eq('user_id', session.id).maybeSingle().then(({ data }) => data && setPrefs(data)); setNotif(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'); }, [session.id]);
  const saveLab = async () => {
    const rows = SETTINGS.map((s) => ({ key: s.key, value: s.type === 'number' ? Number(vals[s.key]) : vals[s.key], updated_by: session.id, updated_at: new Date().toISOString() }));
    if (rows.some((r) => typeof r.value === 'number' && !Number.isFinite(r.value))) return setMsg({ tone: 'bad', text: 'Valeur numérique invalide.' });
    const { error } = await supabaseBrowser().from('laboratory_settings').upsert(rows);
    setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: 'Paramètres enregistrés.' }); void reloadRef();
  };
  const savePrefs = async () => {
    const { error } = await supabaseBrowser().from('notification_preferences').upsert({ user_id: session.id, in_app: prefs.in_app, email: prefs.email, push: prefs.push, min_severity: prefs.min_severity, updated_at: new Date().toISOString() });
    setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: 'Préférences enregistrées.' });
  };
  return (
    <div className="grid gap-4">
      <PageHeader title="Paramètres généraux" />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Card><CardHeader title="Affichage" /><CardBody className="flex items-center gap-3"><span className="text-sm">Thème : {dark ? 'sombre' : 'clair'}</span><Button variant="secondary" onClick={toggle}>Basculer</Button></CardBody></Card>
      <Card><CardHeader icon={<Bell className="size-5" />} title="Mes notifications" description="Les alertes sont toujours visibles dans l’application ; l’envoi par e-mail et push nécessite la configuration décrite dans PROJECT_STATUS.md." />
        <CardBody className="grid gap-3 sm:grid-cols-4">
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={prefs.in_app} onChange={(e) => setPrefs({ ...prefs, in_app: e.target.checked })} />Dans l’application</label>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={prefs.email} onChange={(e) => setPrefs({ ...prefs, email: e.target.checked })} />E-mail (préférence enregistrée)</label>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={prefs.push} onChange={(e) => setPrefs({ ...prefs, push: e.target.checked })} />Push (préférence enregistrée)</label>
          <Field label="Gravité minimale"><Select value={prefs.min_severity} onChange={(e) => setPrefs({ ...prefs, min_severity: e.target.value })}><option value="info">Information</option><option value="warning">Avertissement</option><option value="critical">Critique</option></Select></Field>
          <div className="text-muted text-xs sm:col-span-3">Autorisation de notification du navigateur : <b>{notif === 'granted' ? 'accordée' : notif === 'denied' ? 'refusée' : notif === 'unsupported' ? 'non prise en charge' : 'non demandée'}</b>. L’envoi effectif des notifications push n’est pas encore activé dans cette version.</div>
          <div className="flex justify-end"><Button onClick={savePrefs}><Save />Enregistrer</Button></div>
        </CardBody></Card>
      <Card><CardHeader icon={<Smartphone className="size-5" />} title="Installer l’application" />
        <CardBody className="grid gap-2 text-sm">
          <p><b>Android (Chrome)</b> : menu ⋮ › « Installer l’application » (ou le bouton « Installer » proposé en haut de page).</p>
          <p><b>iPhone / iPad (Safari)</b> : bouton Partager › « Sur l’écran d’accueil ».</p>
          <p><b>Windows / Mac (Chrome, Edge)</b> : icône d’installation dans la barre d’adresse.</p>
          <p className="text-muted">Une connexion Internet est nécessaire pour consulter et enregistrer les contrôles : aucune donnée de laboratoire n’est stockée hors ligne sur l’appareil.</p>
        </CardBody></Card>
      {can('settings.manage') && <Card><CardHeader title="Identité du laboratoire et seuils d’alerte" /><CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SETTINGS.map((s) => <Field key={s.key} label={s.label} hint={s.hint}><Input inputMode={s.type === 'number' ? 'decimal' : undefined} value={vals[s.key] ?? ''} onChange={(e) => setVals({ ...vals, [s.key]: e.target.value })} /></Field>)}
        <div className="flex items-end justify-end lg:col-span-3"><Button onClick={saveLab}><Save />Enregistrer</Button></div>
        {can('settings.manage') && <div className="lg:col-span-3"><Button variant="secondary" onClick={async () => { const { data, error } = await supabaseBrowser().rpc('generate_scheduled_alerts', {}); setMsg(error ? { tone: 'bad', text: error.message } : { tone: 'ok', text: `${data} alerte(s) planifiée(s) générée(s).` }); }}>Exécuter maintenant la génération des alertes planifiées</Button></div>}
      </CardBody></Card>}
    </div>
  );
}
