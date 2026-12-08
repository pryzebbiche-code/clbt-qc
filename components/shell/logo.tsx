/** Logo CLBT-QC : fiole stylisée et tracé de carte de contrôle. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="CLBT-QC">
      <rect width="64" height="64" rx="14" fill="#2563EB" />
      <path d="M24 12h16M27 12v14L15 48a5 5 0 0 0 4.4 7.4h25.2A5 5 0 0 0 49 48L37 26V12" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="20,45 26,39 31,43 37,34 44,38" fill="none" stroke="#EAF2FF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
