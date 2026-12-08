'use client';
import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui';

interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

/** Bouton d'installation (Chrome/Edge/Android) et instructions iOS. */
export function InstallPrompt() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
    let dismissed = false; try { dismissed = localStorage.getItem('clbt-install-dismissed') === '1'; } catch { /* */ }
    if (standalone || dismissed) return;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIos(isIos); if (isIos) setHidden(false);
    const h = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); setHidden(false); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  if (hidden) return null;
  const close = () => { setHidden(true); try { localStorage.setItem('clbt-install-dismissed', '1'); } catch { /* */ } };
  return (
    <div className="no-print mx-3 mt-3 flex items-center gap-3 rounded-xl border border-blue-200 bg-sky px-4 py-3 text-sm text-night md:mx-6 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-100">
      <Smartphone className="size-5 shrink-0 text-medical" />
      <div className="flex-1">{ios ? <>Installer CLBT-QC : touchez <b>Partager</b> puis <b>« Sur l’écran d’accueil »</b> dans Safari.</> : <>Installer CLBT-QC comme application sur cet appareil.</>}</div>
      {evt && <Button size="sm" onClick={async () => { await evt.prompt(); await evt.userChoice; setEvt(null); setHidden(true); }}><Download />Installer</Button>}
      <button onClick={close} aria-label="Masquer" className="rounded p-1 hover:bg-white/60 dark:hover:bg-white/10"><X className="size-4" /></button>
    </div>
  );
}
