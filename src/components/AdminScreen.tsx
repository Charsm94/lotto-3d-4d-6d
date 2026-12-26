import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_PRIZE_RATES,
  DRAW_TIMES,
  type DayCloseRecord,
  type DrawGame,
  type DrawResult,
  type DrawTime,
  type LimitSettings,
  type MatchTier,
  type PayoutRecord,
  type PrizeRates,
  type Ticket,
} from '../types';
import {
  evaluateBetAgainstDraw,
  formatDurationShort,
  formatMoney,
  formatTimeShort,
  getDayName,
  getDayScheduleSummary,
  getDefaultDrawTime,
  getLast2GoverningGame,
  getRequiredDigitsForGame,
  getScheduledGames,
  getTicketBets,
  getTodayLocalDate,
  getVoidWindowInfo,
  isLast2GoverningDraw,
  sanitizeLotteryNumberInput,
} from '../storage';
import { StatusBadge } from './StatusBadge';
import { GoogleSheetsCard } from './GoogleSheetsCard';

const PRIZE_RATE_FIELDS: {
  key: keyof PrizeRates;
  id: string;
  label: string;
  helper: string;
}[] = [
  { key: 'last2', id: 'prize-tier-2', label: 'Last 2', helper: 'per 1 bet' },
  { key: '3D', id: 'prize-tier-3', label: '3D', helper: 'per 1 bet' },
  { key: '4D', id: 'prize-tier-4', label: '4D', helper: 'per 1 bet' },
  { key: '6D', id: 'prize-tier-6', label: '6D', helper: 'per 1 bet' },
];

const TIER_SUMMARY_KEYS: MatchTier[] = ['Last 2', '3D', '4D', '6D'];

