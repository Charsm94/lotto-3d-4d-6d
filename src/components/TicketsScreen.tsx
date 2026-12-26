import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Printer, Search, X } from 'lucide-react';
import type { Ticket, TicketStatus, VoidActor } from '../types';
import {
  formatDurationShort,
  formatMoney,
  formatTimeShort,
  getPrintStatus,
  getTicketBets,
  getVoidWindowInfo,
} from '../storage';
import { StatusBadge } from './StatusBadge';

type TicketFilter = 'All' | TicketStatus;

interface TicketsScreenProps {
  tickets: Ticket[];
  nowMs: number;
  adminUnlocked: boolean;
  onVoidTicket: (
    ticketId: string,
    actor: VoidActor,
  ) => { ok: true; ticket: Ticket } | { ok: false; error: string };
  onDeleteTicket?: (
    ticketId: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onPrintTicket: (
    ticketId: string,
  ) => Promise<
    | { ok: true; isDuplicate: boolean; printCount: number }
    | { ok: false; error: string }
  >;
  onGoBuyTicket: () => void;
}

const FILTER_OPTIONS: TicketFilter[] = [
  'All',
  'Pending',
  'WINNING',
  'Losing',
  'Voided',
];

export function TicketsScreen({
  tickets,
  nowMs,
  adminUnlocked,
  onVoidTicket,
  onDeleteTicket,
  onPrintTicket,
  onGoBuyTicket,
}: TicketsScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TicketFilter>('All');
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const counts = useMemo(() => {
    const result = {
      All: tickets.length,
      Pending: 0,
      WINNING: 0,
      Losing: 0,
      Voided: 0,
    };
    for (const t of tickets) {
      result[t.status] += 1;
    }
    return result;
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...tickets]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((t) => {
        if (filter !== 'All' && t.status !== filter) return false;
        if (!q) return true;
        const bets = getTicketBets(t);
        return (
          t.buyerName.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q) ||
          bets.some((b) => b.chosenNumber.includes(q))
        );
      });
  }, [tickets, searchQuery, filter]);

  function handleConfirmVoid(ticketId: string, actor: VoidActor) {
    setFeedback(null);
    const res = onVoidTicket(ticketId, actor);
    setConfirmVoidId(null);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      message: `Ticket ${ticketId} voided by ${actor}.`,
    });
  }

  function handleConfirmDelete(ticketId: string) {
    if (!onDeleteTicket) return;
    setFeedback(null);
    void onDeleteTicket(ticketId).then((res) => {
      setConfirmDeleteId(null);
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Ticket ${ticketId} deleted.`,
      });
    });
  }

  function handlePrintClick(ticketId: string) {
    setFeedback(null);
    void onPrintTicket(ticketId).then((res) => {
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message: res.isDuplicate
          ? `Re-printed ${ticketId} with * RE-PRINT COPY * (print #${res.printCount}).`
          : `Printed ticket ${ticketId} (Original).`,
      });
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tickets
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 tabular-nums">
            Showing {filteredTickets.length} of {tickets.length} saved tickets
          </p>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name or number (2–6 digits)"
            aria-label="Search by Buyer Name or Chosen Number"
            className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div
          role="group"
          aria-label="Filter tickets by status"
          className="inline-flex min-w-full gap-1 rounded-xl bg-slate-200/75 p-1 sm:min-w-0"
        >
          {FILTER_OPTIONS.map((option) => {
            const active = filter === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setFilter(option)}
                className={`min-h-[42px] flex-1 rounded-lg px-3 text-xs font-semibold transition-colors sm:flex-none sm:px-4 sm:text-sm whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option}{' '}
                <span className={active ? 'text-slate-500' : 'text-slate-400'}>
                  ({counts[option]})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty States */}
      {tickets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-base font-semibold text-slate-900">
            No tickets yet
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Buy a lottery ticket to see it listed here.
          </p>
          <button
            type="button"
            onClick={onGoBuyTicket}
            className="mt-5 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
          >
            Buy Ticket
          </button>
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-base font-semibold text-slate-900">
            No matching tickets
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Try another buyer name, number, or status filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilter('All');
            }}
            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredTickets.map((ticket) => {
            const bets = getTicketBets(ticket);
            const isMulti = bets.length > 1;
            const isWin = ticket.status === 'WINNING';
            const isVoid = ticket.status === 'Voided';
            const voidInfo = getVoidWindowInfo(ticket, nowMs);
            const printStatus = getPrintStatus(ticket);
            const isConfirming = confirmVoidId === ticket.id;
            const voidActor: VoidActor =
              voidInfo.state === 'agent' ? 'Agent' : 'Admin';
            const canClickVoid =
              voidInfo.state === 'agent' ||
              (voidInfo.state === 'admin' && adminUnlocked);

            return (
              <article
                key={ticket.id}
                className={`rounded-2xl border p-4 sm:p-5 ${
                  isWin
                    ? 'border-emerald-300 bg-emerald-50/40'
                    : isVoid
                      ? 'border-slate-300 bg-slate-50/70'
                      : 'border-slate-200 bg-white'
                }`}
              >
                {isMulti ? (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-semibold text-slate-900">
                          {ticket.buyerName}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                          <span className="font-mono font-medium">{ticket.id}</span>
                          {ticket.drawTime ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{ticket.drawTime}</span>
                            </>
                          ) : null}
                          {ticket.buyerPhone ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{ticket.buyerPhone}</span>
                            </>
                          ) : null}
                          <span aria-hidden="true"> · </span>
                          <span>{bets.length} bets</span>
                        </p>
                      </div>
                      <StatusBadge status={ticket.status} paid={ticket.paid} />
                    </div>

                    <ul className="mt-3 divide-y divide-slate-200/80 border-y border-slate-200/80">
                      {bets.map((bet) => (
                        <li
                          key={bet.id}
                          className="flex items-center justify-between gap-2 py-2.5 text-sm tabular-nums"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`inline-flex min-w-[66px] shrink-0 items-center justify-center rounded-lg px-2 py-1 font-mono text-sm font-bold ${
                                bet.status === 'WINNING'
                                  ? 'bg-emerald-700 text-white'
                                  : bet.status === 'Losing'
                                    ? 'bg-red-50 text-red-900 border border-red-200'
                                    : bet.status === 'Voided'
                                      ? 'bg-slate-200 text-slate-500 line-through'
                                      : 'bg-slate-100 text-slate-900'
                              }`}
                            >
                              {bet.chosenNumber}
                            </span>
                            <span className="font-mono font-medium text-slate-700">
                              {formatMoney(bet.amount)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {bet.status === 'WINNING' && (
                              <span className="font-mono text-xs font-bold text-emerald-800">
                                {bet.matchedTier ? `${bet.matchedTier} · ` : ''}
                                +{formatMoney(bet.prizeWon)}
                              </span>
                            )}
                            <StatusBadge status={bet.status} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`flex h-14 min-w-[82px] shrink-0 items-center justify-center rounded-xl px-2.5 font-mono font-bold tabular-nums ${
                          bets[0].chosenNumber.length > 4
                            ? 'text-lg tracking-normal'
                            : 'text-2xl tracking-wider'
                        } ${
                          isWin
                            ? 'bg-emerald-700 text-white'
                            : ticket.status === 'Losing'
                              ? 'bg-red-50 text-red-900 border border-red-200'
                              : isVoid
                                ? 'bg-slate-200 text-slate-500 line-through'
                                : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        {bets[0].chosenNumber}
                      </div>
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-semibold text-slate-900">
                          {ticket.buyerName}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                          <span className="font-mono font-medium">{ticket.id}</span>
                          {ticket.drawTime ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{ticket.drawTime}</span>
                            </>
                          ) : null}
                          {ticket.buyerPhone ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{ticket.buyerPhone}</span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={ticket.status} paid={ticket.paid} />
                  </div>
                )}

                <div
                  className={`${
                    isMulti ? 'mt-3' : 'ticket-divider mt-4 pt-3'
                  } flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm tabular-nums`}
                >
                  <div className="flex items-center gap-2 text-slate-600">
                    <span>
                      {isMulti ? 'Total:' : 'Amount:'}{' '}
                      <strong className="font-mono font-semibold text-slate-900">
                        {formatMoney(ticket.amount)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ticket.date}</span>
                  </div>

                  {isWin && (
                    <div className="font-mono text-base font-bold text-emerald-800">
                      {!isMulti && bets[0].matchedTier
                        ? `Prize Won (${bets[0].matchedTier}): +${formatMoney(ticket.prizeWon)}`
                        : `Prize Won: +${formatMoney(ticket.prizeWon)}`}
                    </div>
                  )}

                  {isVoid && (
                    <div className="text-xs font-medium text-slate-600">
                      Voided{ticket.voidedBy ? ` by ${ticket.voidedBy}` : ''}
                      {ticket.voidedAt ? ` · ${formatTimeShort(ticket.voidedAt)}` : ''}
                    </div>
                  )}
                </div>

                {/* Void Window & Print Controls */}
                {!isVoid && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {ticket.status === 'Pending' && voidInfo.state === 'agent' && (
                        <span className="text-slate-600 tabular-nums">
                          Agent void window: {formatDurationShort(voidInfo.agentRemainingMs)} left
                        </span>
                      )}
                      {ticket.status === 'Pending' && voidInfo.state === 'admin' && (
                        <span className="inline-flex items-center gap-1 text-amber-900 tabular-nums">
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Admin only ({formatDurationShort(voidInfo.adminRemainingMs)} left)
                        </span>
                      )}
                      {ticket.status === 'Pending' && voidInfo.state === 'locked' && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Locked (30-min void window expired)
                        </span>
                      )}
                      {ticket.status !== 'Pending' && (
                        <span className="text-slate-500">
                          {printStatus.printCount === 0
                            ? 'Not printed yet'
                            : `Printed ${printStatus.printCount}×`}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {ticket.status === 'Pending' && canClickVoid && (
                        isConfirming ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmVoid(ticket.id, voidActor)}
                              className="min-h-[36px] rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                            >
                              Confirm Void
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmVoidId(null)}
                              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmVoidId(ticket.id)}
                            className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            {voidInfo.state === 'agent' ? 'Void Ticket' : 'Void (Admin)'}
                          </button>
                        )
                      )}

                      {adminUnlocked && onDeleteTicket && (
                        confirmDeleteId === ticket.id ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(ticket.id)}
                              className="min-h-[36px] rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ticket.id)}
                            className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            Delete
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => handlePrintClick(ticket.id)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        RE-PRINT
                      </button>
                    </div>
                  </div>
                )}

                {isVoid && adminUnlocked && onDeleteTicket && (
                  <div className="mt-3 flex justify-end border-t border-slate-200/80 pt-3">
                    {confirmDeleteId === ticket.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(ticket.id)}
                          className="min-h-[36px] rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ticket.id)}
                        className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
