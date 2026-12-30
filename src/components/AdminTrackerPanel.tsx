import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  DRAW_TIMES,
  type AdminTransferMethod,
  type AdminTransferRecord,
  type AgentAccount,
  type AgentDailyHistoryRecord,
  type AgentOpeningVerification,
  type AgentRemittanceRecord,
  type AgentTrackerRow,
  type DrawTime,
  type PayoutRecord,
  type Ticket,
} from '../types';
import {
  computeAgentTrackerRows,
  computeDrawSlotTotals,
  computeTrackerTotals,
  formatMoney,
  formatPaidDateTime,
  formatPhilippineDateTime,
  getAgentKey,
  getPhilippineDateTimeLocalInput,
  getTicketBets,
  getTicketKey,
  getTodayLocalDate,
  parsePhilippineDateTimeLocalToIso,
  roundMoney,
} from '../storage';
import { StatusBadge } from './StatusBadge';

interface AdminTrackerPanelProps {
  tickets: Ticket[];
  agents: AgentAccount[];
  remittances: AgentRemittanceRecord[];
  adminTransfers?: AdminTransferRecord[];
  dailyHistory: AgentDailyHistoryRecord[];
  verifications: AgentOpeningVerification[];
  nowMs: number;
  lastAutoCloseDate: string;
  onVerifyOpening: (agent: {
    agentKey: string;
    agentCode: string;
    agentName: string;
    openingBalance: number;
  }) => { ok: true } | { ok: false; error: string };
  onRecordRemittance: (input: {
    agentKey: string;
    agentCode: string;
    agentName: string;
    amount: number;
    note?: string;
  }) => { ok: true; record: AgentRemittanceRecord } | { ok: false; error: string };
  onRecordAdminTransfer?: (input: {
    agentKey: string;
    agentCode: string;
    agentName: string;
    amount: number;
    method: AdminTransferMethod;
    referenceNumber?: string;
    transferredAt: string;
    date: string;
    note?: string;
  }) => { ok: true; record: AdminTransferRecord } | { ok: false; error: string };
  onPayWinner: (
    ticketKeyOrId: string,
  ) => { ok: true; payout: PayoutRecord } | { ok: false; error: string };
  onRunEndOfDay?: () => void;
}

const DRAW_FILTER_OPTIONS: { id: 'ALL' | DrawTime; label: string }[] = [
  { id: 'ALL', label: 'TOTAL TODAY' },
  ...DRAW_TIMES.map((t) => ({ id: t, label: t })),
];

const TRANSFER_METHODS: AdminTransferMethod[] = ['GCash', 'Bank', 'Cash'];

function renderSignedBalanceLabel(bal: number) {
  const rounded = roundMoney(bal);
  if (rounded > 0) {
    return (
      <span className="font-semibold text-emerald-800">
        Agent To Remit {formatMoney(rounded)}
      </span>
    );
  }
  if (rounded < 0) {
    return (
      <span className="font-semibold text-orange-700">
        Admin To Transfer {formatMoney(Math.abs(rounded))}
      </span>
    );
  }
  return <span className="font-medium text-slate-500">Settled {formatMoney(0)}</span>;
}

