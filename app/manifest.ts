import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'CLBT Quality Control', short_name: 'CLBT-QC',
    description: 'Contrôles qualité internes — Laboratoire Central de Biologie et de Toxicologie, EHS Ali Aït Idir',
    start_url: '/', scope: '/', display: 'standalone', display_override: ['standalone', 'fullscreen'], orientation: 'any',
    background_color: '#102A43', theme_color: '#102A43', lang: 'fr', categories: ['medical', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Saisie des contrôles', url: '/saisie', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Supervision', url: '/supervision', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Alertes', url: '/alertes', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
