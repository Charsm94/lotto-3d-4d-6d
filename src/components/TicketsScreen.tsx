import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Printer, Search, X } from 'lucide-react';
import type { Ticket, TicketStatus, VoidActor } from '../types';
import {
  formatDurationShort,
  formatMoney,
  formatTimeShort,
  getBetWinLabel,
  getPrintStatus,
  getTicketBets,
  getTicketKey,
  getVoidWindowInfo,
} from '../storage';
import { StatusBadge } from './StatusBadge';

type TicketFilter = 'All' | 'Pending' | 'WINNING' | 'Losing' | 'Voided';

interface TicketsScreenProps {
  tickets: Ticket[];
  nowMs: number;
  adminUnlocked: boolean;
  onVoidBet: (
    ticketId: string,
    betId: string,
    actor: VoidActor,
  ) => Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }>;
  onVoidTicket: (
    ticketId: string,
    actor: VoidActor,
  ) => Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }>;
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

function isUnsettledStatus(status: TicketStatus): boolean {
  return (
    status === 'Pending' ||
    status === 'Active' ||
    status === 'Partially Voided'
  );
}

export function TicketsScreen({
  tickets,
  nowMs,
  adminUnlocked,
  onVoidBet,
  onVoidTicket,
  onDeleteTicket,
  onPrintTicket,
  onGoBuyTicket,
}: TicketsScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TicketFilter>('All');
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [confirmVoidBetKey, setConfirmVoidBetKey] = useState<string | null>(null);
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
      if (isUnsettledStatus(t.status)) {
        result.Pending += 1;
      } else if (t.status === 'WINNING' || t.status === 'Losing' || t.status === 'Voided') {
        result[t.status] += 1;
      }
    }
    return result;
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...tickets]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((t) => {
        if (filter !== 'All') {
          if (filter === 'Pending') {
            if (!isUnsettledStatus(t.status)) return false;
          } else if (t.status !== filter) {
            return false;
          }
        }
        if (!q) return true;
        const bets = getTicketBets(t);
        return (
          t.buyerName.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q) ||
          bets.some((b) => b.chosenNumber.includes(q))
        );
      });
  }, [tickets, searchQuery, filter]);

  function handleConfirmVoid(
    ticketKey: string,
    ticketLabel: string,
    actor: VoidActor,
  ) {
    setFeedback(null);
    void onVoidTicket(ticketKey, actor).then((res) => {
      setConfirmVoidId(null);
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Ticket ${ticketLabel} voided by ${actor}.`,
      });
    });
  }

  function handleConfirmVoidBet(
    ticketKey: string,
    ticketLabel: string,
    betId: string,
    chosenNumber: string,
    actor: VoidActor,
  ) {
    setFeedback(null);
    void onVoidBet(ticketKey, betId, actor).then((res) => {
      setConfirmVoidBetKey(null);
      setConfirmVoidId(null);
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Line ${chosenNumber} on ${ticketLabel} voided by ${actor}. Ticket status: ${res.ticket.status}.`,
      });
    });
  }

  function handleConfirmDelete(ticketKey: string, ticketLabel: string) {
    if (!onDeleteTicket) return;
    setFeedback(null);
    void onDeleteTicket(ticketKey).then((res) => {
      setConfirmDeleteId(null);
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Ticket ${ticketLabel} deleted.`,
      });
    });
  }

  function handlePrintClick(ticketKey: string, ticketLabel: string) {
    setFeedback(null);
    void onPrintTicket(ticketKey).then((res) => {
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message: res.isDuplicate
          ? `Re-printed ${ticketLabel} with * RE-PRINT COPY * (print #${res.printCount}).`
          : `Printed ticket ${ticketLabel} (Original).`,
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
            const isUnsettled = isUnsettledStatus(ticket.status);
            const voidInfo = getVoidWindowInfo(ticket, nowMs);
            const printStatus = getPrintStatus(ticket);
            const ticketKey = getTicketKey(ticket);
            const isConfirming = confirmVoidId === ticketKey;
            const voidActor: VoidActor = adminUnlocked
              ? 'Admin'
              : 'Agent';
            const canClickSingleLineVoid =
              !isMulti &&
              bets[0].status !== 'Voided' &&
              (adminUnlocked ||
                (!ticket.paid &&
                  (bets[0].status === 'Pending' || bets[0].status === 'Active') &&
                  voidInfo.agentCanVoid));

            return (
              <article
                key={ticketKey}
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
                          {(ticket.agentCode || ticket.agentName) && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-medium text-slate-700">
                                {ticket.agentName ?? ''}
                                {ticket.agentCode ? ` (${ticket.agentCode})` : ''}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <StatusBadge status={ticket.status} paid={ticket.paid} />
                    </div>

                    <ul className="mt-3 divide-y divide-slate-200/80 border-y border-slate-200/80">
                      {bets.map((bet) => {
                        const betKey = `${ticketKey}::${bet.id}`;
                        const isConfirmingBet = confirmVoidBetKey === betKey;
                        const canVoidLine =
                          bet.status !== 'Voided' &&
                          (adminUnlocked ||
                            (!ticket.paid &&
                              (bet.status === 'Pending' || bet.status === 'Active') &&
                              voidInfo.agentCanVoid));

                        return (
                          <li
                            key={bet.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm tabular-nums"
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
                              <div className="min-w-0">
                                <span
                                  className={`font-mono font-medium ${
                                    bet.status === 'Voided'
                                      ? 'text-slate-400 line-through'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {formatMoney(bet.amount)}
                                </span>
                                {bet.status === 'Voided' && (bet.voidedBy || bet.voidedAt) && (
                                  <p className="text-[11px] text-slate-500 leading-tight">
                                    {bet.voidedBy ? `by ${bet.voidedBy}` : ''}
                                    {bet.voidedBy && bet.voidedAt ? ' · ' : ''}
                                    {bet.voidedAt ? formatTimeShort(bet.voidedAt) : ''}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {bet.status === 'WINNING' && (
                                <span className="font-mono text-xs font-bold text-emerald-800">
                                  +{formatMoney(bet.prizeWon)}
                                </span>
                              )}
                              <StatusBadge
                                status={bet.status}
                                winLabel={getBetWinLabel(bet)}
                              />
                              {canVoidLine && (
                                isConfirmingBet ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleConfirmVoidBet(
                                          ticketKey,
                                          ticket.id,
                                          bet.id,
                                          bet.chosenNumber,
                                          adminUnlocked ? 'Admin' : 'Agent',
                                        )
                                      }
                                      className="min-h-[30px] rounded-lg bg-red-700 px-2.5 text-[11px] font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmVoidBetKey(null)}
                                      className="min-h-[30px] rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmVoidBetKey(betKey)}
                                    className="min-h-[30px] rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                                  >
                                    Void
                                  </button>
                                )
                              )}
                            </div>
                          </li>
                        );
                      })}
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
                          {(ticket.agentCode || ticket.agentName) && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-medium text-slate-700">
                                {ticket.agentName ?? ''}
                                {ticket.agentCode ? ` (${ticket.agentCode})` : ''}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <StatusBadge
                      status={ticket.status}
                      paid={ticket.paid}
                      winLabel={!isMulti ? getBetWinLabel(bets[0]) : undefined}
                    />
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
                      {!isMulti && getBetWinLabel(bets[0])
                        ? `${getBetWinLabel(bets[0])}: +${formatMoney(ticket.prizeWon)}`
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
                      {isUnsettled && voidInfo.agentCanVoid && (
                        <span className="text-slate-600 tabular-nums">
                          Void window: {formatDurationShort(voidInfo.agentRemainingMs)} left
                          {voidInfo.agentDeadlineType === 'cutoff' ? ' (before cut-off)' : ''}
                        </span>
                      )}
                      {isUnsettled && !voidInfo.agentCanVoid && !adminUnlocked && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {!voidInfo.isBeforeCutoff
                            ? 'Locked (draw cut-off reached)'
                            : 'Locked (3-min void window expired)'}
                        </span>
                      )}
                      {isUnsettled && !voidInfo.agentCanVoid && adminUnlocked && (
                        <span className="inline-flex items-center gap-1 text-amber-900">
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Admin void enabled
                        </span>
                      )}
                      {!isUnsettled && (
                        <span className="text-slate-500">
                          {printStatus.printCount === 0
                            ? 'Not printed yet'
                            : `Printed ${printStatus.printCount}×`}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canClickSingleLineVoid && (
                        isConfirming ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleConfirmVoidBet(
                                  ticketKey,
                                  ticket.id,
                                  bets[0].id,
                                  bets[0].chosenNumber,
                                  voidActor,
                                )
                              }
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
                            onClick={() => setConfirmVoidId(ticketKey)}
                            className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            {adminUnlocked ? 'Void (Admin)' : 'Void'}
                          </button>
                        )
                      )}

                      {isMulti && adminUnlocked && isUnsettled && (
                        isConfirming ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleConfirmVoid(ticketKey, ticket.id, 'Admin')
                              }
                              className="min-h-[36px] rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                            >
                              Confirm Void All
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
                            onClick={() => setConfirmVoidId(ticketKey)}
                            className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            Void All
                          </button>
                        )
                      )}

                      {adminUnlocked && onDeleteTicket && (
                        confirmDeleteId === ticketKey ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(ticketKey, ticket.id)}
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
                            onClick={() => setConfirmDeleteId(ticketKey)}
                            className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            Delete
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => handlePrintClick(ticketKey, ticket.id)}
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
                    {confirmDeleteId === ticketKey ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(ticketKey, ticket.id)}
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
                        onClick={() => setConfirmDeleteId(ticketKey)}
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
