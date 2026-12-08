'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Bell, ChevronLeft, ChevronRight, LogOut, Menu, Moon, Sun, Wifi, WifiOff, X } from 'lucide-react';
import { NAV, MOBILE_NAV } from './nav';
import { useApp } from '@/components/providers';
import { useLiveQuery, useOnline } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';
import { IS_DEMO } from '@/lib/env';
import { ROLE_LABEL } from '@/lib/types';
import { cn } from '@/lib/utils';
import { InstallPrompt } from '@/components/pwa/install-prompt';
import { Logo } from './logo';

export function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.classList.contains('dark')); }, []);
  const toggle = () => {
    const next = !dark; setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('clbt-theme', next ? 'dark' : 'light'); } catch { /* préférence d'affichage seulement */ }
  };
  return { dark, toggle };
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, can, refError } = useApp();
  const path = usePathname();
  const router = useRouter();
  const online = useOnline();
  const { dark, toggle } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const items = NAV.filter((n) => !n.perm || can(n.perm));
  const { data: alertCount } = useLiveQuery(async () => {
    const { count } = await supabaseBrowser().from('alerts').select('id', { count: 'exact', head: true }).in('status', ['new', 'acknowledged', 'in_progress']);
    return count ?? 0;
  }, [], { tables: ['alerts'], intervalMs: 120000 });
  useEffect(() => { setDrawer(false); }, [path]);
  useEffect(() => { try { setCollapsed(localStorage.getItem('clbt-sidebar') === '1'); } catch { /* */ } }, []);
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  const signOut = async () => {
    const sb = supabaseBrowser();
    await sb.rpc('log_connection', { p_event: 'sign_out', p_user_agent: navigator.userAgent });
    await sb.auth.signOut();
    router.replace('/login');
  };
  const groups = [...new Set(items.map((i) => i.group))];
  const navList = (compact: boolean) => groups.map((g) => (
    <div key={g} className="mb-3">
      {!compact && <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-blue-200/60">{g}</div>}
      {items.filter((i) => i.group === g).map((i) => (
        <Link key={i.href} href={i.href} title={i.label} aria-current={active(i.href) ? 'page' : undefined}
          className={cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-blue-50/85 transition hover:bg-white/10', active(i.href) && 'bg-white/15 font-medium text-white', compact && 'justify-center px-2')}>
          <i.icon className="size-[18px] shrink-0" />{!compact && <span className="truncate">{i.label}</span>}
          {!compact && i.href === '/alertes' && !!alertCount && <span className="ml-auto rounded-full bg-bad px-1.5 text-xs text-white">{alertCount}</span>}
        </Link>
      ))}
    </div>
  ));

  return (
    <div className="min-h-dvh">
      {IS_DEMO && <div className="no-print sticky top-0 z-40 bg-amber-500 px-4 py-1 text-center text-xs font-semibold text-night">ENVIRONNEMENT DE DÉMONSTRATION — DONNÉES FICTIVES — NE PAS UTILISER POUR LA VALIDATION DE RÉSULTATS</div>}
      {/* Barre latérale (ordinateur, tablette) */}
      <aside className={cn('no-print fixed inset-y-0 left-0 z-30 hidden flex-col bg-night text-white transition-all md:flex', collapsed ? 'w-[72px]' : 'w-64', IS_DEMO && 'top-6')}>
        <div className={cn('flex h-16 items-center gap-3 border-b border-white/10 px-4', collapsed && 'justify-center px-2')}>
          <Logo className="size-9 shrink-0" />
          {!collapsed && <div className="leading-tight"><div className="font-semibold">CLBT-QC</div><div className="text-[11px] text-blue-200/70">Quality Control</div></div>}
        </div>
        <nav className="flex-1 overflow-y-auto p-3" aria-label="Navigation principale">{navList(collapsed)}</nav>
        <button onClick={() => { const c = !collapsed; setCollapsed(c); try { localStorage.setItem('clbt-sidebar', c ? '1' : '0'); } catch { /* */ } }}
          className="flex items-center justify-center gap-2 border-t border-white/10 p-3 text-xs text-blue-100/70 hover:bg-white/5" aria-label={collapsed ? 'Déplier le menu' : 'Replier le menu'}>
          {collapsed ? <ChevronRight className="size-4" /> : <><ChevronLeft className="size-4" />Replier</>}
        </button>
      </aside>

      {/* Tiroir mobile */}
      {drawer && (
        <div className="no-print fixed inset-0 z-50 bg-night/60 md:hidden" onClick={() => setDrawer(false)}>
          <aside className="h-full w-72 overflow-y-auto bg-night p-3 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between px-2"><div className="flex items-center gap-2"><Logo className="size-8" /><b>CLBT-QC</b></div>
              <button onClick={() => setDrawer(false)} aria-label="Fermer le menu" className="rounded p-2 hover:bg-white/10"><X className="size-5" /></button></div>
            {navList(false)}
          </aside>
        </div>
      )}

      <div data-shell-content className={cn('transition-all', collapsed ? 'md:pl-[72px]' : 'md:pl-64')}>
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-app px-3 backdrop-blur md:h-16 md:px-6" style={{ background: 'color-mix(in srgb, var(--surface) 88%, transparent)', top: IS_DEMO ? 24 : 0 }}>
          <button className="rounded-lg p-2 hover:bg-sky md:hidden dark:hover:bg-white/10" onClick={() => setDrawer(true)} aria-label="Ouvrir le menu"><Menu className="size-5" /></button>
          <Logo className="size-7 md:hidden" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold md:text-base">Laboratoire Central de Biologie et de Toxicologie</div>
            <div className="text-muted hidden truncate text-xs sm:block">EHS Ali Aït Idir · Maîtriser la qualité, garantir la fiabilité.</div>
          </div>
          <span className={cn('hidden items-center gap-1 rounded-full px-2 py-1 text-xs sm:inline-flex', online ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' : 'bg-red-100 text-red-800')} role="status">
            {online ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}{online ? 'Connecté' : 'Hors ligne — enregistrement impossible'}
          </span>
          {!online && <WifiOff className="size-5 text-bad sm:hidden" aria-label="Hors ligne" />}
          <Link href="/alertes" className="relative rounded-lg p-2 hover:bg-sky dark:hover:bg-white/10" aria-label={`${alertCount ?? 0} alertes actives`}>
            <Bell className="size-5" />{!!alertCount && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-bad px-1 text-center text-[11px] font-semibold text-white">{alertCount}</span>}
          </Link>
          <button onClick={toggle} className="rounded-lg p-2 hover:bg-sky dark:hover:bg-white/10" aria-label={dark ? 'Mode clair' : 'Mode sombre'}>{dark ? <Sun className="size-5" /> : <Moon className="size-5" />}</button>
          <div className="hidden text-right text-xs leading-tight lg:block"><div className="font-medium">{session.full_name || session.email}</div><div className="text-muted">{ROLE_LABEL[session.role_code] ?? session.role_code}</div></div>
          <button onClick={signOut} className="rounded-lg p-2 hover:bg-sky dark:hover:bg-white/10" aria-label="Se déconnecter" title="Se déconnecter"><LogOut className="size-5" /></button>
        </header>
        <InstallPrompt />
        <main className="mx-auto max-w-[1800px] px-3 pb-28 pt-4 md:px-6 md:pb-10 md:pt-6">
          {refError && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">Connexion à la base impossible : {refError}. Aucune donnée de démonstration n’est substituée.</div>}
          {children}
        </main>
      </div>

      {/* Navigation inférieure (smartphone) */}
      <nav className="no-print safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-app md:hidden" style={{ background: 'var(--surface)' }} aria-label="Navigation mobile">
        {NAV.filter((n) => MOBILE_NAV.includes(n.href) && (!n.perm || can(n.perm))).map((i) => (
          <Link key={i.href} href={i.href} className={cn('relative flex flex-col items-center gap-0.5 py-2 text-[11px]', active(i.href) ? 'text-medical' : 'text-muted')}>
            <i.icon className="size-5" />{i.short ?? i.label}
            {i.href === '/alertes' && !!alertCount && <span className="absolute right-4 top-1 rounded-full bg-bad px-1 text-[10px] text-white">{alertCount}</span>}
          </Link>
        ))}
        <button onClick={() => setDrawer(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted"><Menu className="size-5" />Plus</button>
      </nav>
    </div>
  );
}
