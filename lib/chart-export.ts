'use client';
import { downloadBlob } from './utils';

function cloneSvg(container: HTMLElement): SVGSVGElement | null {
  const svg = container.querySelector('svg.recharts-surface') as SVGSVGElement | null;
  if (!svg) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const { width, height } = svg.getBoundingClientRect();
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width)); clone.setAttribute('height', String(height));
  // Résout les variables CSS pour un rendu autonome
  const cs = getComputedStyle(document.documentElement);
  clone.innerHTML = clone.innerHTML.replace(/var\((--[\w-]+)\)/g, (_, v) => cs.getPropertyValue(v).trim() || '#52667A');
  return clone;
}

export async function exportPng(container: HTMLElement, title: string, fileName: string) {
  const svg = cloneSvg(container); if (!svg) return;
  const w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height'));
  const scale = 2, header = 36;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }));
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = url; });
  const canvas = document.createElement('canvas'); canvas.width = w * scale; canvas.height = (h + header) * scale;
  const ctx = canvas.getContext('2d')!; ctx.scale(scale, scale);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h + header);
  ctx.fillStyle = '#102A43'; ctx.font = '600 14px Inter, Segoe UI, sans-serif'; ctx.fillText(title, 12, 22);
  ctx.drawImage(img, 0, header, w, h); URL.revokeObjectURL(url);
  canvas.toBlob((b) => b && downloadBlob(b, fileName), 'image/png');
}

/** Ouvre une page imprimable (Imprimer / Enregistrer en PDF) contenant la carte. */
export function printChart(container: HTMLElement, title: string, subtitle = '') {
  const svg = cloneSvg(container); if (!svg) return;
  const w = window.open('', '_blank', 'width=1100,height=800'); if (!w) return;
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Inter,Segoe UI,sans-serif;color:#102A43}h1{font-size:16px;margin:0}p{font-size:11px;color:#52667A;margin:4px 0 12px}svg{width:100%;height:auto}</style></head>
  <body><h1>${title}</h1><p>${subtitle} — Laboratoire Central de Biologie et de Toxicologie, EHS Ali Aït Idir — imprimé le ${new Date().toLocaleString('fr-FR')}</p>${new XMLSerializer().serializeToString(svg)}<script>onload=()=>{print()}</script></body></html>`);
  w.document.close();
}
