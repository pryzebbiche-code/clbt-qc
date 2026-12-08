import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ServiceWorkerRegister } from '@/components/pwa/sw-register';

export const metadata: Metadata = {
  title: { default: 'CLBT Quality Control', template: '%s · CLBT-QC' },
  description: 'Gestion des contrôles qualité internes — Laboratoire Central de Biologie et de Toxicologie, EHS Ali Aït Idir.',
  applicationName: 'CLBT-QC',
  appleWebApp: { capable: true, title: 'CLBT-QC', statusBarStyle: 'black-translucent' },
  icons: { icon: [{ url: '/icons/favicon.svg', type: 'image/svg+xml' }, { url: '/icons/icon-192.png', sizes: '192x192' }], apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#102A43' }, { media: '(prefers-color-scheme: dark)', color: '#0B1726' }],
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
};

// Applique le thème avant l'affichage (évite le flash) — préférence d'affichage uniquement.
const themeScript = `try{var t=localStorage.getItem('clbt-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}<ServiceWorkerRegister /></body>
    </html>
  );
}
