import { Ban, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { TicketStatus, WinLabel } from '../types';

interface StatusBadgeProps {
  status: TicketStatus;
  paid?: boolean;
  winLabel?: WinLabel;
}

export function StatusBadge({ status, paid, winLabel }: StatusBadgeProps) {
  if (status === 'WINNING') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {winLabel ?? 'WINNING'}
        </span>
        {paid && (
          <span className="text-xs font-medium text-emerald-700">Paid</span>
        )}
      </span>
    );
  }

  if (status === 'Losing') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 whitespace-nowrap shrink-0">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        LOST
      </span>
    );
  }

  if (status === 'Voided') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">
        <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Voided
      </span>
    );
  }

  if (status === 'Partially Voided') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 whitespace-nowrap shrink-0">
        <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Partially Voided
      </span>
    );
  }

  if (status === 'Active') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 whitespace-nowrap shrink-0">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Active
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 whitespace-nowrap shrink-0">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Pending
    </span>
  );
}
