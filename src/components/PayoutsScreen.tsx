import { useMemo } from 'react';
import { Banknote, ArrowRight } from 'lucide-react';
import type { PayoutRecord } from '../types';
import { formatMoney } from '../storage';

interface PayoutsScreenProps {
  payouts: PayoutRecord[];
  onGoAdmin: () => void;
}

export function PayoutsScreen({ payouts, onGoAdmin }: PayoutsScreenProps) {
  const sortedPayouts = useMemo(
    () => [...payouts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [payouts],
  );

  const totalPaid = useMemo(
    () => payouts.reduce((sum, p) => sum + p.amountPaid, 0),
    [payouts],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Payouts
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Complete record of paid winning tickets.
        </p>
      </div>

      {/* Total Paid Summary */}
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-emerald-900">
              Total Amount Paid
            </p>
            <p className="mt-1 font-mono text-3xl font-bold text-emerald-900 tabular-nums sm:text-4xl">
              {formatMoney(totalPaid)}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-sm font-semibold text-emerald-900 tabular-nums">
              {payouts.length} {payouts.length === 1 ? 'payout' : 'payouts'} recorded
            </p>
            <p className="mt-0.5 text-xs text-emerald-800">
              Each winning ticket can only be paid once.
            </p>
          </div>
        </div>
      </section>

      {/* Payouts List */}
      {sortedPayouts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Banknote className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-base font-semibold text-slate-900">
            No payouts yet
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Once the Admin clicks Pay Winner on a winning ticket, it appears here.
          </p>
          <button
            type="button"
            onClick={onGoAdmin}
            className="mt-5 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
          >
            Go to Admin
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3.5">Ticket ID</th>
                  <th className="px-5 py-3.5">Winner Name</th>
                  <th className="px-5 py-3.5">Number</th>
                  <th className="px-5 py-3.5">Date Paid</th>
                  <th className="px-5 py-3.5">Agent</th>
                  <th className="px-5 py-3.5 text-right">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedPayouts.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-4 font-mono font-semibold text-slate-900 tabular-nums">
                      {record.ticketId}
                    </td>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      {record.winnerName}
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                        {record.chosenNumber}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-600 tabular-nums">
                      {record.datePaid}
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600">
                      {record.agentName || record.agentCode ? (
                        <>
                          {record.agentName || ''}
                          {record.agentCode ? (
                            <span className="ml-1 font-mono font-semibold text-slate-800">
                              ({record.agentCode})
                            </span>
                          ) : null}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-base font-bold text-emerald-800 tabular-nums">
                      {formatMoney(record.amountPaid)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile List */}
          <ul className="divide-y divide-slate-100 sm:hidden">
            {sortedPayouts.map((record) => (
              <li
                key={record.id}
                className="flex items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-slate-900">
                    {record.winnerName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                    <span className="font-mono font-medium">{record.ticketId}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono font-semibold">#{record.chosenNumber}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{record.datePaid}</span>
                    {(record.agentCode || record.agentName) && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {record.agentName ?? ''}
                          {record.agentCode ? ` (${record.agentCode})` : ''}
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <span className="font-mono text-base font-bold text-emerald-800 whitespace-nowrap shrink-0 tabular-nums">
                  {formatMoney(record.amountPaid)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
