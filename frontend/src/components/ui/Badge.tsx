const TONES = {
  green: 'bg-emerald-100 text-emerald-900',
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-900',
  blue: 'bg-sky-100 text-sky-900',
  slate: 'bg-slate-200 text-slate-800',
} as const;

export function Badge({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

const STATUS_TONE = {
  placed: 'blue',
  shipped: 'amber',
  delivered: 'green',
  cancelled: 'slate',
  requested: 'amber',
  approved: 'blue',
  refunded: 'green',
  rejected: 'red',
} as const;

export function StatusBadge({ status }: { status: keyof typeof STATUS_TONE }) {
  return <Badge tone={STATUS_TONE[status]}>{status}</Badge>;
}
