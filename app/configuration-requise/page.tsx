export default function ConfigRequired() {
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="surface max-w-lg rounded-2xl p-8">
        <h1 className="text-xl font-semibold">Configuration Supabase requise</h1>
        <p className="text-muted mt-2 text-sm">Les variables <code>NEXT_PUBLIC_SUPABASE_URL</code> et <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> ne sont pas définies. L’application ne bascule jamais automatiquement en mode démonstration : renseignez ces variables (fichier <code>.env.local</code> ou paramètres du projet Vercel), puis redéployez.</p>
      </div>
    </div>
  );
}