interface AdminScreenProps {
  unlocked: boolean;
  adminEmail: string;
  authChecking: boolean;
  authError: string;
  onAdminSignIn: (
    email: string,
    password: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onAdminSignOut: () => Promise<void>;
  tickets: Ticket[];
  payouts: PayoutRecord[];
  dayCloses: DayCloseRecord[];
  draws: DrawResult[];
  limits: LimitSettings;
  prizeRates: PrizeRates;
  nowMs: number;
  onSaveDrawResult: (input: {
    drawDate: string;
    drawTime: DrawTime;
    drawGame: DrawGame;
    winningNumber: string;
    prizeRates: PrizeRates;
  }) => {
    ok: true;
    draw: DrawResult;
    checkedCount: number;
    winnersCount: number;
    totalEstimatedPayout: number;
  } | { ok: false; error: string };
  onAddPastDrawResult: (input: {
    drawGame: DrawGame;
    drawDate: string;
    winningNumber: string;
    prizeAmount: number;
    winnersCount: number;
  }) => { ok: true; draw: DrawResult } | { ok: false; error: string };
  onSavePrizeRates: (
    next: PrizeRates,
  ) => { ok: true } | { ok: false; error: string };
  onVoidTicket: (
    ticketId: string,
  ) => { ok: true; ticket: Ticket } | { ok: false; error: string };
  onPayWinner: (
    ticketId: string,
  ) => { ok: true; payout: PayoutRecord } | { ok: false; error: string };
  onCloseDay: () => DayCloseRecord;
  onSaveLimits: (
    next: LimitSettings,
  ) => { ok: true } | { ok: false; error: string };
  sheetsProps: {
    user: User | null;
    accessToken: string | null;
    isCheckingAuth: boolean;
    spreadsheetId: string;
    spreadsheetTitle: string;
    autoSync: boolean;
    isSyncing: boolean;
    lastSyncMessage: string;
    syncError: string;
    onSignIn: () => Promise<void>;
    onSignOut: () => Promise<void>;
    onCreateSheet: () => Promise<void>;
    onConnectSheet: (spreadsheetId: string) => Promise<void>;
    onDisconnectSheet: () => void;
    onToggleAutoSync: (next: boolean) => void;
    onSyncAll: () => Promise<void>;
  };
}

export function AdminScreen({
  unlocked,
  adminEmail,
  authChecking,
  authError,
  onAdminSignIn,
  onAdminSignOut,
  tickets,
  payouts,
  dayCloses,
  draws,
  limits,
  prizeRates,
  nowMs,
  onSaveDrawResult,
  onAddPastDrawResult,
  onSavePrizeRates,
  onVoidTicket,
  onPayWinner,
  onCloseDay,
  onSaveLimits,
  sheetsProps,
}: AdminScreenProps) {
  const today = getTodayLocalDate();

  // Firebase Email + Password login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Draw Result form state
  const [drawDate, setDrawDate] = useState(today);
  const [drawTime, setDrawTime] = useState<DrawTime>(() => getDefaultDrawTime());
  const scheduledGames = useMemo(
    () => getScheduledGames(drawDate, drawTime),
    [drawDate, drawTime],
  );
  const [drawGame, setDrawGame] = useState<DrawGame>(() =>
    getLast2GoverningGame(today, getDefaultDrawTime()),
  );
  const [winningNumber, setWinningNumber] = useState('');
  const [rateInputs, setRateInputs] = useState<Record<keyof PrizeRates, string>>({
    last2: String(prizeRates.last2),
    '3D': String(prizeRates['3D']),
    '4D': String(prizeRates['4D']),
    '6D': String(prizeRates['6D']),
  });
  const [drawFeedback, setDrawFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [prizeSaveMessage, setPrizeSaveMessage] = useState('');

  // Void tickets feedback state
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidFeedback, setVoidFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Payout feedback state
  const [payoutFeedback, setPayoutFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Day close feedback
  const [closeDayMessage, setCloseDayMessage] = useState('');

  // Limits form state
  const [maxBetInput, setMaxBetInput] = useState(String(limits.maxBetPerNumber));
  const [dailyLimitInput, setDailyLimitInput] = useState(
    String(limits.dailyLimit),
  );
  const [limitsFeedback, setLimitsFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Manual past draw history form state
  const [pastGame, setPastGame] = useState<DrawGame>('6D');
  const [pastDate, setPastDate] = useState(today);
  const [pastNumber, setPastNumber] = useState('');
  const [pastPrize, setPastPrize] = useState('');
  const [pastWinners, setPastWinners] = useState('0');
  const [pastFeedback, setPastFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setMaxBetInput(String(limits.maxBetPerNumber));
    setDailyLimitInput(String(limits.dailyLimit));
  }, [limits.maxBetPerNumber, limits.dailyLimit]);

  useEffect(() => {
    setRateInputs({
      last2: String(prizeRates.last2),
      '3D': String(prizeRates['3D']),
      '4D': String(prizeRates['4D']),
      '6D': String(prizeRates['6D']),
    });
  }, [prizeRates]);

  useEffect(() => {
    if (!scheduledGames.includes(drawGame)) {
      const nextGame = getLast2GoverningGame(drawDate, drawTime);
      setDrawGame(scheduledGames.includes(nextGame) ? nextGame : scheduledGames[0]);
      setWinningNumber('');
    }
  }, [scheduledGames, drawGame, drawDate, drawTime]);

  const requiredDigits = getRequiredDigitsForGame(drawGame);
  const governsLast2 = isLast2GoverningDraw(drawDate, drawTime, drawGame);
  const last2GameForSlot = getLast2GoverningGame(drawDate, drawTime);
  const scheduleSummary = getDayScheduleSummary(drawDate);

  const parsedLiveRates = useMemo<PrizeRates>(() => {
    const parse = (k: keyof PrizeRates): number => {
      const n = Number(rateInputs[k]);
      return Number.isFinite(n) && n >= 1 ? n : 0;
    };
    return {
      last2: parse('last2'),
      '3D': parse('3D'),
      '4D': parse('4D'),
      '6D': parse('6D'),
    };
  }, [rateInputs]);

  const stats = useMemo(() => {
    const activeTodayTickets = tickets.filter(
      (t) => t.date === today && t.status !== 'Voided',
    );
    const totalSalesToday = activeTodayTickets.reduce((s, t) => s + t.amount, 0);
    const totalTicketsToday = activeTodayTickets.length;
    const totalWinners = tickets.filter((t) => t.status === 'WINNING').length;
    const totalPayouts = payouts.reduce((s, p) => s + p.amountPaid, 0);
    const payoutsToday = payouts
      .filter((p) => p.datePaid === today)
      .reduce((s, p) => s + p.amountPaid, 0);
    const profitToday = totalSalesToday - payoutsToday;
    return {
      totalSalesToday,
      totalTicketsToday,
      totalWinners,
      totalPayouts,
      payoutsToday,
      profitToday,
    };
  }, [tickets, payouts, today]);

  const voidableTickets = useMemo(
    () =>
      tickets
        .map((ticket) => ({
          ticket,
          info: getVoidWindowInfo(ticket, nowMs),
        }))
        .filter(({ info }) => info.state === 'agent' || info.state === 'admin')
        .sort((a, b) => a.info.adminRemainingMs - b.info.adminRemainingMs),
    [tickets, nowMs],
  );

  const voidedCount = useMemo(
    () => tickets.filter((t) => t.status === 'Voided').length,
    [tickets],
  );

  const pendingBetsForSlot = useMemo(() => {
    const list: {
      ticketId: string;
      buyerName: string;
      bet: ReturnType<typeof getTicketBets>[number];
    }[] = [];
    for (const t of tickets) {
      if (t.status === 'Voided') continue;
      if (t.date !== drawDate) continue;
      if (t.drawTime && t.drawTime !== drawTime) continue;
      for (const b of getTicketBets(t)) {
        if (b.status === 'Pending') {
          list.push({ ticketId: t.id, buyerName: t.buyerName, bet: b });
        }
      }
    }
    return list;
  }, [tickets, drawDate, drawTime]);

  const livePreview = useMemo(() => {
    const num = winningNumber.trim();
    if (num.length !== requiredDigits || !/^\d+$/.test(num)) {
      return null;
    }

    const tierCounts: Record<MatchTier, number> = {
      'Last 2': 0,
      '3D': 0,
      '4D': 0,
      '6D': 0,
    };
    const tierTotals: Record<MatchTier, number> = {
      'Last 2': 0,
      '3D': 0,
      '4D': 0,
      '6D': 0,
    };
    const matches: {
      betId: string;
      ticketId: string;
      buyerName: string;
      chosenNumber: string;
      betAmount: number;
      matchedTier: MatchTier;
      prize: number;
    }[] = [];
    let totalChecked = 0;
    let totalPayout = 0;

    for (const item of pendingBetsForSlot) {
      const evaluation = evaluateBetAgainstDraw(
        item.bet,
        drawDate,
        drawTime,
        drawGame,
        num,
        parsedLiveRates,
      );
      if (!evaluation.checked) continue;
      totalChecked += 1;

      if (evaluation.won && evaluation.matchedTier) {
        tierCounts[evaluation.matchedTier] += 1;
        tierTotals[evaluation.matchedTier] += evaluation.prize;
        totalPayout += evaluation.prize;
        matches.push({
          betId: item.bet.id,
          ticketId: item.ticketId,
          buyerName: item.buyerName,
          chosenNumber: item.bet.chosenNumber,
          betAmount: item.bet.amount,
          matchedTier: evaluation.matchedTier,
          prize: evaluation.prize,
        });
      }
    }

    const rank: Record<MatchTier, number> = {
      '6D': 4,
      '4D': 3,
      '3D': 2,
      'Last 2': 1,
    };
    matches.sort((a, b) => rank[b.matchedTier] - rank[a.matchedTier]);

    return {
      winningNumber: num,
      totalChecked,
      totalWinners: matches.length,
      totalPayout,
      tierCounts,
      tierTotals,
      matches,
    };
  }, [
    winningNumber,
    requiredDigits,
    pendingBetsForSlot,
    drawDate,
    drawTime,
    drawGame,
    parsedLiveRates,
  ]);

  const winningTickets = useMemo(
    () =>
      tickets
        .filter((t) => t.status === 'WINNING')
        .sort((a, b) => {
          if (a.paid !== b.paid) return a.paid ? 1 : -1;
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [tickets],
  );

  const recentDraws = useMemo(
    () => [...draws].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(0, 6),
    [draws],
  );

  const sortedCloses = useMemo(
    () => [...dayCloses].sort((a, b) => b.closedAt.localeCompare(a.closedAt)),
    [dayCloses],
  );

  function parseAndValidateRateInputs():
    | { ok: true; rates: PrizeRates }
    | { ok: false; error: string } {
    const out: PrizeRates = { ...DEFAULT_PRIZE_RATES };
    for (const field of PRIZE_RATE_FIELDS) {
      const raw = rateInputs[field.key].trim();
      const val = Number(raw);
      if (!raw || !Number.isFinite(val) || val < 1) {
        return {
          ok: false,
          error: `Prize rate for ${field.label} must start from 1 or higher.`,
        };
      }
      out[field.key] = val;
    }
    return { ok: true, rates: out };
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError('');

    const email = loginEmail.trim();
    if (!email || !loginPassword) {
      setLoginError('Please enter your email and password.');
      return;
    }

    setIsLoggingIn(true);
    try {
      const res = await onAdminSignIn(email, loginPassword);
      if (!res.ok) {
        setLoginError(res.error);
        return;
      }
      setLoginEmail('');
      setLoginPassword('');
    } finally {
      setIsLoggingIn(false);
    }
  }

  function handleSavePrizeRatesClick() {
    setDrawFeedback(null);
    setPrizeSaveMessage('');
    const parsed = parseAndValidateRateInputs();
    if (!parsed.ok) {
      setDrawFeedback({ type: 'error', message: parsed.error });
      return;
    }
    const res = onSavePrizeRates(parsed.rates);
    if (!res.ok) {
      setDrawFeedback({ type: 'error', message: res.error });
      return;
    }
    setPrizeSaveMessage('Prize rates saved.');
  }

  function handleDrawSubmit(e: FormEvent) {
    e.preventDefault();
    setDrawFeedback(null);
    setPrizeSaveMessage('');

    if (!drawDate) {
      setDrawFeedback({ type: 'error', message: 'Please select a Draw Date.' });
      return;
    }

    const trimmedNum = winningNumber.trim();
    if (trimmedNum.length !== requiredDigits || !/^\d+$/.test(trimmedNum)) {
      setDrawFeedback({
        type: 'error',
        message: `Winning Number for ${drawGame} must be exactly ${requiredDigits} digits.`,
      });
      return;
    }

    const parsed = parseAndValidateRateInputs();
    if (!parsed.ok) {
      setDrawFeedback({ type: 'error', message: parsed.error });
      return;
    }

    const res = onSaveDrawResult({
      drawDate,
      drawTime,
      drawGame,
      winningNumber: trimmedNum,
      prizeRates: parsed.rates,
    });

    if (!res.ok) {
      setDrawFeedback({ type: 'error', message: res.error });
      return;
    }

    setDrawFeedback({
      type: 'success',
      message: `${res.draw.drawGame} draw saved for ${res.draw.drawDate} ${res.draw.drawTime} (Number ${res.draw.winningNumber}). ${res.winnersCount} winning ${res.winnersCount === 1 ? 'bet' : 'bets'} out of ${res.checkedCount} checked · Total prizes: ${formatMoney(res.totalEstimatedPayout)}.`,
    });
    setWinningNumber('');
  }

  function handleConfirmVoid(ticketId: string) {
    setVoidFeedback(null);
    const res = onVoidTicket(ticketId);
    setConfirmVoidId(null);
    if (!res.ok) {
      setVoidFeedback({ type: 'error', message: res.error });
      return;
    }
    setVoidFeedback({
      type: 'success',
      message: `Ticket ${ticketId} voided by Admin.`,
    });
  }

  function handlePayClick(ticketId: string) {
    setPayoutFeedback(null);
    const res = onPayWinner(ticketId);
    if (!res.ok) {
      setPayoutFeedback({ type: 'error', message: res.error });
      return;
    }
    setPayoutFeedback({
      type: 'success',
      message: `Paid ${formatMoney(res.payout.amountPaid)} to ${res.payout.winnerName} (${res.payout.ticketId}).`,
    });
  }

  function handleCloseDayClick() {
    const record = onCloseDay();
    setCloseDayMessage(
      `Day closed (${record.date}): Sales ${formatMoney(record.totalSales)} − Payouts ${formatMoney(record.totalPayouts)} = Profit ${formatMoney(record.profit)}.`,
    );
  }

  function handleLimitsSubmit(e: FormEvent) {
    e.preventDefault();
    setLimitsFeedback(null);
    const maxBet = Number(maxBetInput);
    const daily = Number(dailyLimitInput);
    if (!Number.isFinite(maxBet) || maxBet <= 0) {
      setLimitsFeedback({
        type: 'error',
        message: 'Max Bet Per Number must be more than 0.',
      });
      return;
    }
    if (!Number.isFinite(daily) || daily <= 0) {
      setLimitsFeedback({
        type: 'error',
        message: 'Daily Limit must be more than 0.',
      });
      return;
    }
    const res = onSaveLimits({
      maxBetPerNumber: maxBet,
      dailyLimit: daily,
    });
    if (!res.ok) {
      setLimitsFeedback({ type: 'error', message: res.error });
      return;
    }
    setLimitsFeedback({
      type: 'success',
      message: `Limits updated: Max ${formatMoney(maxBet)} per number · Daily ${formatMoney(daily)}.`,
    });
  }

  function handlePastDrawSubmit(e: FormEvent) {
    e.preventDefault();
    setPastFeedback(null);

    const reqDigits = getRequiredDigitsForGame(pastGame);
    if (!pastDate) {
      setPastFeedback({ type: 'error', message: 'Please select a Draw Date.' });
      return;
    }

    const trimmedNum = pastNumber.trim();
    if (!/^\d+$/.test(trimmedNum) || trimmedNum.length !== reqDigits) {
      setPastFeedback({
        type: 'error',
        message: `Winning Number for ${pastGame} must be exactly ${reqDigits} digits (numbers only).`,
      });
      return;
    }

    const prizeVal = Number(pastPrize);
    if (!pastPrize.trim() || !Number.isFinite(prizeVal) || prizeVal < 0) {
      setPastFeedback({
        type: 'error',
        message: 'Prize Amount must be 0 or higher.',
      });
      return;
    }

    const winnersVal = Number(pastWinners);
    if (
      !pastWinners.trim() ||
      !Number.isInteger(winnersVal) ||
      winnersVal < 0
    ) {
      setPastFeedback({
        type: 'error',
        message: 'Number of Winners must be a whole number (0 or higher).',
      });
      return;
    }

    const res = onAddPastDrawResult({
      drawGame: pastGame,
      drawDate: pastDate,
      winningNumber: trimmedNum,
      prizeAmount: prizeVal,
      winnersCount: winnersVal,
    });
    if (!res.ok) {
      setPastFeedback({ type: 'error', message: res.error });
      return;
    }

    setPastFeedback({
      type: 'success',
      message:
        winnersVal === 0
          ? `Added ${pastGame} ${pastDate} (${trimmedNum}) · Prize ${formatMoney(prizeVal)} · No winner, prize carried over.`
          : `Added ${pastGame} ${pastDate} (${trimmedNum}) · Prize ${formatMoney(prizeVal)} · ${winnersVal} ${winnersVal === 1 ? 'winner' : 'winners'}.`,
    });
    setPastNumber('');
    setPastPrize('');
    setPastWinners('0');
  }

  if (authChecking) {
    return (
      <div className="mx-auto max-w-md py-6 sm:py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            Admin Panel
          </h1>
          <p className="mt-2 text-sm text-slate-600">Checking admin session…</p>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    const displayedError = loginError || authError;
    return (
      <div className="mx-auto max-w-md py-6 sm:py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-center text-2xl font-bold tracking-tight text-slate-900">
            Admin Panel
          </h1>
          <p className="mt-1.5 text-center text-sm text-slate-600">
            Sign in with your authorized admin account to enter draw results, void tickets within 30 minutes, pay winners, close the day, and manage limits.
          </p>

          {displayedError && (
            <div
              role="alert"
              className="mt-5 flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{displayedError}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-sm font-semibold text-slate-800"
              >
                Email
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => {
                  setLoginEmail(e.target.value);
                  if (loginError) setLoginError('');
                }}
                placeholder="Enter admin email"
                className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-semibold text-slate-800"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  if (loginError) setLoginError('');
                }}
                placeholder="Enter password"
                className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-400 active:scale-[0.99]"
            >
              {isLoggingIn ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const placeholderByGame: Record<DrawGame, string> = {
    '3D': '123',
    '4D': '1234',
    '6D': '123456',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Admin Panel
          </h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-600">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            {adminEmail ? `Signed in as ${adminEmail}` : 'Authorized admin'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onAdminSignOut()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          Logout
        </button>
      </div>

      {/* a. Stats Cards */}
      <section aria-label="Today statistics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Sales Today</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatMoney(stats.totalSalesToday)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Tickets Today</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stats.totalTicketsToday}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Winners</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.totalWinners}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Payouts</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatMoney(stats.totalPayouts)}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Draw Result + Winning Tickets */}
        <div className="space-y-6 lg:col-span-7">
          {/* b & c. Enter Draw Result */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">
              Enter Draw Result
            </h2>
            <p className="mt-1 text-sm text-slate-600">{scheduleSummary}</p>

            {drawFeedback && (
              <div
                role={drawFeedback.type === 'error' ? 'alert' : 'status'}
                className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
                  drawFeedback.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {drawFeedback.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{drawFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleDrawSubmit} noValidate className="mt-4 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="draw-date"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Draw Date ({getDayName(drawDate)})
                  </label>
                  <input
                    id="draw-date"
                    type="date"
                    value={drawDate}
                    onChange={(e) => setDrawDate(e.target.value)}
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div>
                  <span className="block text-sm font-semibold text-slate-800">
                    Draw Time
                  </span>
                  <div
                    role="group"
                    aria-label="Select draw time"
                    className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
                  >
                    {DRAW_TIMES.map((time) => {
                      const active = drawTime === time;
                      return (
                        <button
                          key={time}
                          type="button"
                          onClick={() => setDrawTime(time)}
                          className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-white text-blue-700 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {time}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className="block text-sm font-semibold text-slate-800">
                    Scheduled Draw Game
                  </span>
                  <div
                    role="group"
                    aria-label="Select scheduled draw game"
                    className={`mt-1.5 grid gap-1.5 ${
                      scheduledGames.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {scheduledGames.map((game) => {
                      const active = drawGame === game;
                      const includesLast2 = game === last2GameForSlot;
                      return (
                        <button
                          key={game}
                          type="button"
                          onClick={() => {
                            setDrawGame(game);
                            setWinningNumber((prev) =>
                              prev.slice(0, getRequiredDigitsForGame(game)),
                            );
                          }}
                          className={`flex min-h-[50px] flex-col items-center justify-center rounded-xl border px-3 py-1.5 text-sm font-semibold transition-colors ${
                            active
                              ? 'border-blue-700 bg-blue-50 text-blue-800'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{game}</span>
                          {includesLast2 && (
                            <span className="text-[11px] font-medium opacity-80">
                              Includes Last 2
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {governsLast2
                      ? `Last 2 bets for ${drawTime} will auto-match this ${drawGame} result.`
                      : `Last 2 bets for ${drawTime} will wait for the ${last2GameForSlot} draw.`}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="winning-number"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Winning Number ({drawGame} · {requiredDigits} digits)
                  </label>
                  <input
                    id="winning-number"
                    type="text"
                    inputMode="numeric"
                    maxLength={requiredDigits}
                    value={winningNumber}
                    onChange={(e) =>
                      setWinningNumber(
                        sanitizeLotteryNumberInput(e.target.value).slice(
                          0,
                          requiredDigits,
                        ),
                      )
                    }
                    placeholder={placeholderByGame[drawGame]}
                    className="mt-1.5 block min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-center font-mono text-2xl font-bold tracking-[0.16em] text-slate-900 placeholder:tracking-normal placeholder:text-base placeholder:font-medium placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                  />
                  <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                    {winningNumber.length === requiredDigits && governsLast2
                      ? `Last 2 digits: ${winningNumber.slice(-2)}`
                      : `Enter ${requiredDigits} digits for ${drawGame} (${pendingBetsForSlot.length} pending ${pendingBetsForSlot.length === 1 ? 'bet' : 'bets'} at ${drawTime})`}
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Prize Rate per 1 Bet Amount (starts from 1)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Example: Last 2 rate 75 means bet amount 1 wins 75, bet amount 10 wins 750.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSavePrizeRatesClick}
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                  >
                    Save Prizes
                  </button>
                </div>

                {prizeSaveMessage && (
                  <p className="mt-2 text-xs font-semibold text-emerald-700">
                    {prizeSaveMessage}
                  </p>
                )}

                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {PRIZE_RATE_FIELDS.map((field) => (
                    <div key={field.key}>
                      <label
                        htmlFor={field.id}
                        className="block text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        {field.label}{' '}
                        <span className="font-normal text-slate-500">
                          ({field.helper})
                        </span>
                      </label>
                      <input
                        id={field.id}
                        type="number"
                        inputMode="decimal"
                        min="1"
                        step="any"
                        value={rateInputs[field.key]}
                        onChange={(e) => {
                          setPrizeSaveMessage('');
                          setRateInputs((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }));
                        }}
                        placeholder="1"
                        className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-center font-mono text-sm font-bold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {livePreview && (
                <div
                  aria-live="polite"
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 tabular-nums">
                      Auto-Match Preview · {drawGame} {drawTime}{' '}
                      <span className="font-mono font-bold text-blue-700">
                        {livePreview.winningNumber}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {livePreview.totalWinners} winning / {livePreview.totalChecked} checked
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums sm:grid-cols-4">
                    {TIER_SUMMARY_KEYS.map((tier) => {
                      const count = livePreview.tierCounts[tier];
                      const subtotal = livePreview.tierTotals[tier];
                      const active = count > 0;
                      return (
                        <div
                          key={tier}
                          className={`rounded-lg border px-2.5 py-2 ${
                            active
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-white text-slate-500'
                          }`}
                        >
                          <p className="font-semibold">{tier}</p>
                          <p className="mt-0.5 font-mono font-bold">
                            {count} {count === 1 ? 'win' : 'wins'}
                          </p>
                          <p className="font-mono text-[11px] opacity-80">
                            {formatMoney(subtotal)}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm tabular-nums">
                    <span className="font-medium text-slate-700">
                      Estimated Total Payout
                    </span>
                    <span className="font-mono text-base font-bold text-emerald-800">
                      {formatMoney(livePreview.totalPayout)}
                    </span>
                  </div>

                  {livePreview.matches.length > 0 ? (
                    <ul className="max-h-52 divide-y divide-slate-200/80 overflow-y-auto border-t border-slate-200 pt-1 text-xs tabular-nums">
                      {livePreview.matches.map((m) => (
                        <li
                          key={m.betId}
                          className="flex items-center justify-between gap-2 py-2"
                        >
                          <div className="min-w-0 truncate text-slate-800">
                            <span className="font-mono font-bold text-slate-900">
                              {m.chosenNumber}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{formatMoney(m.betAmount)}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-medium">{m.buyerName}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="text-slate-500 font-mono">
                              {m.ticketId}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-900">
                              {m.matchedTier}
                            </span>
                            <span className="font-mono font-bold text-emerald-800">
                              +{formatMoney(m.prize)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="border-t border-slate-200 pt-2 text-xs text-slate-600">
                      {livePreview.totalChecked === 0
                        ? `No pending ${drawGame}${governsLast2 ? ' or Last 2' : ''} bets found for ${drawDate} ${drawTime}.`
                        : 'No pending bets match this winning number.'}
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 active:scale-[0.99]"
              >
                Save Draw Result
              </button>
            </form>

            {recentDraws.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold text-slate-500">
                  Recent Saved Draws
                </h3>
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {recentDraws.map((d) => (
                    <li
                      key={d.id}
                      className="flex flex-col gap-1 py-2.5 tabular-nums sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-sm font-bold text-slate-900">
                          {d.winningNumber}
                        </span>
                        <span className="text-xs font-semibold text-slate-700">
                          {d.drawGame ?? 'Draw'}
                        </span>
                        <span className="text-xs text-slate-500">
                          {d.drawDate}
                          {d.drawTime ? ` · ${d.drawTime}` : ''}
                        </span>
                      </div>
                      <span className="text-xs text-slate-600">
                        {d.isManualHistory
                          ? d.winnersCount === 0
                            ? `${formatMoney(d.prizeAmount)} · No winner, prize carried over`
                            : `${formatMoney(d.prizeAmount)} · ${d.winnersCount} ${d.winnersCount === 1 ? 'winner' : 'winners'}`
                          : `${d.winnersCount} won / ${d.checkedCount} checked${typeof d.totalEstimatedPayout === 'number' ? ` · Total ${formatMoney(d.totalEstimatedPayout)}` : ''}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Add Past Draw Result (Manual History) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">
              Add Past Draw Result
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Save historical winning numbers for the History Checker. This does not alter existing tickets.
            </p>

            {pastFeedback && (
              <div
                role={pastFeedback.type === 'error' ? 'alert' : 'status'}
                className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
                  pastFeedback.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {pastFeedback.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{pastFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handlePastDrawSubmit} noValidate className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className="block text-sm font-semibold text-slate-800">
                    Game
                  </span>
                  <div
                    role="group"
                    aria-label="Select past draw game"
                    className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
                  >
                    {(['3D', '4D', '6D'] as DrawGame[]).map((game) => {
                      const active = pastGame === game;
                      return (
                        <button
                          key={game}
                          type="button"
                          onClick={() => {
                            setPastGame(game);
                            setPastNumber((prev) =>
                              prev.slice(0, getRequiredDigitsForGame(game)),
                            );
                            setPastFeedback(null);
                          }}
                          className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-white text-blue-700 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {game}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="past-draw-date"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Draw Date
                  </label>
                  <input
                    id="past-draw-date"
                    type="date"
                    value={pastDate}
                    onChange={(e) => setPastDate(e.target.value)}
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="past-winning-number"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Winning Number ({getRequiredDigitsForGame(pastGame)}d)
                  </label>
                  <input
                    id="past-winning-number"
                    type="text"
                    inputMode="numeric"
                    maxLength={getRequiredDigitsForGame(pastGame)}
                    value={pastNumber}
                    onChange={(e) =>
                      setPastNumber(
                        sanitizeLotteryNumberInput(e.target.value).slice(
                          0,
                          getRequiredDigitsForGame(pastGame),
                        ),
                      )
                    }
                    placeholder={placeholderByGame[pastGame]}
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-center font-mono text-lg font-bold tracking-[0.12em] text-slate-900 placeholder:tracking-normal placeholder:text-sm placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="past-prize-amount"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Prize Amount
                  </label>
                  <input
                    id="past-prize-amount"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={pastPrize}
                    onChange={(e) => setPastPrize(e.target.value)}
                    placeholder="4883976"
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="past-winners-count"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Number of Winners
                  </label>
                  <input
                    id="past-winners-count"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={pastWinners}
                    onChange={(e) => setPastWinners(e.target.value)}
                    placeholder="0"
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                  />
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Enter 0 winners to record a carry-over draw (labeled &ldquo;No winner, prize carried over&rdquo;).
              </p>

              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 active:scale-[0.99]"
              >
                Save Past Draw Result
              </button>
            </form>
          </section>

          {/* d. Winning Tickets & Pay Winner */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                Winning Tickets
              </h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {winningTickets.filter((t) => !t.paid).length} unpaid · {winningTickets.length} total
              </span>
            </div>

            {payoutFeedback && (
              <div
                role={payoutFeedback.type === 'error' ? 'alert' : 'status'}
                className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
                  payoutFeedback.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {payoutFeedback.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{payoutFeedback.message}</span>
              </div>
            )}

            {winningTickets.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No winning tickets yet. Save a draw result above to find winners.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {winningTickets.map((ticket) => {
                  const winningBets = getTicketBets(ticket).filter(
                    (b) => b.status === 'WINNING',
                  );
                  const numLabel =
                    winningBets.length > 0
                      ? winningBets.map((b) => b.chosenNumber).join(', ')
                      : ticket.chosenNumber;
                  const matchSummary = winningBets
                    .filter((b) => b.matchedTier)
                    .map((b) => `${b.chosenNumber} (${b.matchedTier})`)
                    .join(', ');
                  return (
                    <li
                      key={ticket.id}
                      className="flex flex-col gap-3 py-4 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-12 min-w-[74px] shrink-0 items-center justify-center rounded-xl bg-emerald-700 px-2.5 font-mono text-base font-bold text-white tabular-nums">
                          {numLabel}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-semibold text-slate-900">
                              {ticket.buyerName}
                            </span>
                            <StatusBadge status={ticket.status} paid={ticket.paid} />
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                            <span className="font-mono">{ticket.id}</span> · {ticket.date}
                            {ticket.drawTime ? ` ${ticket.drawTime}` : ''}
                            {matchSummary ? ` · ${matchSummary}` : ''} · Prize{' '}
                            <strong className="font-mono text-emerald-800">
                              {formatMoney(ticket.prizeWon)}
                            </strong>
                          </p>
                        </div>
                      </div>

                      {ticket.paid ? (
                        <div className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 whitespace-nowrap shrink-0">
                          Paid {ticket.paidAt ? `(${ticket.paidAt})` : ''}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePayClick(ticket.id)}
                          className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 active:scale-[0.98] whitespace-nowrap shrink-0"
                        >
                          Pay Winner
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right Column: Google Sheets (Admin Only) + Void Tickets + Close Day + Limits Settings */}
        <div className="space-y-6 lg:col-span-5">
          <GoogleSheetsCard
            {...sheetsProps}
            ticketCount={tickets.length}
            drawCount={draws.length}
          />

          {/* Admin 30-Minute Void Queue */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                Void Tickets (30m)
              </h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {voidableTickets.length} eligible · {voidedCount} voided
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Agents can void within 3 min. Admin can void up to 30 min after submission; after 30 min tickets lock permanently.
            </p>

            {voidFeedback && (
              <div
                role={voidFeedback.type === 'error' ? 'alert' : 'status'}
                className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3 text-xs font-medium ${
                  voidFeedback.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {voidFeedback.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{voidFeedback.message}</span>
              </div>
            )}

            {voidableTickets.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No pending tickets are currently within the 30-minute void window.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {voidableTickets.map(({ ticket, info }) => {
                  const bets = getTicketBets(ticket);
                  const isConfirming = confirmVoidId === ticket.id;
                  return (
                    <li key={ticket.id} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {ticket.buyerName}{' '}
                            <span className="font-mono text-xs font-medium text-slate-500">
                              {ticket.id}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                            {bets.map((b) => b.chosenNumber).join(', ')} ·{' '}
                            {formatMoney(ticket.amount)}
                            {ticket.drawTime ? ` · ${ticket.drawTime}` : ''}
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium text-amber-800 tabular-nums">
                            Locks in {formatDurationShort(info.adminRemainingMs)}
                          </p>
                        </div>

                        {isConfirming ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleConfirmVoid(ticket.id)}
                              className="min-h-[36px] rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmVoidId(null)}
                              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmVoidId(ticket.id)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
                          >
                            <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Void
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* e. Close Day */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">Close Day</h2>
            <p className="mt-1 text-sm text-slate-600">
              Calculate today&apos;s profit (Total Sales − Total Payouts) and save it to history. Voided tickets are excluded.
            </p>

            <dl className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-sm tabular-nums">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Total Sales Today</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {formatMoney(stats.totalSalesToday)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Total Payouts Today</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  − {formatMoney(stats.payoutsToday)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                <dt className="font-semibold text-slate-900">Profit</dt>
                <dd
                  className={`font-mono text-lg font-bold ${
                    stats.profitToday < 0 ? 'text-red-700' : 'text-emerald-800'
                  }`}
                >
                  {formatMoney(stats.profitToday)}
                </dd>
              </div>
            </dl>

            {closeDayMessage && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-900"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{closeDayMessage}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleCloseDayClick}
              className="mt-4 flex min-h-[50px] w-full items-center justify-center rounded-xl bg-slate-900 px-6 text-base font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 active:scale-[0.99]"
            >
              Close Day
            </button>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-500">
                Day Close History
              </h3>
              {sortedCloses.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">
                  No day closes recorded yet.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {sortedCloses.map((rec) => (
                    <li key={rec.id} className="py-3 first:pt-1 last:pb-0 tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {rec.date}{' '}
                          <span className="font-normal text-xs text-slate-500">
                            {formatTimeShort(rec.closedAt)}
                          </span>
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            rec.profit < 0 ? 'text-red-700' : 'text-emerald-800'
                          }`}
                        >
                          Profit: {formatMoney(rec.profit)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Sales {formatMoney(rec.totalSales)} · Payouts {formatMoney(rec.totalPayouts)} · {rec.ticketCount} tickets
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* f. Limits Settings */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">Limits Settings</h2>
            <p className="mt-1 text-sm text-slate-600">
              Ticket purchases are blocked if either limit would be exceeded today.
            </p>

            {limitsFeedback && (
              <div
                role={limitsFeedback.type === 'error' ? 'alert' : 'status'}
                className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
                  limitsFeedback.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {limitsFeedback.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{limitsFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleLimitsSubmit} noValidate className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="max-bet-per-number"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Max Bet Per Number
                </label>
                <input
                  id="max-bet-per-number"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="any"
                  value={maxBetInput}
                  onChange={(e) => setMaxBetInput(e.target.value)}
                  className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-base font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="daily-limit"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Daily Limit
                </label>
                <input
                  id="daily-limit"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="any"
                  value={dailyLimitInput}
                  onChange={(e) => setDailyLimitInput(e.target.value)}
                  className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-base font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                />
              </div>

              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 active:scale-[0.99]"
              >
                Save Limits
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
