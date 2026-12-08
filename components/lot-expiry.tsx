'use client';
import { Badge } from '@/components/ui';
import type { ControlLot } from '@/lib/types';
import { fmtDate } from '@/lib/utils';

export function lotLimit(l: ControlLot): Date {
  const exp = new Date(l.expiry_date);
  if (l.opened_on && l.open_stability_days) { const o = new Date(new Date(l.opened_on).getTime() + l.open_stability_days * 86400000); return o < exp ? o : exp; }
  return exp;
}
export function LotExpiry({ lot }: { lot: ControlLot }) {
  const lim = lotLimit(lot); const days = Math.ceil((lim.getTime() - Date.now()) / 86400000);
  return <span className="whitespace-nowrap">{fmtDate(lim)} {days < 0 ? <Badge tone="bad">✕ périmé</Badge> : days <= 30 ? <Badge tone="warn">▲ {days} j</Badge> : <Badge tone="ok">{days} j</Badge>}</span>;
}

