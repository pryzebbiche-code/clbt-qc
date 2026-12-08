/** Variables d'environnement publiques. L'absence de configuration est une erreur explicite : jamais de bascule silencieuse en démonstration. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const APP_ENV = (process.env.NEXT_PUBLIC_APP_ENV ?? 'production') as 'production' | 'demo';
export const IS_DEMO = APP_ENV === 'demo';
export const isConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
