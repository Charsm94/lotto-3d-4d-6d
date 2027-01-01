import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  DRAW_TIMES,
  type BetDraft,
  type BetType,
  type ClosedNumberRecord,
  type DrawGame,
  type DrawTime,
  type LimitSettings,
  type PrizeRates,
  type Ticket,
} from '../types';
import {
  buildBetTotalsBySlot,
  clearBuyDraft,
  findClosedNumberMatch,
  formatDurationShort,
  formatMoney,
  formatPhilippineClock,
  getAllowedGamesLabel,
  getDayScheduleSummary,
  getDefaultDrawTime,
  getDrawCutoffInfo,
  getGameBetLimitKey,
  getLast2GoverningGame,
  getMaxBetForGame,
  getNumberBetSlotKey,
  getNumberLimitStatus,
  getNumberScheduleError,
  getPrintStatus,
  getRequiredDigitsForGame,
  getScheduleRuleDescription,
  getScheduledGames,
  getTicketBets,
  getTicketKey,
  getTodayLocalDate,
  getVoidWindowInfo,
  loadBuyDraft,
  sanitizeLotteryNumberInput,
  saveBuyDraft,
} from '../storage';
import { StatusBadge } from './StatusBadge';
import { PrinterControlCard } from './PrinterControlCard';
import type { ThermalPrinterConnection } from '../thermalPrinter';

interface BuyTicketScreenProps {
  tickets: Ticket[];
  limits: LimitSettings;
  prizeRates: PrizeRates;
  nowMs: number;
  isCutoffExempt?: boolean;
  closedNumbers?: ClosedNumberRecord[];
  isDayClosed?: boolean;
  allUsersTodayBetTotals?: Map<string, number>;
  onBuyTicket: (input: {
    buyerName: string;
    buyerPhone: string;
    drawTime: DrawTime;
    bets: { chosenNumber: string; amount: number; betType: BetType }[];
  }) =>
    | { ok: true; ticket: Ticket; printed?: boolean; printWarning?: string }
    | { ok: false; error: string };
  onVoidTicket: (
    ticketId: string,
  ) => Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }>;
  onPrintTicket: (
    ticketId: string,
  ) => Promise<
    | { ok: true; isDuplicate: boolean; printCount: number }
    | { ok: false; error: string }
  >;
  onViewTickets: () => void;
  printerProps: {
    connection: ThermalPrinterConnection | null;
    isBusy: boolean;
    statusMessage: string;
    errorMessage: string;
    onConnectBluetooth: () => Promise<void>;
    onConnectUsb: () => Promise<void>;
    onDisconnect: () => Promise<void>;
    onTestPrint: () => Promise<void>;
  };
}

const AMOUNT_PRESETS = [10, 50, 100, 500];

