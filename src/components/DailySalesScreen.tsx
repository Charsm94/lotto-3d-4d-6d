import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  ShieldAlert,
} from 'lucide-react';
import type { DailySalesRecord, MatchTier, Ticket } from '../types';
import {
  COMMISSION_RATE,
  formatMoney,
  getTodayLocalDate,
  roundMoney,
} from '../storage';

interface DailySalesScreenProps {
  agentCode: string;
  agentName: string;
  tickets: Ticket[];
  dailySales: DailySalesRecord[];
  nowMs: number;
  sheetsConnected: boolean;
  onSaveDailySales: (input: {
    date: string;
    gross: number;
    hasWinner: boolean;
    winnerName: string;
    winnerGame: MatchTier | '';
    winnerPayout: number;
    yesterdayRemitInput: number | null;
  }) => Promise<{ ok: true; record: DailySalesRecord; synced: boolean } | { ok: false; error: string }>;
}

const WINNER_GAMES: MatchTier[] = ['Last 2', '3D', '4D', '6D'];

export function DailySalesScreen({
  agentCode,
  agentName,
  tickets,
  dailySales,
  nowMs,
  sheetsConnected,
  onSaveDailySales,
}: DailySalesScreenProps) {
  const today = getTodayLocalDate(nowMs);
  const [date, setDate] = useState(today);
  const [grossInput, setGrossInput] = useState('');
  const [hasWinner, setHasWinner] = useState(false);
  const [winnerName, setWinnerName] = useState('');
  const [winnerGame, setWinnerGame] = useState<MatchTier>('3D');
  const [winnerAmountInput, setWinnerAmountInput] = useState('');
  const [yesterdayRemitInput, setYesterdayRemitInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const previousRecord = dailySales[0] ?? null;
  const requiresCarryOver = previousRecord !== null;

  const todayTicketSales = useMemo(() => {
    return roundMoney(
      tickets
        .filter((t) => t.date === date && t.status !== 'Voided')
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0),
    );
  }, [tickets, date]);

  const grossVal = Number(grossInput);
  const gross = Number.isFinite(grossVal) && grossVal > 0 ? roundMoney(grossVal) : 0;
  const commission = roundMoney(gross * COMMISSION_RATE);
  const net = roundMoney(gross - commission);
  const winnerPayoutVal = hasWinner ? Number(winnerAmountInput) : 0;
  const winnerPayout =
    hasWinner && Number.isFinite(winnerPayoutVal) && winnerPayoutVal > 0
      ? roundMoney(winnerPayoutVal)
      : 0;
  const amountToRemit = roundMoney(net - winnerPayout);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (!date) {
      setFeedback({ type: 'error', message: 'Please select a date.' });
      return;
    }

    if (!grossInput.trim() || !Number.isFinite(grossVal) || grossVal <= 0) {
      setFeedback({
        type: 'error',
        message: 'Please enter a valid Gross Sales amount greater than 0.',
      });
      return;
    }

    if (hasWinner) {
      if (!winnerName.trim()) {
        setFeedback({ type: 'error', message: 'Please enter Winner Name.' });
        return;
      }
      if (
        !winnerAmountInput.trim() ||
        !Number.isFinite(winnerPayoutVal) ||
        winnerPayoutVal <= 0
      ) {
        setFeedback({
          type: 'error',
          message: 'Please enter a valid Winner Payout Amount greater than 0.',
        });
        return;
      }
    }

    let parsedYesterdayRemit: number | null = null;
    if (requiresCarryOver) {
      if (!yesterdayRemitInput.trim()) {
        setFeedback({
          type: 'error',
          message:
            "Carry Over Validation required: please enter Yesterday's Amount To Remit.",
        });
        return;
      }
      const val = Number(yesterdayRemitInput);
      if (!Number.isFinite(val)) {
        setFeedback({
          type: 'error',
          message: "Please enter a valid number for Yesterday's Amount To Remit.",
        });
        return;
      }
      parsedYesterdayRemit = roundMoney(val);
    }

    setIsSubmitting(true);
    try {
      const res = await onSaveDailySales({
        date,
        gross,
        hasWinner,
        winnerName: hasWinner ? winnerName.trim() : '',
        winnerGame: hasWinner ? winnerGame : '',
        winnerPayout: hasWinner ? winnerPayout : 0,
        yesterdayRemitInput: parsedYesterdayRemit,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }

      const balLabel =
        res.record.amountToRemit < 0
          ? `Admin To Transfer: ${formatMoney(Math.abs(res.record.amountToRemit))}`
          : `Agent To Remit: ${formatMoney(res.record.amountToRemit)}`;
      setFeedback({
        type: 'success',
        message: res.synced
          ? `Daily Sales saved! ${balLabel} (synced to Google Sheets).`
          : `Daily Sales saved! ${balLabel}.`,
      });
      setGrossInput('');
      setHasWinner(false);
      setWinnerName('');
      setWinnerAmountInput('');
      setYesterdayRemitInput('');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Daily Sales
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Gross − Commission (10%) = Net. Net − Winner Payout = Agent To Remit (or Admin To Transfer if negative).
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          {sheetsConnected ? 'Sheets auto-sync ON' : 'Saved locally (connect Sheets in Admin)'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7">
          <h2 className="text-lg font-bold text-slate-900">
            New Daily Sales Entry
          </h2>
          {(agentName || agentCode) && (
            <p className="mt-0.5 text-xs text-slate-500">
              Agent: {agentName || 'Agent'}
              {agentCode ? (
                <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                  {agentCode}
                </span>
              ) : null}
            </p>
          )}

          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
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

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-5">
            {/* Carry Over Validation */}
            <div
              className={`rounded-xl border p-4 ${
                requiresCarryOver
                  ? 'border-amber-300 bg-amber-50/70'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex items-start gap-2">
                <ShieldAlert
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    requiresCarryOver ? 'text-amber-700' : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="yesterday-remit"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Carry Over Check: Yesterday&apos;s Amount To Remit
                  </label>
                  {requiresCarryOver ? (
                    <>
                      <p className="mt-0.5 text-xs text-amber-900">
                        Enter the Amount To Remit from your previous entry (
                        {previousRecord.date}). Saving is blocked if the amount does not match.
                      </p>
                      <input
                        id="yesterday-remit"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        value={yesterdayRemitInput}
                        onChange={(e) => setYesterdayRemitInput(e.target.value)}
                        placeholder="Enter yesterday's Amount To Remit"
                        className="mt-2.5 block min-h-[46px] w-full rounded-xl border border-amber-300 bg-white px-3.5 font-mono text-base font-bold text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                      />
                    </>
                  ) : (
                    <p className="mt-0.5 text-xs text-slate-600">
                      First Daily Sales entry — no previous Amount To Remit to verify yet.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sales-date"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Date
                </label>
                <input
                  id="sales-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sales-gross"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Gross Sales
                  </label>
                  {todayTicketSales > 0 && (
                    <button
                      type="button"
                      onClick={() => setGrossInput(String(todayTicketSales))}
                      className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Use tickets ({formatMoney(todayTicketSales)})
                    </button>
                  )}
                </div>
                <input
                  id="sales-gross"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={grossInput}
                  onChange={(e) => setGrossInput(e.target.value)}
                  placeholder="Enter gross sales"
                  className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 font-mono text-lg font-bold text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                />
              </div>
            </div>

            {/* Winner Yes / No */}
            <div>
              <span className="block text-sm font-semibold text-slate-800">
                Winner?
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setHasWinner(false)}
                  className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                    !hasWinner
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => setHasWinner(true)}
                  className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                    hasWinner
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Yes
                </button>
              </div>
            </div>

            {hasWinner && (
              <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                <div>
                  <label
                    htmlFor="winner-name"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Winner Name
                  </label>
                  <input
                    id="winner-name"
                    type="text"
                    value={winnerName}
                    onChange={(e) => setWinnerName(e.target.value)}
                    placeholder="Enter winner full name"
                    className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">
                      Game
                    </span>
                    <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-xl bg-white p-1 border border-slate-200">
                      {WINNER_GAMES.map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setWinnerGame(g)}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                            winnerGame === g
                              ? 'bg-emerald-700 text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="winner-payout-amount"
                      className="block text-sm font-semibold text-slate-800"
                    >
                      Winner Payout Amount
                    </label>
                    <input
                      id="winner-payout-amount"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={winnerAmountInput}
                      onChange={(e) => setWinnerAmountInput(e.target.value)}
                      placeholder="0"
                      className="mt-1.5 block min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-base font-bold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Live Calculation Summary */}
            <dl className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm tabular-nums">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Gross</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {formatMoney(gross)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Commission (10%)</dt>
                <dd className="font-mono font-semibold text-amber-800">
                  − {formatMoney(commission)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                <dt className="font-semibold text-slate-900">Net</dt>
                <dd className="font-mono font-bold text-slate-900">
                  {formatMoney(net)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Winner Payout</dt>
                <dd className="font-mono font-semibold text-red-700">
                  − {formatMoney(winnerPayout)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                <dt
                  className={`font-bold ${
                    amountToRemit < 0 ? 'text-orange-700' : 'text-emerald-900'
                  }`}
                >
                  {amountToRemit < 0 ? 'Admin To Transfer' : 'Agent To Remit'}
                </dt>
                <dd
                  className={`font-mono text-xl font-bold ${
                    amountToRemit < 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {formatMoney(Math.abs(amountToRemit))}
                </dd>
              </div>
            </dl>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-400"
            >
              {isSubmitting ? 'Saving…' : 'Save Daily Sales'}
            </button>
          </form>
        </section>

        {/* Saved Daily Sales History */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-5">
          <h2 className="text-lg font-bold text-slate-900">
            Saved Daily Sales ({dailySales.length})
          </h2>

          {dailySales.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              No Daily Sales entries recorded yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm tabular-nums">
              {dailySales.map((rec) => {
                const totalPayout = roundMoney(
                  rec.winnerPayout + rec.adminDeductedPayout,
                );
                return (
                  <li key={rec.id} className="py-3.5 first:pt-1 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{rec.date}</p>
                        <p className="text-xs text-slate-500">
                          {rec.agentName || 'Agent'}
                          {rec.agentCode ? ` (${rec.agentCode})` : ''}
                          {rec.carryOverVerified ? ' · Carry over verified' : ''}
                        </p>
                      </div>
                      <p
                        className={`font-mono text-base font-bold ${
                          rec.amountToRemit < 0 ? 'text-orange-700' : 'text-emerald-800'
                        }`}
                      >
                        {rec.amountToRemit < 0
                          ? `Admin To Transfer: ${formatMoney(Math.abs(rec.amountToRemit))}`
                          : `Agent To Remit: ${formatMoney(rec.amountToRemit)}`}
                      </p>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Gross {formatMoney(rec.gross)} · Comm {formatMoney(rec.commission)} · Net{' '}
                      {formatMoney(rec.net)}
                      {totalPayout > 0 ? ` · Payout −${formatMoney(totalPayout)}` : ''}
                    </p>
                    {rec.hasWinner && (
                      <p className="mt-0.5 text-xs font-medium text-emerald-800">
                        Winner: {rec.winnerName} ({rec.winnerGame}) ·{' '}
                        {formatMoney(rec.winnerPayout)}
                      </p>
                    )}
                    {rec.adminDeductedPayout > 0 && (
                      <p className="mt-0.5 text-xs font-medium text-amber-800">
                        Admin deducted: −{formatMoney(rec.adminDeductedPayout)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
