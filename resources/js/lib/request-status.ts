export const REQUEST_STATUSES = {
  awaiting_soa: { label: 'Awaiting SOA', tone: 'soa' },
  awaiting_voucher: { label: 'Awaiting voucher', tone: 'voucher' },
  vouchered: { label: 'Awaiting payment', tone: 'payment' },
  needs_revision: { label: 'Needs revision', tone: 'revision' },
  paid: { label: 'Paid', tone: 'paid' },
  cancelled: { label: 'Cancelled', tone: 'cancelled' },
} as const;

export function requestStatus(status: string, module?: string | null) {
  if (status === 'awaiting_soa' && module === 'internet-soa') return { ...REQUEST_STATUSES.awaiting_soa, label: 'Awaiting PR' };
  return REQUEST_STATUSES[status as keyof typeof REQUEST_STATUSES] ?? { label: status.replaceAll('_', ' '), tone: 'unknown' };
}

export function requestStatusLabel(status: string, module?: string | null) { return requestStatus(status, module).label; }
