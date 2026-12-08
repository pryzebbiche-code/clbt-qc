import { Badge } from '@/components/ui';
import { RUN_STATUS_LABEL } from '@/lib/types';

export function EvalBadge({ status }: { status: string }) {
  switch (status) {
    case 'reject': return <Badge tone="bad">✕ Rejet</Badge>;
    case 'warning': return <Badge tone="warn">▲ Avertissement</Badge>;
    case 'ok': return <Badge tone="ok">● Conforme</Badge>;
    case 'qualitative_ok': return <Badge tone="ok">● Conforme (qualitatif)</Badge>;
    case 'qualitative_fail': return <Badge tone="bad">✕ Non conforme (qualitatif)</Badge>;
    case 'not_evaluated': return <Badge tone="missing">○ Non évalué</Badge>;
    default: return <Badge>{status}</Badge>;
  }
}
export function RunBadge({ status, decision }: { status: string; decision?: string | null }) {
  const tone = status === 'rejected' ? 'bad' : status === 'warning' ? 'warn' : status === 'conforming' ? 'ok' : status === 'incomplete' ? 'missing' : 'neutral';
  const sym = status === 'rejected' ? '✕' : status === 'warning' ? '▲' : status === 'conforming' ? '●' : '○';
  return <span className="inline-flex flex-wrap gap-1"><Badge tone={tone}>{sym} {RUN_STATUS_LABEL[status] ?? status}</Badge>{decision && <Badge tone={decision.startsWith('validated') ? 'ok' : decision === 'investigation' ? 'warn' : 'bad'}>{RUN_STATUS_LABEL[decision] ?? decision}</Badge>}</span>;
}
export function SeverityBadge({ severity }: { severity: string }) {
  return severity === 'critical' ? <Badge tone="bad">✕ Critique</Badge> : severity === 'warning' ? <Badge tone="warn">▲ Avertissement</Badge> : <Badge tone="info">ℹ Information</Badge>;
}
