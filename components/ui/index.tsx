'use client';
/* Composants d'interface au style shadcn/ui (code intégré au dépôt, sans dépendance au registre en ligne). */
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-medical text-white hover:bg-blue-700 shadow-sm',
        secondary: 'surface hover:bg-sky dark:hover:bg-white/10',
        ghost: 'hover:bg-sky dark:hover:bg-white/10',
        danger: 'bg-bad text-white hover:bg-red-700',
        success: 'bg-ok text-white hover:bg-green-700',
        outline: 'border border-medical text-medical hover:bg-sky dark:hover:bg-white/10',
      },
      size: { default: 'h-10 px-4', sm: 'h-8 px-3 text-xs', lg: 'h-11 px-6', icon: 'h-9 w-9' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>>(
  ({ className, variant, size, type = 'button', ...p }, ref) => <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...p} />,
);
Button.displayName = 'Button';

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('surface rounded-xl shadow-sm', className)} {...p} />;
}
export function CardHeader({ title, description, actions, icon }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-app px-5 py-4">
      <div className="flex items-start gap-3">
        {icon && <div className="mt-0.5 rounded-lg bg-sky p-2 text-medical dark:bg-white/10">{icon}</div>}
        <div><h2 className="text-base font-semibold">{title}</h2>{description && <p className="text-muted mt-0.5 text-sm">{description}</p>}</div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
export const CardBody = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => <div className={cn('p-5', className)} {...p} />;

const field = 'h-10 w-full rounded-lg border border-app px-3 text-sm shadow-sm outline-none transition focus:border-medical focus:ring-2 focus:ring-medical/20 disabled:opacity-60';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(field, className)} {...p} />);
Input.displayName = 'Input';
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => <select ref={ref} className={cn(field, 'pr-8', className)} {...p} />);
Select.displayName = 'Select';
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(field, 'h-auto min-h-20 py-2', className)} {...p} />);
Textarea.displayName = 'Textarea';

export function Field({ label, hint, children, className, required }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <label className={cn('grid gap-1.5 text-sm', className)}>
      <span className="font-medium">{label}{required && <span className="text-bad"> *</span>}</span>
      {children}
      {hint && <span className="text-muted text-xs">{hint}</span>}
    </label>
  );
}

const badge = cva('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', {
  variants: {
    tone: {
      neutral: 'bg-mist text-night dark:bg-white/10 dark:text-slate-200',
      ok: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
      warn: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
      bad: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
      info: 'bg-sky text-medical dark:bg-blue-900/40 dark:text-blue-300',
      missing: 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
    },
  },
  defaultVariants: { tone: 'neutral' },
});
export const Badge = ({ tone, className, ...p }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) => <span className={cn(badge({ tone }), className)} {...p} />;

export function Notice({ tone = 'info', children, className }: { tone?: 'info' | 'warn' | 'bad' | 'ok'; children: ReactNode; className?: string }) {
  const c = { info: 'border-blue-200 bg-sky text-night dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-100', warn: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100', bad: 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100', ok: 'border-green-200 bg-green-50 text-green-900 dark:border-green-900 dark:bg-green-950/40 dark:text-green-100' }[tone];
  return <div role={tone === 'bad' ? 'alert' : 'status'} className={cn('rounded-lg border px-4 py-3 text-sm', c, className)}>{children}</div>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/50 p-0 sm:items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true">
      <div className={cn('surface max-h-[92vh] w-full overflow-auto rounded-t-2xl shadow-xl sm:rounded-2xl', wide ? 'sm:max-w-6xl' : 'sm:max-w-2xl')} onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-app px-5 py-3" style={{ background: 'var(--surface)' }}>
          <h3 className="font-semibold">{title}</h3>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fermer"><X /></Button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Table({ className, ...p }: HTMLAttributes<HTMLTableElement>) {
  return <div className="w-full overflow-x-auto"><table className={cn('w-full border-collapse text-sm [&_td]:border-b [&_td]:border-app [&_td]:px-3 [&_td]:py-2 [&_th]:border-b [&_th]:border-app [&_th]:bg-surface-2 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted', className)} {...p} /></div>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-lg bg-mist p-1 dark:bg-white/5">
      {items.map((i) => (
        <button key={i.value} role="tab" aria-selected={value === i.value} onClick={() => onChange(i.value)}
          className={cn('rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition', value === i.value ? 'surface shadow-sm text-medical' : 'text-muted hover:text-[var(--text)]')}>{i.label}</button>
      ))}
    </div>
  );
}

export function Stat({ label, value, hint, tone = 'neutral', icon, href }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'info'; icon?: ReactNode; href?: string }) {
  const color = { neutral: 'text-[var(--text)]', ok: 'text-ok', warn: 'text-amber-600', bad: 'text-bad', info: 'text-medical' }[tone];
  const inner = (
    <Card className="h-full p-4 transition hover:shadow-md">
      <div className="text-muted flex items-center justify-between text-xs font-medium uppercase tracking-wide">{label}{icon}</div>
      <div className={cn('mt-2 text-3xl font-semibold tabular', color)}>{value}</div>
      {hint && <div className="text-muted mt-1 text-xs">{hint}</div>}
    </Card>
  );
  return href ? <a href={href} className="block focus-visible:rounded-xl">{inner}</a> : inner;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="text-muted rounded-lg border border-dashed border-app p-8 text-center text-sm">{children}</div>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{description && <p className="text-muted mt-1 text-sm">{description}</p>}</div>
      {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