function createEmptyBet(): BetDraft {
  return {
    key: `bet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    chosenNumber: '',
    amount: '',
    betType: 'exact',
    betGame: '3D',
  };
}

function hasDraftContent(
  buyerName: string,
  buyerPhone: string,
  betRows: BetDraft[],
): boolean {
  if (buyerName.trim() || buyerPhone.trim()) return true;
  return betRows.some((r) => r.chosenNumber.trim() || r.amount.trim());
}

export function BuyTicketScreen({
  tickets,
  limits,
  prizeRates,
  nowMs,
  isCutoffExempt = false,
  closedNumbers = [],
  isDayClosed = false,
  allUsersTodayBetTotals,
  onBuyTicket,
  onVoidTicket,
  onPrintTicket,
  onViewTickets,
  printerProps,
}: BuyTicketScreenProps) {
  const today = getTodayLocalDate(nowMs);
  const phClock = formatPhilippineClock(nowMs);
  const initialDraft = useMemo(() => loadBuyDraft(), []);

  const [buyerName, setBuyerName] = useState(
    () => initialDraft?.buyerName ?? '',
  );
  const [buyerPhone, setBuyerPhone] = useState(
    () => initialDraft?.buyerPhone ?? '',
  );
  const [drawTime, setDrawTime] = useState<DrawTime>(() =>
    initialDraft?.drawTime && DRAW_TIMES.includes(initialDraft.drawTime)
      ? initialDraft.drawTime
      : getDefaultDrawTime(),
  );
  const [betRows, setBetRows] = useState<BetDraft[]>(() =>
    initialDraft?.betRows?.length ? initialDraft.betRows : [createEmptyBet()],
  );
  const [error, setError] = useState('');
  const [savedTicketRef, setSavedTicketRef] = useState<{
    id: string;
    createdAt: string;
    docId?: string;
  } | null>(null);
  const [confirmVoidSaved, setConfirmVoidSaved] = useState(false);

  const savedTicket = useMemo(() => {
    if (!savedTicketRef) return null;
    return (
      tickets.find(
        (t) =>
          (savedTicketRef.docId && t.docId === savedTicketRef.docId) ||
          (t.id === savedTicketRef.id && t.createdAt === savedTicketRef.createdAt),
      ) ?? null
    );
  }, [savedTicketRef, tickets]);

  // Autosave unfinished entry draft into localStorage
  const isDirty = hasDraftContent(buyerName, buyerPhone, betRows);
  useEffect(() => {
    if (isDirty) {
      saveBuyDraft({
        buyerName,
        buyerPhone,
        drawTime,
        betRows,
        updatedAt: new Date().toISOString(),
      });
    } else {
      clearBuyDraft();
    }
  }, [buyerName, buyerPhone, drawTime, betRows, isDirty]);

  const cutoffInfo = getDrawCutoffInfo(today, drawTime, nowMs);
  const scheduledGames = getScheduledGames(today, drawTime);
  const last2Game = getLast2GoverningGame(today, drawTime);
  const allowedGamesLabel = getAllowedGamesLabel(today, drawTime);
  const scheduleRuleDesc = getScheduleRuleDescription(today, drawTime);

  const activeTodayTickets = useMemo(
    () => tickets.filter((t) => t.date === today && t.status !== 'Voided'),
    [tickets, today],
  );
  const todaySales = useMemo(
    () => activeTodayTickets.reduce((sum, t) => sum + t.amount, 0),
    [activeTodayTickets],
  );
  const dailyRemaining = Math.max(0, limits.dailyLimit - todaySales);
  const dailyPct =
    limits.dailyLimit > 0
      ? Math.min(100, Math.round((todaySales / limits.dailyLimit) * 100))
      : 0;

  const localSlotTotals = useMemo(
    () => buildBetTotalsBySlot(activeTodayTickets, today),
    [activeTodayTickets, today],
  );

  const combinedSlotTotals = useMemo(() => {
    if (!allUsersTodayBetTotals || allUsersTodayBetTotals.size === 0) {
      return localSlotTotals;
    }
    const merged = new Map<string, number>(allUsersTodayBetTotals);
    for (const [k, v] of localSlotTotals.entries()) {
      const globalVal = merged.get(k) ?? 0;
      if (v > globalVal) merged.set(k, v);
    }
    return merged;
  }, [allUsersTodayBetTotals, localSlotTotals]);

  const totalDraftAmount = useMemo(
    () =>
      betRows.reduce((sum, row) => {
        const val = Number(row.amount);
        return sum + (row.amount.trim() && Number.isFinite(val) && val > 0 ? val : 0);
      }, 0),
    [betRows],
  );

  const scheduleSummary = getDayScheduleSummary(today);

  const recentTickets = [...tickets]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4);

  function resolveRowBetOption(row: BetDraft): { betType: BetType; game: DrawGame } {
    if (row.betType === 'last2') {
      return { betType: 'last2', game: last2Game };
    }
    if (row.betType === 'exact' && row.betGame && scheduledGames.includes(row.betGame)) {
      return { betType: 'exact', game: row.betGame };
    }
    if (row.chosenNumber.length === 2 && !row.betType) {
      return { betType: 'last2', game: last2Game };
    }
    if (row.chosenNumber.length === 4 && scheduledGames.includes('4D')) {
      return { betType: 'exact', game: '4D' };
    }
    if (row.chosenNumber.length === 6 && scheduledGames.includes('6D')) {
      return { betType: 'exact', game: '6D' };
    }
    return { betType: 'exact', game: scheduledGames[0] ?? '3D' };
  }

  function updateBetRow(
    key: string,
    patch: Partial<Pick<BetDraft, 'chosenNumber' | 'amount' | 'betType' | 'betGame'>>,
  ) {
    setBetRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function handleAddBet() {
    setBetRows((prev) => [...prev, createEmptyBet()]);
  }

  function handleRemoveBet(key: string) {
    setBetRows((prev) =>
      prev.length > 1 ? prev.filter((r) => r.key !== key) : prev,
    );
  }

  function handleClearDraft() {
    setBuyerName('');
    setBuyerPhone('');
    setBetRows([createEmptyBet()]);
    setError('');
    clearBuyDraft();
  }

  function getNumberStatus(
    numberStr: string,
    rowBetType: BetType,
    targetDraw: DrawTime = drawTime,
  ) {
    const gameKey = getGameBetLimitKey(numberStr, rowBetType);
    const slotKey = getNumberBetSlotKey(targetDraw, gameKey, numberStr);
    const used = combinedSlotTotals.get(slotKey) ?? 0;
    const maxLimit = getMaxBetForGame(limits, gameKey);
    return getNumberLimitStatus(used, maxLimit);
  }

  function getPotentialWinLabel(
    rowBetType: BetType,
    rowGame: DrawGame,
    chosenNumber: string,
    amountStr: string,
  ): string | null {
    const requiredLen = rowBetType === 'last2' ? 2 : getRequiredDigitsForGame(rowGame);
    if (chosenNumber.length !== requiredLen) return null;
    const amt = Number(amountStr);
    if (rowBetType === 'last2') {
      const rate = prizeRates.last2;
      if (amountStr.trim() && Number.isFinite(amt) && amt > 0) {
        return `Last 2 (${last2Game}) win: ${formatMoney(amt * rate)} (×${formatMoney(rate)})`;
      }
      return `Last 2 (${last2Game}) rate: 1 → ${formatMoney(rate)}`;
    }
    const rate = prizeRates[rowGame];
    if (amountStr.trim() && Number.isFinite(amt) && amt > 0) {
      return `${rowGame} Exact win: ${formatMoney(amt * rate)} (×${formatMoney(rate)})`;
    }
    return `${rowGame} Exact rate: 1 → ${formatMoney(rate)}`;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setConfirmVoidSaved(false);

    if (isDayClosed) {
      setError(`Sales for ${today} are closed by Admin.`);
      return;
    }

    if (cutoffInfo.isClosed && !isCutoffExempt) {
      setError(
        `Cut-off reached: ticket sales for ${drawTime} closed at ${cutoffInfo.cutoffLabel} (15 minutes before draw).`,
      );
      return;
    }

    const trimmedName = buyerName.trim();
    const trimmedPhone = buyerPhone.trim();

    if (!trimmedName) {
      setError('Please enter Buyer Name.');
      return;
    }

    const parsedBets: { chosenNumber: string; amount: number; betType: BetType }[] = [];
    const draftAddedBySlot = new Map<string, { amount: number; gameKey: ReturnType<typeof getGameBetLimitKey>; numberStr: string }>();
    for (let i = 0; i < betRows.length; i += 1) {
      const row = betRows[i];
      const { betType: rowBetType, game: rowGame } = resolveRowBetOption(row);
      const requiredLen =
        rowBetType === 'last2' ? 2 : getRequiredDigitsForGame(rowGame);
      const trimmedNumber = row.chosenNumber.trim();
      const parsedAmount = Number(row.amount);
      const prefix = betRows.length > 1 ? `Bet #${i + 1}: ` : '';

      const schedErr = getNumberScheduleError(
        trimmedNumber,
        today,
        drawTime,
        rowBetType,
      );
      if (schedErr) {
        setError(`${prefix}${schedErr}`);
        return;
      }

      if (trimmedNumber.length !== requiredLen) {
        setError(
          `${prefix}${rowBetType === 'last2' ? 'Last 2' : `${rowGame} Exact`} must be exactly ${requiredLen} digits.`,
        );
        return;
      }

      if (findClosedNumberMatch(closedNumbers, trimmedNumber, drawTime, rowBetType)) {
        setError(`${prefix}Number closed by Admin.`);
        return;
      }

      if (!row.amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setError(`${prefix}Amount must be more than 0.`);
        return;
      }

      const gameKey = getGameBetLimitKey(trimmedNumber, rowBetType);
      const slotKey = getNumberBetSlotKey(drawTime, gameKey, trimmedNumber);
      const prevDraft = draftAddedBySlot.get(slotKey)?.amount ?? 0;
      const nextDraft = prevDraft + parsedAmount;
      draftAddedBySlot.set(slotKey, { amount: nextDraft, gameKey, numberStr: trimmedNumber });

      const status = getNumberStatus(trimmedNumber, rowBetType, drawTime);
      if (status.state === 'full' || status.used + nextDraft > status.limit) {
        setError(
          `Limit reached. Remaining allowed bet for this number is only ₱${formatMoney(status.remaining)}`,
        );
        return;
      }

      parsedBets.push({
        chosenNumber: trimmedNumber,
        amount: parsedAmount,
        betType: rowBetType,
      });
    }

    const result = onBuyTicket({
      buyerName: trimmedName,
      buyerPhone: trimmedPhone,
      drawTime,
      bets: parsedBets,
    });

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setSavedTicketRef({
      id: result.ticket.id,
      createdAt: result.ticket.createdAt,
      docId: result.ticket.docId,
    });
    if (result.printWarning) {
      setError(result.printWarning);
    }
    setBuyerName('');
    setBuyerPhone('');
    setBetRows([createEmptyBet()]);
    clearBuyDraft();
  }

  function handleVoidSavedClick() {
    if (!savedTicket) return;
    setError('');
    void onVoidTicket(getTicketKey(savedTicket)).then((res) => {
      setConfirmVoidSaved(false);
      if (!res.ok) {
        setError(res.error);
      }
    });
  }

  function handlePrintSavedClick() {
    if (!savedTicket) return;
    setError('');
    void onPrintTicket(getTicketKey(savedTicket)).then((res) => {
      if (!res.ok) {
        setError(res.error);
      }
    });
  }

  const savedBets = savedTicket ? getTicketBets(savedTicket) : [];
  const savedVoidInfo = savedTicket ? getVoidWindowInfo(savedTicket, nowMs) : null;
  const savedPrintStatus = savedTicket ? getPrintStatus(savedTicket) : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Main Form Column */}
      <section className="lg:col-span-7">
        <PrinterControlCard {...printerProps} />
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Buy Ticket
              </h1>
              <p className="mt-1 text-sm text-slate-600">{scheduleSummary}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-blue-700 tabular-nums">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Philippine Time: {phClock} ({today})
              </p>
            </div>
            {isDirty && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Draft autosaved</span>
                <button
                  type="button"
                  onClick={handleClearDraft}
                  className="font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900 whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {savedTicket && (
            <div
              role="status"
              className={`mb-6 rounded-xl border p-4 ${
                savedTicket.status === 'Voided'
                  ? 'border-slate-300 bg-slate-100'
                  : 'border-emerald-200 bg-emerald-50'
              }`}
            >
              <div className="flex items-start gap-3">
                {savedTicket.status === 'Voided' ? (
                  <Ban
                    className="mt-0.5 h-5 w-5 shrink-0 text-slate-600"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-base font-semibold ${
                      savedTicket.status === 'Voided'
                        ? 'text-slate-900'
                        : 'text-emerald-900'
                    }`}
                  >
                    {savedTicket.status === 'Voided'
                      ? 'Ticket Voided'
                      : 'Ticket Saved! Good Luck!'}
                  </p>
                  <div
                    className={`mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums ${
                      savedTicket.status === 'Voided'
                        ? 'text-slate-700'
                        : 'text-emerald-800'
                    }`}
                  >
                    <span className="font-mono font-semibold">{savedTicket.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{savedTicket.buyerName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{savedTicket.drawTime ?? drawTime}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {savedBets.length} {savedBets.length === 1 ? 'bet' : 'bets'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Total {formatMoney(savedTicket.amount)}</span>
                  </div>
                  <div
                    className={`mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums ${
                      savedTicket.status === 'Voided'
                        ? 'text-slate-600'
                        : 'text-emerald-900'
                    }`}
                  >
                    {savedBets.map((b) => (
                      <span key={b.id}>
                        <strong className="font-mono font-bold">{b.chosenNumber}</strong>{' '}
                        ({formatMoney(b.amount)})
                      </span>
                    ))}
                  </div>

                  {savedTicket.status !== 'Voided' && savedPrintStatus && (
                    <p className="mt-2 text-xs font-medium text-emerald-800">
                      {savedPrintStatus.printCount === 0
                        ? 'Not printed yet.'
                        : savedPrintStatus.printCount === 1
                          ? 'Printed (Original) · next print adds * RE-PRINT COPY *.'
                          : `Printed ${savedPrintStatus.printCount} times (next print adds * RE-PRINT COPY *).`}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {savedTicket.status !== 'Voided' && (
                      <button
                        type="button"
                        onClick={handlePrintSavedClick}
                        disabled={printerProps.isBusy}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                      >
                        <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        RE-PRINT
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onViewTickets}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 text-sm font-semibold underline underline-offset-4 whitespace-nowrap ${
                        savedTicket.status === 'Voided'
                          ? 'text-slate-800 hover:text-slate-600'
                          : 'text-emerald-900 hover:text-emerald-700'
                      }`}
                    >
                      View in Tickets
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </button>

                    {savedBets.length === 1 && savedVoidInfo?.agentCanVoid && (
                      confirmVoidSaved ? (
                        <span className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleVoidSavedClick}
                            className="min-h-[36px] rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                          >
                            Confirm Void
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmVoidSaved(false)}
                            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmVoidSaved(true)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap tabular-nums"
                        >
                          Void ({formatDurationShort(savedVoidInfo.agentRemainingMs)}
                          {savedVoidInfo.agentDeadlineType === 'cutoff' ? ' cut-off' : ''})
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {isDayClosed && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900"
            >
              <Ban
                className="mt-0.5 h-5 w-5 shrink-0 text-red-700"
                aria-hidden="true"
              />
              <span>Sales for today ({today}) are closed by Admin.</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
            >
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-red-700"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {/* Draw Time Selector with 30-min Cutoff */}
            <div>
              <span className="block text-sm font-semibold text-slate-800">
                Draw Time
              </span>
              <div
                role="group"
                aria-label="Select draw time"
                className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
              >
                {DRAW_TIMES.map((time) => {
                  const active = drawTime === time;
                  const info = getDrawCutoffInfo(today, time, nowMs);
                  return (
                    <button
                      key={time}
                      type="button"
                      onClick={() => {
                        setDrawTime(time);
                        setError('');
                      }}
                      className={`flex min-h-[50px] flex-col items-center justify-center rounded-lg px-2 py-1 text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? info.isClosed
                            ? 'bg-white text-red-700 shadow-sm'
                            : 'bg-white text-blue-700 shadow-sm'
                          : info.isClosed
                            ? 'text-slate-400 hover:text-slate-600'
                            : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>{time}</span>
                      <span className="text-[11px] font-medium tabular-nums">
                        {info.isClosed
                          ? 'Closed'
                          : `Cut-off ${info.cutoffLabel}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {cutoffInfo.isClosed ? (
                <div
                  className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                    isCutoffExempt
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Cut-off reached for {drawTime} (closed at {cutoffInfo.cutoffLabel}, 15 min before draw).
                    {isCutoffExempt
                      ? ' Test account: ticket creation allowed for testing.'
                      : ' Tickets cannot be created for this draw.'}
                  </span>
                </div>
              ) : (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Cut-off in {formatDurationShort(cutoffInfo.msUntilCutoff)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Allowed: <strong className="font-semibold text-slate-800">{allowedGamesLabel}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Draw: <strong className="font-semibold text-slate-800">{scheduleRuleDesc}</strong>
                  </span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="buyer-name"
                className="block text-sm font-semibold text-slate-800"
              >
                Buyer Name
              </label>
              <input
                id="buyer-name"
                type="text"
                autoComplete="name"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Enter buyer name"
                className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="buyer-phone"
                className="block text-sm font-semibold text-slate-800"
              >
                Buyer Number <span className="font-normal text-slate-500">(phone)</span>
              </label>
              <input
                id="buyer-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                placeholder="Optional phone number"
                className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            {/* Bet Rows */}
            <div className="space-y-4">
              {betRows.map((row, index) => {
                const isFirst = index === 0;
                const numberId = isFirst ? 'chosen-number' : `chosen-number-${index + 1}`;
                const amountId = isFirst ? 'bet-amount' : `bet-amount-${index + 1}`;
                const { betType: rowBetType, game: rowGame } = resolveRowBetOption(row);
                const requiredLen =
                  rowBetType === 'last2' ? 2 : getRequiredDigitsForGame(rowGame);
                const typeLabel =
                  rowBetType === 'last2'
                    ? `Last 2 (from ${last2Game})`
                    : `${rowGame} Exact`;
                const schedError =
                  row.chosenNumber.length > 0 && row.chosenNumber.length !== requiredLen
                    ? getNumberScheduleError(row.chosenNumber, today, drawTime, rowBetType)
                    : null;
                const isAllowed =
                  row.chosenNumber.length === requiredLen && !schedError;
                const closedMatch = isAllowed
                  ? findClosedNumberMatch(
                      closedNumbers,
                      row.chosenNumber,
                      drawTime,
                      rowBetType,
                    )
                  : null;
                const limitStatus = isAllowed
                  ? getNumberStatus(row.chosenNumber, rowBetType, drawTime)
                  : null;
                const isNumberFull = limitStatus?.state === 'full';
                const isNumberAlmostFull = limitStatus?.state === 'warning';
                const potentialWin = getPotentialWinLabel(
                  rowBetType,
                  rowGame,
                  row.chosenNumber,
                  row.amount,
                );

                return (
                  <div
                    key={row.key}
                    className={
                      betRows.length > 1
                        ? 'border-t border-slate-200 pt-4 first:border-t-0 first:pt-0'
                        : ''
                    }
                  >
                    {betRows.length > 1 && (
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-600">
                          Bet #{index + 1} · {typeLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveBet(row.key)}
                          aria-label={`Remove bet ${index + 1}`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Remove
                        </button>
                      </div>
                    )}

                    {/* Bet Type selector: ONLY allowed types for selected schedule */}
                    <div className="mb-3">
                      <span className="block text-xs font-semibold text-slate-700">
                        Bet Type ({drawTime})
                      </span>
                      <div
                        role="group"
                        aria-label={`Bet type for bet ${index + 1}`}
                        className={`mt-1 grid gap-1.5 rounded-xl bg-slate-100 p-1 ${
                          scheduledGames.length > 1 ? 'grid-cols-3' : 'grid-cols-2'
                        }`}
                      >
                        {scheduledGames.map((g) => {
                          const gDigits = getRequiredDigitsForGame(g);
                          const isSelected = rowBetType === 'exact' && rowGame === g;
                          return (
                            <button
                              key={g}
                              type="button"
                              onClick={() =>
                                updateBetRow(row.key, {
                                  betType: 'exact',
                                  betGame: g,
                                  chosenNumber: row.chosenNumber.slice(0, gDigits),
                                })
                              }
                              className={`min-h-[40px] rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
                                isSelected
                                  ? 'bg-white text-blue-700 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {g} Exact ({gDigits}d)
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            updateBetRow(row.key, {
                              betType: 'last2',
                              betGame: last2Game,
                              chosenNumber: row.chosenNumber.slice(-2),
                            })
                          }
                          className={`min-h-[40px] rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
                            rowBetType === 'last2'
                              ? 'bg-white text-blue-700 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Last 2 ({last2Game})
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={numberId}
                          className="block text-sm font-semibold text-slate-800"
                        >
                          Chosen Number ({typeLabel})
                        </label>
                        <input
                          id={numberId}
                          type="text"
                          inputMode="numeric"
                          maxLength={requiredLen}
                          value={row.chosenNumber}
                          onChange={(e) =>
                            updateBetRow(row.key, {
                              chosenNumber: sanitizeLotteryNumberInput(
                                e.target.value,
                              ).slice(0, requiredLen),
                            })
                          }
                          placeholder={`${requiredLen} digits`}
                          className={`mt-1.5 block min-h-[56px] w-full rounded-xl border px-3 text-center font-mono text-2xl font-bold tracking-[0.14em] text-slate-900 placeholder:tracking-normal placeholder:text-base placeholder:font-medium placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 tabular-nums ${
                            schedError || closedMatch || isNumberFull
                              ? 'border-red-400 bg-red-50 focus:border-red-600 focus:ring-red-600/20'
                              : isNumberAlmostFull
                                ? 'border-amber-400 bg-amber-50 focus:border-amber-600 focus:ring-amber-600/20'
                                : 'border-slate-300 bg-slate-50 focus:border-blue-700 focus:ring-blue-700/20'
                          }`}
                        />
                        {schedError ? (
                          <p className="mt-1.5 text-xs font-semibold text-red-700">
                            {schedError}
                          </p>
                        ) : closedMatch ? (
                          <p className="mt-1.5 text-xs font-semibold text-red-700">
                            Number closed by Admin.
                          </p>
                        ) : isNumberFull ? (
                          <p className="mt-1.5 text-xs font-semibold text-red-700 tabular-nums">
                            Number full, remaining ₱0
                          </p>
                        ) : isNumberAlmostFull && limitStatus ? (
                          <p className="mt-1.5 text-xs font-semibold text-amber-700 tabular-nums">
                            Number almost full, remaining ₱{formatMoney(limitStatus.remaining)}
                          </p>
                        ) : isAllowed && limitStatus ? (
                          <p className="mt-1.5 text-xs font-medium text-emerald-700 tabular-nums">
                            Remaining allowed bet for this number: ₱{formatMoney(limitStatus.remaining)}
                          </p>
                        ) : (
                          <p className="mt-1.5 text-xs text-slate-500">
                            Enter {requiredLen} digits
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={amountId}
                          className="block text-sm font-semibold text-slate-800"
                        >
                          Amount
                        </label>
                        <input
                          id={amountId}
                          type="number"
                          inputMode="decimal"
                          min="1"
                          step="any"
                          value={row.amount}
                          onChange={(e) =>
                            updateBetRow(row.key, { amount: e.target.value })
                          }
                          placeholder="10"
                          className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-center font-mono text-2xl font-bold text-slate-900 placeholder:text-slate-300 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                        />
                        <div className="mt-2 grid grid-cols-4 gap-1.5">
                          {AMOUNT_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                updateBetRow(row.key, { amount: String(preset) })
                              }
                              className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 active:scale-[0.98] tabular-nums whitespace-nowrap"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        {potentialWin && (
                          <p className="mt-1.5 text-xs font-medium text-emerald-700 tabular-nums">
                            {potentialWin}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={handleAddBet}
                disabled={isDayClosed || (cutoffInfo.isClosed && !isCutoffExempt)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-400 bg-blue-50/50 px-4 text-sm font-semibold text-blue-800 transition-colors hover:border-blue-600 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.99]"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                Add Number &amp; Amount
              </button>
            </div>

            {betRows.length > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm tabular-nums">
                <span className="font-medium text-slate-600">
                  Ticket total ({betRows.length} bets)
                </span>
                <span className="font-mono text-lg font-bold text-slate-900">
                  {formatMoney(totalDraftAmount)}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={isDayClosed || (cutoffInfo.isClosed && !isCutoffExempt) || printerProps.isBusy}
              className="mt-2 flex min-h-[54px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-400 active:scale-[0.99]"
            >
              {isDayClosed
                ? 'Day Closed by Admin'
                : cutoffInfo.isClosed && !isCutoffExempt
                  ? `Cut-off Closed (${drawTime})`
                  : betRows.length > 1
                    ? `SAVE + PRINT (${betRows.length} bets)${cutoffInfo.isClosed ? ' [TEST]' : ''}`
                    : `SAVE + PRINT${cutoffInfo.isClosed ? ' [TEST]' : ''}`}
            </button>
          </form>
        </div>
      </section>

      {/* Secondary Counter Overview Column */}
      <aside className="space-y-5 lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Today&apos;s Prize Rates (per 1 bet)
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 text-sm tabular-nums">
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs text-slate-500">Last 2</p>
              <p className="font-mono text-lg font-bold text-slate-900">
                {formatMoney(prizeRates.last2)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs text-slate-500">3D</p>
              <p className="font-mono text-lg font-bold text-slate-900">
                {formatMoney(prizeRates['3D'])}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs text-slate-500">4D</p>
              <p className="font-mono text-lg font-bold text-slate-900">
                {formatMoney(prizeRates['4D'])}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs text-slate-500">6D</p>
              <p className="font-mono text-lg font-bold text-slate-900">
                {formatMoney(prizeRates['6D'])}
              </p>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600 space-y-1">
            <p>
              <strong className="font-semibold text-slate-800">2PM &amp; 5PM daily:</strong> 3D Exact, Last 2 (from 3D)
            </p>
            <p>
              <strong className="font-semibold text-slate-800">9PM Mon / Wed / Fri:</strong> 3D Exact, 4D Exact, Last 2 (from 4D only)
            </p>
            <p>
              <strong className="font-semibold text-slate-800">9PM Tue / Thu / Sat:</strong> 3D Exact, 6D Exact, Last 2 (from 6D only)
            </p>
            <p>
              <strong className="font-semibold text-slate-800">9PM Sunday:</strong> 3D Exact, Last 2 (from 3D)
            </p>
            <p>
              <strong className="font-semibold text-slate-800">Cut-off:</strong> 15 min before every draw
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Today&apos;s Counter
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{today}</p>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Sales Today</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatMoney(todaySales)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tickets Today</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {activeTodayTickets.length}
              </p>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span>Daily limit remaining</span>
              <span className="font-mono font-semibold text-slate-900">
                ₱{formatMoney(dailyRemaining)}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  dailyPct >= 90 ? 'bg-red-600' : dailyPct >= 70 ? 'bg-amber-500' : 'bg-blue-700'
                }`}
                style={{ width: `${dailyPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Tickets
            </h2>
            {tickets.length > 0 && (
              <button
                type="button"
                onClick={onViewTickets}
                className="min-h-[36px] text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                See all ({tickets.length})
              </button>
            )}
          </div>

          {recentTickets.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              No tickets issued yet. Fill in the form to create your first ticket.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {recentTickets.map((ticket) => {
                const bets = getTicketBets(ticket);
                const extraCount = bets.length - 1;
                return (
                  <li
                    key={getTicketKey(ticket)}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-10 min-w-[68px] shrink-0 items-center justify-center rounded-lg px-2 font-mono text-sm font-bold tabular-nums ${
                          ticket.status === 'Voided'
                            ? 'bg-slate-100 text-slate-400 line-through'
                            : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        {bets[0].chosenNumber}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {ticket.buyerName}
                        </p>
                        <p className="truncate text-xs text-slate-500 tabular-nums">
                          {ticket.id}
                          {ticket.drawTime ? ` · ${ticket.drawTime}` : ''}
                          {extraCount > 0 ? ` · +${extraCount} more` : ''} ·{' '}
                          {formatMoney(ticket.amount)}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={ticket.status} paid={ticket.paid} />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
