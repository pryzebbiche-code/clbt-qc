// Génère les icônes PWA à partir du logo SVG (npm run icons).
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'fs';
const logo = (pad = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${64 + 2 * pad} ${64 + 2 * pad}">
<rect x="${-pad}" y="${-pad}" width="${64 + 2 * pad}" height="${64 + 2 * pad}" fill="#102A43"/>
<rect width="64" height="64" rx="${pad ? 0 : 14}" fill="#2563EB"/>
<path d="M24 12h16M27 12v14L15 48a5 5 0 0 0 4.4 7.4h25.2A5 5 0 0 0 49 48L37 26V12" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
<polyline points="20,45 26,39 31,43 37,34 44,38" fill="none" stroke="#EAF2FF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/favicon.svg', logo().replace(/<rect x="0" y="0"[^>]*\/>\n?/, ''));
for (const [name, size, pad] of [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['icon-maskable-512.png', 512, 10], ['apple-touch-icon.png', 180, 6]]) {
  await sharp(Buffer.from(logo(pad))).resize(size, size).png().toFile(`public/icons/${name}`);
}
console.log('Icônes générées.');