export function AdminTrackerPanel({
  tickets,
  agents,
  remittances,
  adminTransfers = [],
  dailyHistory,
  verifications,
  nowMs,
  lastAutoCloseDate,
  onVerifyOpening,
  onRecordRemittance,
  onRecordAdminTransfer,
  onPayWinner,
  onRunEndOfDay,
}: AdminTrackerPanelProps) {
  const today = getTodayLocalDate(nowMs);
  const [drawFilter, setDrawFilter] = useState<'ALL' | DrawTime>('ALL');
  const [selectedAgentKey, setSelectedAgentKey] = useState<string | null>(null);
  const [remitInputs, setRemitInputs] = useState<Record<string, string>>({});
  const [showHistory, setShowHistory] = useState(false);
  const [showTransfers, setShowTransfers] = useState(false);
  const [transferAgentKey, setTransferAgentKey] = useState<string | null>(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferMethod, setTransferMethod] = useState<AdminTransferMethod>('GCash');
  const [transferRef, setTransferRef] = useState('');
  const [transferDateTime, setTransferDateTime] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferError, setTransferError] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const drawSlotTotals = useMemo(
    () => computeDrawSlotTotals(tickets, today),
    [tickets, today],
  );

  const rows = useMemo(
    () =>
      computeAgentTrackerRows({
        dateStr: today,
        drawFilter,
        tickets,
        agents,
        remittances,
        adminTransfers,
        dailyHistory,
        verifications,
      }),
    [
      today,
      drawFilter,
      tickets,
      agents,
      remittances,
      adminTransfers,
      dailyHistory,
      verifications,
    ],
  );

  const totals = useMemo(() => computeTrackerTotals(rows), [rows]);

  const sortedTransfers = useMemo(
    () =>
      [...adminTransfers].sort(
        (a, b) =>
          b.transferredAt.localeCompare(a.transferredAt) ||
          b.createdAt.localeCompare(a.createdAt),
      ),
    [adminTransfers],
  );

  const transferAgentRow: AgentTrackerRow | null = useMemo(() => {
    if (!transferAgentKey) return null;
    return rows.find((r) => r.agentKey === transferAgentKey) ?? null;
  }, [rows, transferAgentKey]);

  const selectedAgentRow: AgentTrackerRow | null = useMemo(() => {
    if (!selectedAgentKey) return null;
    return rows.find((r) => r.agentKey === selectedAgentKey) ?? null;
  }, [rows, selectedAgentKey]);

  const selectedAgentTickets = useMemo(() => {
    if (!selectedAgentKey) return [];
    return tickets
      .filter((t) => {
        if (t.date !== today) return false;
        if (getAgentKey(t.agentCode, t.agentName) !== selectedAgentKey) return false;
        if (drawFilter !== 'ALL' && (t.drawTime ?? '2PM') !== drawFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [tickets, today, selectedAgentKey, drawFilter]);

  const sortedHistory = useMemo(
    () =>
      [...dailyHistory].sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.closedAt.localeCompare(a.closedAt),
      ),
    [dailyHistory],
  );

  function handleVerifyClick(row: AgentTrackerRow) {
    setFeedback(null);
    const res = onVerifyOpening({
      agentKey: row.agentKey,
      agentCode: row.agentCode,
      agentName: row.agentName,
      openingBalance: row.previousBalance,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      message: `Opening balance verified for ${row.agentName}${row.agentCode ? ` (${row.agentCode})` : ''}. Tickets accepted for today.`,
    });
  }

  function handleRemitSubmit(row: AgentTrackerRow) {
    setFeedback(null);
    const raw = (remitInputs[row.agentKey] ?? '').trim();
    const amount = Number(raw);
    if (!raw || !Number.isFinite(amount) || amount <= 0) {
      setFeedback({
        type: 'error',
        message: `Enter a valid remittance amount greater than 0 for ${row.agentName}.`,
      });
      return;
    }
    const res = onRecordRemittance({
      agentKey: row.agentKey,
      agentCode: row.agentCode,
      agentName: row.agentName,
      amount,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setRemitInputs((prev) => ({ ...prev, [row.agentKey]: '' }));
    setFeedback({
      type: 'success',
      message: `Recorded remittance of ${formatMoney(res.record.amount)} for ${row.agentName}.`,
    });
  }

  function openTransferModal(row: AgentTrackerRow) {
    setFeedback(null);
    setTransferError('');
    setTransferAgentKey(row.agentKey);
    setTransferAmount(
      row.adminToTransferPending > 0 ? String(row.adminToTransferPending) : '',
    );
    setTransferMethod('GCash');
    setTransferRef('');
    setTransferDateTime(getPhilippineDateTimeLocalInput(nowMs));
    setTransferNote('');
  }

  function closeTransferModal() {
    setTransferAgentKey(null);
    setTransferError('');
  }

  function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!transferAgentRow || !onRecordAdminTransfer) return;
    setTransferError('');

    const rawAmt = transferAmount.trim();
    const amount = Number(rawAmt);
    if (!rawAmt || !Number.isFinite(amount) || amount <= 0) {
      setTransferError('Enter a valid transfer amount greater than 0.');
      return;
    }

    const parsedDt = parsePhilippineDateTimeLocalToIso(transferDateTime);
    const res = onRecordAdminTransfer({
      agentKey: transferAgentRow.agentKey,
      agentCode: transferAgentRow.agentCode,
      agentName: transferAgentRow.agentName,
      amount: roundMoney(amount),
      method: transferMethod,
      referenceNumber: transferRef.trim() || undefined,
      transferredAt: parsedDt.iso,
      date: parsedDt.date,
      note: transferNote.trim() || undefined,
    });

    if (!res.ok) {
      setTransferError(res.error);
      return;
    }

    setTransferAgentKey(null);
    setFeedback({
      type: 'success',
      message: `Recorded Admin transfer of ${formatMoney(res.record.amount)} via ${res.record.method} to ${transferAgentRow.agentName}${res.record.referenceNumber ? ` (Ref: ${res.record.referenceNumber})` : ''}.`,
    });
  }

  function handlePayFromModal(ticketKey: string) {
    setFeedback(null);
    const res = onPayWinner(ticketKey);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      message: `Marked PAID: ${formatMoney(res.payout.amountPaid)} for ${res.payout.winnerName} (${res.payout.ticketId}).`,
    });
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-blue-950">
            <Wallet className="h-5 w-5 text-blue-700" aria-hidden="true" />
            Admin Tracker — Per Agent ({today})
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Tap any agent row to view only that agent&apos;s tickets today. Voided tickets and lines are excluded from sales and 10% commission.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700">
            <CalendarClock className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            Auto End of Day: 11:59 PM PHT
            {lastAutoCloseDate ? ` · Last: ${lastAutoCloseDate}` : ''}
          </span>
          {onRunEndOfDay && (
            <button
              type="button"
              onClick={onRunEndOfDay}
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Archive Day to History
            </button>
          )}
        </div>
      </div>

      {/* Draw Time Totals Strip (separate 2PM / 5PM / 9PM + TOTAL TODAY) */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4 tabular-nums">
        {DRAW_FILTER_OPTIONS.map(({ id, label }) => {
          const stat = id === 'ALL' ? drawSlotTotals.total : drawSlotTotals[id];
          const active = drawFilter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setDrawFilter(id)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-blue-700 bg-blue-50 ring-1 ring-blue-700/20'
                  : 'border-slate-200 bg-slate-50 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold ${
                    active ? 'text-blue-900' : 'text-slate-700'
                  }`}
                >
                  {label}
                </span>
                <span className="text-[11px] text-slate-500">
                  {stat.ticketCount} tix
                </span>
              </div>
              <p className="mt-1 font-mono text-base font-bold text-slate-900">
                Gross {formatMoney(stat.grossSales)}
              </p>
              <p className="text-[11px] text-slate-600">
                Comm {formatMoney(stat.commission)} · Net{' '}
                <strong className="text-emerald-800">
                  {formatMoney(stat.netRemit)}
                </strong>
              </p>
            </button>
          );
        })}
      </div>

      {/* Combined KPI Summary */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-9 tabular-nums">
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-slate-500">
            Gross
          </p>
          <p className="font-mono text-sm font-bold text-slate-900">
            {formatMoney(totals.grossSales)}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-slate-500">
            Comm (10%)
          </p>
          <p className="font-mono text-sm font-bold text-amber-800">
            {formatMoney(totals.commission)}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-slate-500">
            Net
          </p>
          <p className="font-mono text-sm font-bold text-blue-900">
            {formatMoney(totals.netRemit)}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-slate-600">
            Payout (Paid)
          </p>
          <p className="font-mono text-sm font-bold text-slate-900">
            {formatMoney(totals.payoutsPaid)}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-emerald-800">
            Agent To Remit
          </p>
          <p className="font-mono text-sm font-bold text-emerald-900">
            {formatMoney(totals.agentToRemit)}
          </p>
        </div>
        <div className="rounded-xl border border-orange-300 bg-orange-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-orange-800">
            Admin To Transfer
          </p>
          <p className="font-mono text-sm font-bold text-red-700">
            {formatMoney(totals.adminToTransferPending)}
          </p>
        </div>
        <div className="rounded-xl bg-blue-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-blue-800">
            Admin Transferred
          </p>
          <p className="font-mono text-sm font-bold text-blue-950">
            {formatMoney(totals.adminTransferred)}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase text-slate-500">
            Remitted
          </p>
          <p className="font-mono text-sm font-bold text-slate-900">
            {formatMoney(totals.remitted)}
          </p>
        </div>
        <div className="col-span-2 rounded-xl bg-red-50 px-3 py-2 sm:col-span-1">
          <p className="text-[10px] font-semibold uppercase text-red-800">
            Unpaid Payouts
          </p>
          <p className="font-mono text-sm font-bold text-red-800">
            {formatMoney(totals.unpaidPayouts)}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3 text-xs font-semibold ${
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

      {/* Per-Agent Table */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[1280px] border-collapse text-left text-xs tabular-nums">
          <thead className="bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            <tr>
              <th className="px-3 py-2.5">Agent Name</th>
              <th className="px-3 py-2.5 text-right">Gross</th>
              <th className="px-3 py-2.5 text-right">Comm (10%)</th>
              <th className="px-3 py-2.5 text-right">Net</th>
              <th className="px-3 py-2.5 text-right">Payout</th>
              <th className="px-3 py-2.5 text-right">Unpaid</th>
              <th className="px-3 py-2.5 text-right">Prev Bal</th>
              <th className="px-3 py-2.5 text-right text-emerald-800">Agent To Remit</th>
              <th className="px-3 py-2.5 text-right text-orange-700">Admin To Transfer Pending</th>
              <th className="px-3 py-2.5 text-right text-blue-900">Admin Transferred</th>
              <th className="px-3 py-2.5 text-right">Remitted</th>
              <th className="px-3 py-2.5 text-right">Remaining Balance</th>
              <th className="px-3 py-2.5">Opening</th>
              <th className="px-3 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={14}
                  className="px-4 py-6 text-center text-sm text-slate-500"
                >
                  No agents or sales recorded for today yet.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.agentKey} className="hover:bg-blue-50/40">
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedAgentKey(row.agentKey)}
                      className="text-left group"
                    >
                      <p className="font-bold text-blue-800 underline-offset-2 group-hover:underline">
                        {row.agentName}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500">
                        {row.agentCode || 'NO-CODE'} · {row.ticketCount} tix
                      </p>
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                    {formatMoney(row.grossSales)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-amber-800">
                    {formatMoney(row.commission)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-900">
                    {formatMoney(row.netRemit)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                    {formatMoney(row.payoutsPaid)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-red-700">
                    {formatMoney(row.unpaidPayouts)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[11px] whitespace-nowrap">
                    {row.previousBalance < 0 ? (
                      <span className="font-semibold text-orange-700">
                        Admin owed {formatMoney(Math.abs(row.previousBalance))}
                      </span>
                    ) : (
                      <span className="text-slate-700">
                        {formatMoney(row.previousBalance)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700 bg-emerald-50/40">
                    {formatMoney(row.agentToRemit)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-orange-700 bg-orange-50/50">
                    {formatMoney(row.adminToTransferPending)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-blue-900">
                    {formatMoney(row.adminTransferred)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                    {formatMoney(row.remitted)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[11px] whitespace-nowrap">
                    {renderSignedBalanceLabel(row.remainingBalance)}
                  </td>
                  <td className="px-3 py-2.5">
                    {row.openingVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Verified
                      </span>
                    ) : (
                      <div className="flex flex-col items-start gap-1">
                        <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900 whitespace-nowrap">
                          Not Verified
                        </span>
                        <button
                          type="button"
                          onClick={() => handleVerifyClick(row)}
                          className="rounded-md bg-blue-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                        >
                          Verify Opening
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-col gap-1.5">
                      {onRecordAdminTransfer && (
                        <button
                          type="button"
                          onClick={() => openTransferModal(row)}
                          className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap ${
                            row.adminToTransferPending > 0
                              ? 'bg-orange-600 text-white hover:bg-orange-700'
                              : 'border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100'
                          }`}
                        >
                          <ArrowLeftRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                          Record Admin Transfer
                        </button>
                      )}
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={`Remittance amount for ${row.agentName}`}
                          value={remitInputs[row.agentKey] ?? ''}
                          onChange={(e) =>
                            setRemitInputs((prev) => ({
                              ...prev,
                              [row.agentKey]: e.target.value,
                            }))
                          }
                          placeholder="Amt"
                          className="h-8 w-20 rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemitSubmit(row)}
                          className="h-8 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                        >
                          Remit
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
              <tr>
                <td className="px-3 py-2.5 uppercase">All Agents Total</td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {formatMoney(totals.grossSales)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-amber-800">
                  {formatMoney(totals.commission)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-blue-900">
                  {formatMoney(totals.netRemit)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {formatMoney(totals.payoutsPaid)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-red-700">
                  {formatMoney(totals.unpaidPayouts)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-[11px]">
                  {totals.previousBalance < 0
                    ? `Admin owed ${formatMoney(Math.abs(totals.previousBalance))}`
                    : formatMoney(totals.previousBalance)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-800 bg-emerald-50/60">
                  {formatMoney(totals.agentToRemit)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-orange-700 bg-orange-50/60">
                  {formatMoney(totals.adminToTransferPending)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-blue-900">
                  {formatMoney(totals.adminTransferred)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {formatMoney(totals.remitted)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-[11px] whitespace-nowrap">
                  <span className="text-emerald-800">
                    Remit {formatMoney(totals.agentToRemit)}
                  </span>
                  {totals.adminToTransferPending > 0 && (
                    <span className="block text-orange-700">
                      Transfer {formatMoney(totals.adminToTransferPending)}
                    </span>
                  )}
                </td>
                <td colSpan={2} className="px-3 py-2.5 text-[11px] font-medium text-slate-600">
                  {rows.filter((r) => r.openingVerified).length}/{rows.length} Verified
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Collapsible Recent Admin Transfers */}
      <div className="mt-4 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setShowTransfers((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-xl bg-orange-50 px-3.5 py-2.5 text-xs font-bold text-orange-950 hover:bg-orange-100/80"
        >
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeftRight className="h-4 w-4 text-orange-700" aria-hidden="true" />
            Recent Admin Transfers ({sortedTransfers.length})
          </span>
          {showTransfers ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {showTransfers && (
          <div className="mt-2">
            {sortedTransfers.length === 0 ? (
              <p className="px-2 py-3 text-xs text-slate-500">
                No Admin shortfall transfers recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs tabular-nums">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Date / Time (PHT)</th>
                      <th className="px-3 py-2">Agent</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2">Reference #</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2">Note</th>
                      <th className="px-3 py-2">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {sortedTransfers.slice(0, 50).map((tr) => (
                      <tr key={tr.id}>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {formatPhilippineDateTime(tr.transferredAt)}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {tr.agentName}{' '}
                          {tr.agentCode ? (
                            <span className="font-mono text-[10px] text-slate-500">
                              {tr.agentCode}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                            {tr.method}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                          {tr.referenceNumber || '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-blue-900">
                          {formatMoney(tr.amount)}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {tr.note || '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                          {tr.recordedBy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Carryover Daily History */}
      <div className="mt-3 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setShowHistory((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
        >
          <span className="inline-flex items-center gap-1.5">
            <History className="h-4 w-4 text-slate-600" aria-hidden="true" />
            Carryover Daily History ({sortedHistory.length})
          </span>
          {showHistory ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {showHistory && (
          <div className="mt-2">
            {sortedHistory.length === 0 ? (
              <p className="px-2 py-3 text-xs text-slate-500">
                No closed days archived yet. Daily sales move here at 11:59 PM PHT while remaining balance carries forward.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs tabular-nums">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Agent</th>
                      <th className="px-3 py-2 text-right">Prev Bal</th>
                      <th className="px-3 py-2 text-right">Gross</th>
                      <th className="px-3 py-2 text-right">Comm (10%)</th>
                      <th className="px-3 py-2 text-right">Net</th>
                      <th className="px-3 py-2 text-right">Admin Transferred</th>
                      <th className="px-3 py-2 text-right">Remitted</th>
                      <th className="px-3 py-2 text-right">Carried Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {sortedHistory.slice(0, 30).map((h) => (
                      <tr key={h.id}>
                        <td className="px-3 py-2 font-mono text-slate-700">
                          {h.date}
                          {h.isAutoClosed ? (
                            <span className="ml-1 text-[10px] text-slate-500">
                              (auto)
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {h.agentName}{' '}
                          {h.agentCode ? (
                            <span className="font-mono text-[10px] text-slate-500">
                              {h.agentCode}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[11px] whitespace-nowrap">
                          {h.previousBalance < 0
                            ? `Admin owed ${formatMoney(Math.abs(h.previousBalance))}`
                            : formatMoney(h.previousBalance)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatMoney(h.grossSales)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-amber-800">
                          {formatMoney(h.commission)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-blue-900">
                          {formatMoney(h.netRemit)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-blue-900">
                          {formatMoney(h.adminTransferred ?? 0)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatMoney(h.remitted)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[11px] whitespace-nowrap">
                          {renderSignedBalanceLabel(h.remainingBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Record Admin Transfer Modal */}
      {transferAgentRow && onRecordAdminTransfer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Record Admin Transfer for ${transferAgentRow.agentName}`}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Record Admin Transfer
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  To: <strong>{transferAgentRow.agentName}</strong>
                  {transferAgentRow.agentCode ? ` (${transferAgentRow.agentCode})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={closeTransferModal}
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs text-orange-950">
              <p className="font-semibold">
                Pending Shortfall:{' '}
                <span className="font-mono text-orange-700">
                  {formatMoney(transferAgentRow.adminToTransferPending)}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-orange-900">
                Admin transfer is NOT sales and has NO commission. Excess over shortfall becomes Agent To Remit.
              </p>
            </div>

            {transferError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{transferError}</span>
              </div>
            )}

            <form onSubmit={handleTransferSubmit} noValidate className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="admin-transfer-amount"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Amount
                </label>
                <input
                  id="admin-transfer-amount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="Enter transfer amount"
                  className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-mono text-base font-bold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-800">
                  Method
                </span>
                <div className="mt-1 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
                  {TRANSFER_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTransferMethod(m)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                        transferMethod === m
                          ? 'bg-blue-700 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white/70'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-transfer-ref"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Reference Number (optional)
                </label>
                <input
                  id="admin-transfer-ref"
                  type="text"
                  value={transferRef}
                  onChange={(e) => setTransferRef(e.target.value)}
                  placeholder="e.g., GCash Ref #123456789"
                  className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-transfer-datetime"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Date / Time (PHT)
                </label>
                <input
                  id="admin-transfer-datetime"
                  type="datetime-local"
                  value={transferDateTime}
                  onChange={(e) => setTransferDateTime(e.target.value)}
                  className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-transfer-note"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Note (optional)
                </label>
                <input
                  id="admin-transfer-note"
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="e.g., Shortfall cover for 3D winner"
                  className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeTransferModal}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-orange-600 px-5 text-xs font-semibold text-white hover:bg-orange-700"
                >
                  Save Admin Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Agent Tickets Today Modal */}
      {selectedAgentRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedAgentRow.agentName} tickets for today`}
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedAgentRow.agentName}
                  {selectedAgentRow.agentCode ? (
                    <span className="ml-2 rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-blue-800">
                      {selectedAgentRow.agentCode}
                    </span>
                  ) : null}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {today} · {drawFilter === 'ALL' ? 'All Draws' : drawFilter} · Gross{' '}
                  {formatMoney(selectedAgentRow.grossSales)} · Comm{' '}
                  {formatMoney(selectedAgentRow.commission)} · Net{' '}
                  <strong>{formatMoney(selectedAgentRow.netRemit)}</strong> · Payout{' '}
                  {formatMoney(selectedAgentRow.payoutsPaid)} ·{' '}
                  {renderSignedBalanceLabel(selectedAgentRow.remainingBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAgentKey(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {selectedAgentTickets.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No tickets for this agent under the selected draw filter today.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {selectedAgentTickets.map((ticket) => {
                  const key = getTicketKey(ticket);
                  const bets = getTicketBets(ticket);
                  return (
                    <li key={key} className="py-3.5 first:pt-1 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-slate-900">
                              {ticket.id}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                              {ticket.drawTime ?? '2PM'}
                            </span>
                            <StatusBadge status={ticket.status} paid={ticket.paid} />
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                            Buyer: {ticket.buyerName || 'Walk-in'} · Total:{' '}
                            <strong className="font-mono text-slate-900">
                              {formatMoney(ticket.amount)}
                            </strong>
                            {ticket.prizeWon > 0 && (
                              <>
                                {' '}
                                · Prize:{' '}
                                <strong className="font-mono text-emerald-800">
                                  {formatMoney(ticket.prizeWon)}
                                </strong>
                              </>
                            )}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {bets.map((b) => (
                              <span
                                key={b.id}
                                className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                                  b.status === 'Voided'
                                    ? 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                                    : b.status === 'WINNING'
                                      ? 'border-emerald-200 bg-emerald-50 font-bold text-emerald-800'
                                      : b.status === 'Losing'
                                        ? 'border-red-200 bg-red-50 text-red-700'
                                        : 'border-slate-200 bg-white text-slate-800'
                                }`}
                              >
                                {b.chosenNumber} ({formatMoney(b.amount)})
                              </span>
                            ))}
                          </div>
                        </div>

                        {ticket.status === 'WINNING' && (
                          <div className="shrink-0">
                            {ticket.paid ? (
                              <span className="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                                Paid {ticket.paidAt ? `· ${formatPaidDateTime(ticket.paidAt)}` : ''}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handlePayFromModal(key)}
                                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                              >
                                Mark PAID
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
