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
  type AdminTransferMethod,
  type AdminTransferRecord,
  type AgentAccount,
  type AgentDailyHistoryRecord,
  type AgentOpeningVerification,
  type AgentRemittanceRecord,
  type AppUser,
  type AppUserStatus,
  type AuditLogEntry,
  type DayCloseRecord,
  type DrawGame,
  type DrawResult,
  type DrawTime,
  type LimitSettings,
  type MatchTier,
  type PayoutRecord,
  type PrizeRates,
  type Ticket,
  type UserRole,
} from '../types';
import {
  computeAgentTrackerRows,
  computeTrackerTotals,
  evaluateBetAgainstDraw,
  formatDurationShort,
  formatMoney,
  formatPaidDateTime,
  formatTimeShort,
  getBetWinLabel,
  getDayName,
  getDayScheduleSummary,
  getDefaultDrawTime,
  getLast2GoverningGame,
  getRequiredDigitsForGame,
  getScheduleRuleDescription,
  getScheduledGames,
  getTicketBets,
  getTicketKey,
  getTodayLocalDate,
  getVoidWindowInfo,
  isLast2GoverningDraw,
  isUncheckedTicketStatus,
  normalizeDrawDate,
  normalizeDrawTime,
  normalizeTicketStatusValue,
  sanitizeLotteryNumberInput,
} from '../storage';
import { StatusBadge } from './StatusBadge';
import { GoogleSheetsCard } from './GoogleSheetsCard';
import { AdminTrackerPanel } from './AdminTrackerPanel';
import { AdminUsersPanel } from './AdminUsersPanel';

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
  }) => Promise<
    | {
        ok: true;
        draw: DrawResult;
        checkedCount: number;
        winnersCount: number;
        lostCount: number;
        exactWinnersCount: number;
        last2WinnersCount: number;
        totalEstimatedPayout: number;
        corrected?: boolean;
        previousWinningNumber?: string;
        missingGames?: DrawGame[];
        slotComplete?: boolean;
        ticketsCheckedCount?: number;
        stillPendingCount?: number;
        firestoreUpdatedCount?: number;
        firestoreFailedCount?: number;
        firestoreErrorMessage?: string;
        noMatchWarning?: string;
      }
    | { ok: false; error: string }
  >;
  onSaveDrawResults?: (input: {
    drawDate: string;
    drawTime: DrawTime;
    results: { drawGame: DrawGame; winningNumber: string }[];
    prizeRates: PrizeRates;
  }) => Promise<
    | {
        ok: true;
        results: {
          draw: DrawResult;
          checkedCount: number;
          winnersCount: number;
          lostCount: number;
          exactWinnersCount: number;
          last2WinnersCount: number;
          totalEstimatedPayout: number;
          corrected: boolean;
          previousWinningNumber?: string;
        }[];
        missingGames: DrawGame[];
        slotComplete: boolean;
        slotSummary: {
          ticketsCheckedCount: number;
          winnersCount: number;
          lostCount: number;
          exactWinnersCount: number;
          last2WinnersCount: number;
          stillPendingCount: number;
          totalEstimatedPayout: number;
        };
        firestoreUpdatedCount: number;
        firestoreFailedCount: number;
        firestoreErrorMessage?: string;
        noMatchWarning?: string;
      }
    | { ok: false; error: string }
  >;
  onRecheckDraw?: (
    drawDate: string,
    drawTime: DrawTime,
    overrideRates?: PrizeRates,
  ) => Promise<
    | {
        ok: true;
        ticketsCheckedCount: number;
        betsCheckedCount: number;
        winnersCount: number;
        lostCount: number;
        stillPendingCount: number;
        exactWinnersCount: number;
        last2WinnersCount: number;
        totalEstimatedPayout: number;
        missingGames: DrawGame[];
        firestoreUpdatedCount: number;
        firestoreFailedCount: number;
        firestoreErrorMessage?: string;
        noMatchWarning?: string;
      }
    | { ok: false; error: string }
  >;
  onDeleteDrawResult?: (
    drawId: string,
  ) => { ok: true; deletedDraw: DrawResult; resetBetCount: number } | { ok: false; error: string };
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
  ) => Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }>;
  onPayWinner: (
    ticketId: string,
  ) => { ok: true; payout: PayoutRecord } | { ok: false; error: string };
  onCloseDay: () => DayCloseRecord;
  onSaveLimits: (
    next: LimitSettings,
  ) => { ok: true } | { ok: false; error: string };
  agents: AgentAccount[];
  remittances: AgentRemittanceRecord[];
  adminTransfers?: AdminTransferRecord[];
  dailyHistory: AgentDailyHistoryRecord[];
  verifications: AgentOpeningVerification[];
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
  appUsers?: AppUser[];
  auditLogs?: AuditLogEntry[];
  currentUsername?: string;
  onCreateAppUser?: (input: {
    name: string;
    username: string;
    pin: string;
    role: UserRole;
    status: AppUserStatus;
  }) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
  onResetAppUserPin?: (
    userId: string,
    newPin: string,
  ) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
  onSetAppUserStatus?: (
    userId: string,
    nextStatus: AppUserStatus,
  ) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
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
  onSaveDrawResults,
  onRecheckDraw,
  onDeleteDrawResult,
  onAddPastDrawResult,
  onSavePrizeRates,
  onVoidTicket,
  onPayWinner,
  onCloseDay,
  onSaveLimits,
  agents,
  remittances,
  adminTransfers = [],
  dailyHistory,
  verifications,
  lastAutoCloseDate,
  onVerifyOpening,
  onRecordRemittance,
  onRecordAdminTransfer,
  appUsers,
  auditLogs,
  currentUsername = '',
  onCreateAppUser,
  onResetAppUserPin,
  onSetAppUserStatus,
  sheetsProps,
}: AdminScreenProps) {
  const today = getTodayLocalDate(nowMs);

  // Firebase Email + Password login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Draw Result form state (games auto-selected strictly from Date + Draw Time schedule)
  const [drawDate, setDrawDate] = useState(today);
  const [drawTime, setDrawTime] = useState<DrawTime>(() => getDefaultDrawTime());
  const scheduledGames = useMemo<DrawGame[]>(
    () => getScheduledGames(drawDate, drawTime),
    [drawDate, drawTime],
  );
  const last2Game = useMemo<DrawGame>(
    () => getLast2GoverningGame(drawDate, drawTime),
    [drawDate, drawTime],
  );
  const [winningNumbers, setWinningNumbers] = useState<Partial<Record<DrawGame, string>>>({});
  const [confirmDeleteDrawId, setConfirmDeleteDrawId] = useState<string | null>(null);
  const [isSavingDraw, setIsSavingDraw] = useState(false);
  const [isRechecking, setIsRechecking] = useState(false);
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
    setWinningNumbers((prev) => {
      const next: Partial<Record<DrawGame, string>> = {};
      for (const g of scheduledGames) {
        const val = prev[g];
        if (val) {
          next[g] = val.slice(0, getRequiredDigitsForGame(g));
        }
      }
      return next;
    });
  }, [scheduledGames]);

  const scheduleRuleDesc = getScheduleRuleDescription(drawDate, drawTime);
  const scheduleSummary = getDayScheduleSummary(drawDate);

  const existingDrawsByGame = useMemo(() => {
    const targetDate = normalizeDrawDate(drawDate);
    const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
    const map = new Map<DrawGame, DrawResult>();
    for (const d of draws) {
      if (
        !d.isManualHistory &&
        normalizeDrawDate(d.drawDate) === targetDate &&
        normalizeDrawTime(d.drawTime) === targetTime &&
        d.drawGame
      ) {
        map.set(d.drawGame, d);
      }
    }
    return map;
  }, [draws, drawDate, drawTime]);

  const existingDrawsForSlot = useMemo(
    () =>
      scheduledGames
        .map((g) => existingDrawsByGame.get(g))
        .filter((d): d is DrawResult => Boolean(d)),
    [scheduledGames, existingDrawsByGame],
  );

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

  const todayTrackerTotals = useMemo(
    () =>
      computeTrackerTotals(
        computeAgentTrackerRows({
          dateStr: today,
          drawFilter: 'ALL',
          tickets,
          agents,
          remittances,
          adminTransfers,
          dailyHistory,
          verifications,
        }),
      ),
    [today, tickets, agents, remittances, adminTransfers, dailyHistory, verifications],
  );

  const stats = useMemo(() => {
    const totalWinners = tickets.filter((t) => t.status === 'WINNING').length;
    const totalPayouts = payouts.reduce((s, p) => s + p.amountPaid, 0);
    const payoutsToday = payouts
      .filter((p) => p.datePaid === today)
      .reduce((s, p) => s + p.amountPaid, 0);
    const profitToday = todayTrackerTotals.grossSales - todayTrackerTotals.payoutsPaid;
    return {
      totalSalesToday: todayTrackerTotals.grossSales,
      totalTicketsToday: todayTrackerTotals.ticketCount,
      totalWinners,
      totalPayouts,
      payoutsToday,
      profitToday,
    };
  }, [tickets, payouts, today, todayTrackerTotals]);

  const voidableTickets = useMemo(
    () =>
      tickets
        .filter((ticket) => ticket.status !== 'Voided')
        .map((ticket) => ({
          ticket,
          info: getVoidWindowInfo(ticket, nowMs),
        }))
        .sort((a, b) => b.ticket.createdAt.localeCompare(a.ticket.createdAt)),
    [tickets, nowMs],
  );

  const voidedCount = useMemo(
    () => tickets.filter((t) => t.status === 'Voided').length,
    [tickets],
  );

  // All non-voided bets for the selected Date + Draw Time (used for both new save & correction preview)
  const slotBets = useMemo(() => {
    const targetDate = normalizeDrawDate(drawDate);
    const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
    const list: {
      ticketId: string;
      buyerName: string;
      agentLabel: string;
      bet: ReturnType<typeof getTicketBets>[number];
    }[] = [];
    for (const t of tickets) {
      if (normalizeTicketStatusValue(t.status) === 'Voided') continue;
      const tDate = normalizeDrawDate(t.date, t.drawAt ?? t.createdAt);
      if (tDate !== targetDate) continue;
      const tTime = normalizeDrawTime(t.drawTime, t.drawAt);
      if (tTime && tTime !== targetTime) continue;
      const agentLabel = t.agentName
        ? t.agentCode
          ? `${t.agentName} (${t.agentCode})`
          : t.agentName
        : t.agentCode || '—';
      for (const b of getTicketBets(t)) {
        if (normalizeTicketStatusValue(b.status) === 'Voided') continue;
        list.push({ ticketId: t.id, buyerName: t.buyerName, agentLabel, bet: b });
      }
    }
    return list;
  }, [tickets, drawDate, drawTime]);

  const pendingBetsCount = useMemo(
    () =>
      slotBets.filter((item) => isUncheckedTicketStatus(item.bet.status)).length,
    [slotBets],
  );

  const livePreview = useMemo(() => {
    const validEntries: { drawGame: DrawGame; winningNumber: string }[] = [];
    for (const g of scheduledGames) {
      const raw = (winningNumbers[g] ?? '').trim();
      const req = getRequiredDigitsForGame(g);
      if (raw.length === req && /^\d+$/.test(raw)) {
        validEntries.push({ drawGame: g, winningNumber: raw });
      }
    }
    if (validEntries.length === 0) {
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
      agentLabel: string;
      buyerName: string;
      chosenNumber: string;
      betAmount: number;
      matchedTier: MatchTier;
      winType: 'WINNER-EXACT' | 'WINNER-LAST2';
      prize: number;
    }[] = [];
    let totalChecked = 0;
    let exactWinners = 0;
    let last2Winners = 0;
    let totalPayout = 0;

    for (const entry of validEntries) {
      for (const item of slotBets) {
        const evaluation = evaluateBetAgainstDraw(
          item.bet,
          drawDate,
          drawTime,
          entry.drawGame,
          entry.winningNumber,
          parsedLiveRates,
        );
        if (!evaluation.checked) continue;
        totalChecked += 1;

        if (evaluation.won && evaluation.matchedTier && evaluation.winType) {
          tierCounts[evaluation.matchedTier] += 1;
          tierTotals[evaluation.matchedTier] += evaluation.prize;
          totalPayout += evaluation.prize;
          if (evaluation.winType === 'WINNER-EXACT') {
            exactWinners += 1;
          } else {
            last2Winners += 1;
          }
          matches.push({
            betId: item.bet.id,
            ticketId: item.ticketId,
            agentLabel: item.agentLabel,
            buyerName: item.buyerName,
            chosenNumber: item.bet.chosenNumber,
            betAmount: item.bet.amount,
            matchedTier: evaluation.matchedTier,
            winType: evaluation.winType,
            prize: evaluation.prize,
          });
        }
      }
    }

    matches.sort((a, b) =>
      a.winType === b.winType
        ? b.prize - a.prize
        : a.winType === 'WINNER-EXACT'
          ? -1
          : 1,
    );

    const last2Entry = validEntries.find((e) => e.drawGame === last2Game) ?? null;
    const stillMissingGames = scheduledGames.filter(
      (g) => !validEntries.some((e) => e.drawGame === g) && !existingDrawsByGame.has(g),
    );

    return {
      entries: validEntries,
      last2Number: last2Entry ? last2Entry.winningNumber.slice(-2) : null,
      stillMissingGames,
      totalChecked,
      totalWinners: matches.length,
      exactWinners,
      last2Winners,
      totalPayout,
      tierCounts,
      tierTotals,
      matches,
    };
  }, [
    winningNumbers,
    scheduledGames,
    last2Game,
    existingDrawsByGame,
    slotBets,
    drawDate,
    drawTime,
    parsedLiveRates,
  ]);

  // Saved result breakdown for the currently selected Date + Draw Time
  const savedSlotReport = useMemo(() => {
    if (existingDrawsForSlot.length === 0) return null;
    const winners: {
      betId: string;
      ticketId: string;
      agentLabel: string;
      buyerName: string;
      chosenNumber: string;
      betAmount: number;
      winType: 'WINNER-EXACT' | 'WINNER-LAST2';
      prize: number;
      paid: boolean;
    }[] = [];
    let checked = 0;
    let pendingCount = 0;
    let exactWinners = 0;
    let last2Winners = 0;
    let totalPayout = 0;

    const targetDate = normalizeDrawDate(drawDate);
    const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
    for (const t of tickets) {
      if (normalizeTicketStatusValue(t.status) === 'Voided') continue;
      const tDate = normalizeDrawDate(t.date, t.drawAt ?? t.createdAt);
      if (tDate !== targetDate) continue;
      const tTime = normalizeDrawTime(t.drawTime, t.drawAt);
      if (tTime && tTime !== targetTime) continue;
      const agentLabel = t.agentName
        ? t.agentCode
          ? `${t.agentName} (${t.agentCode})`
          : t.agentName
        : t.agentCode || '—';
      for (const b of getTicketBets(t)) {
        const bStatus = normalizeTicketStatusValue(b.status);
        if (bStatus === 'Voided') continue;
        if (isUncheckedTicketStatus(bStatus)) {
          pendingCount += 1;
          continue;
        }
        checked += 1;
        if (bStatus === 'WINNING') {
          const wl = getBetWinLabel(b) ?? 'WINNER-EXACT';
          if (wl === 'WINNER-EXACT') exactWinners += 1;
          else last2Winners += 1;
          totalPayout += Number(b.prizeWon) || 0;
          winners.push({
            betId: b.id,
            ticketId: t.id,
            agentLabel,
            buyerName: t.buyerName,
            chosenNumber: b.chosenNumber,
            betAmount: b.amount,
            winType: wl,
            prize: Number(b.prizeWon) || 0,
            paid: t.paid,
          });
        }
      }
    }

    winners.sort((a, b) =>
      a.winType === b.winType
        ? b.prize - a.prize
        : a.winType === 'WINNER-EXACT'
          ? -1
          : 1,
    );

    const last2Draw = existingDrawsByGame.get(last2Game) ?? null;
    const missingGames = scheduledGames.filter((g) => !existingDrawsByGame.has(g));

    return {
      draws: existingDrawsForSlot,
      last2Number: last2Draw ? last2Draw.winningNumber.slice(-2) : null,
      missingGames,
      pendingCount,
      checked,
      exactWinners,
      last2Winners,
      totalPayout,
      winners,
    };
  }, [existingDrawsForSlot, existingDrawsByGame, scheduledGames, last2Game, drawDate, drawTime, tickets]);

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

  async function handleDrawSubmit(e: FormEvent) {
    e.preventDefault();
    setDrawFeedback(null);
    setPrizeSaveMessage('');

    if (!drawDate) {
      setDrawFeedback({ type: 'error', message: 'Please select a Draw Date.' });
      return;
    }

    const toSave: { drawGame: DrawGame; winningNumber: string }[] = [];
    for (const g of scheduledGames) {
      const raw = (winningNumbers[g] ?? '').trim();
      if (!raw) continue;
      const req = getRequiredDigitsForGame(g);
      if (raw.length !== req || !/^\d+$/.test(raw)) {
        setDrawFeedback({
          type: 'error',
          message: `${g} Result must be exactly ${req} digits.`,
        });
        return;
      }
      toSave.push({ drawGame: g, winningNumber: raw });
    }

    if (toSave.length === 0) {
      setDrawFeedback({
        type: 'error',
        message: `Please enter at least one result (${scheduledGames.map((g) => `${g} Result`).join(' or ')}).`,
      });
      return;
    }

    const parsed = parseAndValidateRateInputs();
    if (!parsed.ok) {
      setDrawFeedback({ type: 'error', message: parsed.error });
      return;
    }

    setIsSavingDraw(true);
    try {
      if (onSaveDrawResults) {
        const res = await onSaveDrawResults({
          drawDate,
          drawTime,
          results: toSave,
          prizeRates: parsed.rates,
        });
        if (!res.ok) {
          setDrawFeedback({ type: 'error', message: res.error });
          return;
        }

        const totalWinners = res.slotSummary.winnersCount;
        const totalLost = res.slotSummary.lostCount;
        const totalChecked = res.slotSummary.ticketsCheckedCount;
        const gameTags = res.results
          .map((r) => {
            const last2Text = r.draw.governsLast2
              ? ` (Last2 ${r.draw.winningNumber.slice(-2)})`
              : ' (Exact only)';
            return r.corrected
              ? `${r.draw.drawGame} ${r.previousWinningNumber}→${r.draw.winningNumber}${last2Text}`
              : `${r.draw.drawGame} ${r.draw.winningNumber}${last2Text}`;
          })
          .join(' · ');

        const pendingSuffix =
          res.missingGames.length > 0
            ? ` Waiting for ${res.missingGames.join(', ')} (${res.slotSummary.stillPendingCount} pending).`
            : res.slotSummary.stillPendingCount > 0
              ? ` Warning: ${res.slotSummary.stillPendingCount} still pending.`
              : ' No Active/Pending tickets remain.';

        const syncSuffix =
          res.firestoreFailedCount > 0
            ? ` Firestore error on ${res.firestoreFailedCount} ticket(s): ${res.firestoreErrorMessage ?? 'check permissions'}.`
            : res.firestoreUpdatedCount > 0
              ? ` Synced ${res.firestoreUpdatedCount} ticket(s) to Firestore.`
              : '';

        if (res.noMatchWarning) {
          setDrawFeedback({
            type: 'error',
            message: `Result saved (${gameTags}). Checked 0 tickets, Winners 0, Lost 0. Warning: ${res.noMatchWarning}${syncSuffix}`,
          });
        } else {
          setDrawFeedback({
            type: res.firestoreFailedCount > 0 ? 'error' : 'success',
            message: `Result saved. Checked ${totalChecked} tickets, Winners ${totalWinners}, Lost ${totalLost}. [${gameTags}]${pendingSuffix}${syncSuffix}`,
          });
        }
        setWinningNumbers({});
        return;
      }

      // Fallback if onSaveDrawResults not supplied (single entry)
      const first = toSave[0];
      const res = await onSaveDrawResult({
        drawDate,
        drawTime,
        drawGame: first.drawGame,
        winningNumber: first.winningNumber,
        prizeRates: parsed.rates,
      });
      if (!res.ok) {
        setDrawFeedback({ type: 'error', message: res.error });
        return;
      }
      const checkedCount = res.ticketsCheckedCount ?? res.checkedCount;
      const syncSuffix =
        res.firestoreFailedCount && res.firestoreFailedCount > 0
          ? ` Firestore error on ${res.firestoreFailedCount} ticket(s): ${res.firestoreErrorMessage ?? 'check permissions'}.`
          : '';
      if (res.noMatchWarning) {
        setDrawFeedback({
          type: 'error',
          message: `Result saved. Checked 0 tickets, Winners 0, Lost 0. Warning: ${res.noMatchWarning}${syncSuffix}`,
        });
      } else {
        setDrawFeedback({
          type: res.firestoreFailedCount && res.firestoreFailedCount > 0 ? 'error' : 'success',
          message: `Result saved. Checked ${checkedCount} tickets, Winners ${res.winnersCount}, Lost ${res.lostCount}.${syncSuffix}`,
        });
      }
      setWinningNumbers({});
    } finally {
      setIsSavingDraw(false);
    }
  }

  async function handleRecheckClick() {
    if (!onRecheckDraw) return;
    setDrawFeedback(null);
    setPrizeSaveMessage('');
    const parsed = parseAndValidateRateInputs();
    const overrideRates = parsed.ok ? parsed.rates : undefined;
    setIsRechecking(true);
    try {
      const res = await onRecheckDraw(drawDate, drawTime, overrideRates);
      if (!res.ok) {
        setDrawFeedback({ type: 'error', message: res.error });
        return;
      }
      const pendingNote =
        res.missingGames.length > 0
          ? ` Waiting for ${res.missingGames.join(', ')} (${res.stillPendingCount} pending).`
          : res.stillPendingCount > 0
            ? ` Warning: ${res.stillPendingCount} still pending.`
            : ' No Active/Pending tickets remain.';
      const syncNote =
        res.firestoreFailedCount > 0
          ? ` Firestore error on ${res.firestoreFailedCount} ticket(s): ${res.firestoreErrorMessage ?? 'check permissions'}.`
          : res.firestoreUpdatedCount > 0
            ? ` Synced ${res.firestoreUpdatedCount} ticket(s) to Firestore.`
            : '';

      if (res.noMatchWarning) {
        setDrawFeedback({
          type: 'error',
          message: `0 tickets checked, 0 winners, 0 lost. Warning: ${res.noMatchWarning}${syncNote}`,
        });
      } else {
        setDrawFeedback({
          type: res.firestoreFailedCount > 0 ? 'error' : 'success',
          message: `${res.ticketsCheckedCount} tickets checked, ${res.winnersCount} winners, ${res.lostCount} lost.${pendingNote}${syncNote}`,
        });
      }
    } finally {
      setIsRechecking(false);
    }
  }

  function handleConfirmDeleteDraw(drawId: string) {
    if (!onDeleteDrawResult) return;
    setDrawFeedback(null);
    const res = onDeleteDrawResult(drawId);
    setConfirmDeleteDrawId(null);
    if (!res.ok) {
      setDrawFeedback({ type: 'error', message: res.error });
      return;
    }
    setDrawFeedback({
      type: 'success',
      message: `Deleted ${res.deletedDraw.drawGame ?? ''} result ${res.deletedDraw.winningNumber} for ${res.deletedDraw.drawDate} ${res.deletedDraw.drawTime ?? ''}. Reset ${res.resetBetCount} ${res.resetBetCount === 1 ? 'bet' : 'bets'} back to PENDING.`,
    });
  }

  function handleConfirmVoid(ticketKey: string, ticketLabel: string) {
    setVoidFeedback(null);
    void onVoidTicket(ticketKey).then((res) => {
      setConfirmVoidId(null);
      if (!res.ok) {
        setVoidFeedback({ type: 'error', message: res.error });
        return;
      }
      setVoidFeedback({
        type: 'success',
        message: `Ticket ${ticketLabel} voided by Admin.`,
      });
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Admin Panel
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Firebase Admin Connected
            </span>
            {adminEmail && <span className="text-xs text-slate-600">{adminEmail}</span>}
          </div>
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

      {/* a. Stats Cards (matched to Admin Tracker for same date/data) */}
      <section aria-label="Today statistics" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7 tabular-nums">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Gross Today ({today})</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">
            {formatMoney(todayTrackerTotals.grossSales)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Commission (10%)</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-amber-800">
            {formatMoney(todayTrackerTotals.commission)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Net Sales</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-blue-900">
            {formatMoney(todayTrackerTotals.netRemit)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Payouts Paid</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">
            {formatMoney(todayTrackerTotals.payoutsPaid)}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <p className="text-xs font-semibold text-emerald-800">Agent To Remit</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-emerald-900">
            {formatMoney(todayTrackerTotals.agentToRemit)}
          </p>
        </div>
        <div className="rounded-2xl border border-orange-300 bg-orange-50 p-4">
          <p className="text-xs font-semibold text-orange-800">Admin To Transfer Pending</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-red-700">
            {formatMoney(todayTrackerTotals.adminToTransferPending)}
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:col-span-1">
          <p className="text-xs font-semibold text-blue-800">Admin Transferred</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-blue-950">
            {formatMoney(todayTrackerTotals.adminTransferred)}
          </p>
        </div>
      </section>

      {/* Version 10: Admin Tracker Table per Agent / Draw / Carryover / Opening Verification */}
      <AdminTrackerPanel
        tickets={tickets}
        agents={agents}
        remittances={remittances}
        adminTransfers={adminTransfers}
        dailyHistory={dailyHistory}
        verifications={verifications}
        nowMs={nowMs}
        lastAutoCloseDate={lastAutoCloseDate}
        onVerifyOpening={onVerifyOpening}
        onRecordRemittance={onRecordRemittance}
        onRecordAdminTransfer={onRecordAdminTransfer}
        onPayWinner={onPayWinner}
        onRunEndOfDay={handleCloseDayClick}
      />

      {appUsers &&
        auditLogs &&
        onCreateAppUser &&
        onResetAppUserPin &&
        onSetAppUserStatus && (
          <AdminUsersPanel
            users={appUsers}
            auditLogs={auditLogs}
            currentUsername={currentUsername}
            nowMs={nowMs}
            onCreateUser={onCreateAppUser}
            onResetUserPin={onResetAppUserPin}
            onSetUserStatus={onSetAppUserStatus}
          />
        )}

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

              <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-950">
                <p className="font-bold">
                  Scheduled Draws ({scheduledGames.join(' + ')})
                </p>
                <p className="mt-0.5 text-blue-900/90">{scheduleRuleDesc}</p>
              </div>

              <div
                className={`grid grid-cols-1 gap-4 ${
                  scheduledGames.length > 1 ? 'sm:grid-cols-2' : ''
                }`}
              >
                {scheduledGames.map((g) => {
                  const gDigits = getRequiredDigitsForGame(g);
                  const isLast2Src = g === last2Game;
                  const inputId = `winning-number-${g}`;
                  const val = winningNumbers[g] ?? '';
                  const existing = existingDrawsByGame.get(g);
                  return (
                    <div key={g}>
                      <label
                        htmlFor={inputId}
                        className="flex flex-wrap items-center justify-between gap-1 text-sm font-semibold text-slate-800"
                      >
                        <span>
                          {g} Result ({gDigits} digits)
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            isLast2Src
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isLast2Src ? 'Governs Last 2' : 'Exact only (NO Last 2)'}
                        </span>
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        inputMode="numeric"
                        maxLength={gDigits}
                        value={val}
                        onChange={(e) =>
                          setWinningNumbers((prev) => ({
                            ...prev,
                            [g]: sanitizeLotteryNumberInput(e.target.value).slice(
                              0,
                              gDigits,
                            ),
                          }))
                        }
                        placeholder={placeholderByGame[g]}
                        className="mt-1.5 block min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-center font-mono text-2xl font-bold tracking-[0.16em] text-slate-900 placeholder:tracking-normal placeholder:text-base placeholder:font-medium placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                      />
                      <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                        {val.length === gDigits
                          ? isLast2Src
                            ? `Last 2 digits: ${val.slice(-2)} · Will check ${g} Exact & Last 2`
                            : `Will check ${g} Exact only (Last 2 comes from ${last2Game})`
                          : existing
                            ? `Saved: ${existing.winningNumber}${isLast2Src ? ` (Last2 ${existing.winningNumber.slice(-2)})` : ''} · Enter new to correct`
                            : isLast2Src
                              ? `Enter ${gDigits} digits (${g} Exact + Last 2)`
                              : `Enter ${gDigits} digits (${g} Exact only)`}
                      </p>
                    </div>
                  );
                })}
              </div>

              <p className="text-xs text-slate-500 tabular-nums">
                {pendingBetsCount} pending / {slotBets.length} total active bets for {drawDate} {drawTime}.
                {scheduledGames.length > 1
                  ? ` You can save 3D alone first (${last2Game} Exact & Last 2 stay PENDING until ${last2Game} is entered), or enter both together.`
                  : ''}
              </p>

              {existingDrawsForSlot.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Saved for {drawDate} {drawTime}:{' '}
                    {existingDrawsForSlot.map((d, idx) => (
                      <span key={d.id}>
                        {idx > 0 ? ' · ' : ''}
                        {d.drawGame}{' '}
                        <strong className="font-mono font-bold">{d.winningNumber}</strong>
                        {d.drawGame === last2Game ? (
                          <>
                            {' '}
                            (Last2:{' '}
                            <strong className="font-mono font-bold">
                              {d.winningNumber.slice(-2)}
                            </strong>
                            )
                          </>
                        ) : null}
                      </span>
                    ))}
                    . Saving a filled game that already exists will <strong>correct</strong> it, re-check that game&apos;s bets, and log old vs new in Audit Log.
                  </span>
                </div>
              )}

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
                      Auto-Match Preview · {drawTime}{' '}
                      {livePreview.entries.map((e, idx) => (
                        <span key={e.drawGame}>
                          {idx > 0 ? ' · ' : ''}
                          {e.drawGame}{' '}
                          <span className="font-mono font-bold text-blue-700">
                            {e.winningNumber}
                          </span>
                        </span>
                      ))}{' '}
                      {livePreview.last2Number ? (
                        <span className="text-xs font-semibold text-slate-600">
                          (Last 2 from {last2Game}:{' '}
                          <span className="font-mono text-slate-900">
                            {livePreview.last2Number}
                          </span>
                          )
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700">
                          (Last 2 stays PENDING until {last2Game} is entered)
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {livePreview.totalWinners} winning / {livePreview.totalChecked} checked
                    </p>
                  </div>
                  {livePreview.stillMissingGames.length > 0 && (
                    <p className="text-xs font-medium text-amber-800">
                      Not entered yet: {livePreview.stillMissingGames.join(', ')} (those bets and{' '}
                      {livePreview.stillMissingGames.includes(last2Game) ? 'Last 2 ' : ''}
                      stay PENDING).
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums sm:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                      <p className="font-semibold text-slate-500">Checked</p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                        {livePreview.totalChecked}
                      </p>
                    </div>
                    <div
                      className={`rounded-lg border px-2.5 py-2 ${
                        livePreview.exactWinners > 0
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      <p className="font-semibold">Exact Winners</p>
                      <p className="mt-0.5 font-mono text-sm font-bold">
                        {livePreview.exactWinners}
                      </p>
                    </div>
                    <div
                      className={`rounded-lg border px-2.5 py-2 ${
                        livePreview.last2Winners > 0
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      <p className="font-semibold">Last 2 Winners</p>
                      <p className="mt-0.5 font-mono text-sm font-bold">
                        {livePreview.last2Winners}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                      <p className="font-semibold text-slate-500">Total Payout</p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                        {formatMoney(livePreview.totalPayout)}
                      </p>
                    </div>
                  </div>

                  {livePreview.matches.length > 0 ? (
                    <ul className="max-h-56 divide-y divide-slate-200/80 overflow-y-auto border-t border-slate-200 pt-1 text-xs tabular-nums">
                      {livePreview.matches.map((m) => (
                        <li
                          key={m.betId}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <div className="min-w-0 text-slate-800">
                            <span className="font-mono font-bold text-slate-900">
                              {m.chosenNumber}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>Bet {formatMoney(m.betAmount)}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-medium">{m.buyerName}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="text-slate-600">Agent: {m.agentLabel}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-900">
                              {m.winType}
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
                        ? `No active tickets found for ${drawDate} ${drawTime}.`
                        : 'No bets match this winning number.'}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="submit"
                  disabled={isSavingDraw || isRechecking}
                  className="flex min-h-[50px] flex-1 items-center justify-center rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-400 active:scale-[0.99]"
                >
                  {isSavingDraw
                    ? 'Saving & Checking...'
                    : existingDrawsForSlot.some(
                          (d) =>
                            (winningNumbers[d.drawGame ?? '3D'] ?? '').trim().length >
                            0,
                        )
                      ? 'Update & Re-Check Result'
                      : 'Save Result'}
                </button>
                {onRecheckDraw && (
                  <button
                    type="button"
                    onClick={() => void handleRecheckClick()}
                    disabled={isSavingDraw || isRechecking}
                    className="flex min-h-[50px] items-center justify-center rounded-xl border border-amber-400 bg-amber-50 px-5 text-sm font-semibold text-amber-950 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap active:scale-[0.99]"
                  >
                    {isRechecking
                      ? 'Rechecking...'
                      : 'Recheck Tickets for this Draw'}
                  </button>
                )}
              </div>
            </form>

            {savedSlotReport && (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                <div className="flex flex-col gap-2">
                  <div>
                    <p className="text-sm font-bold text-emerald-950 tabular-nums">
                      Saved Results · {drawDate} {drawTime}
                      {savedSlotReport.missingGames.length > 0 && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                          Waiting: {savedSlotReport.missingGames.join(', ')} ({savedSlotReport.pendingCount} pending)
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {savedSlotReport.draws.map((d) => {
                      const dIsLast2 = d.drawGame === last2Game;
                      return (
                        <div
                          key={d.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-xs tabular-nums"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">{d.drawGame}:</span>
                            <span className="font-mono text-sm font-bold text-blue-800">
                              {d.winningNumber}
                            </span>
                            {dIsLast2 ? (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-900">
                                Last 2: {d.winningNumber.slice(-2)}
                              </span>
                            ) : (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                Exact only
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (d.drawGame) {
                                  setWinningNumbers((prev) => ({
                                    ...prev,
                                    [d.drawGame!]: d.winningNumber,
                                  }));
                                }
                                setDrawFeedback(null);
                              }}
                              className="min-h-[30px] rounded-lg border border-blue-300 bg-white px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 whitespace-nowrap"
                            >
                              Edit {d.drawGame}
                            </button>
                            {onDeleteDrawResult &&
                              (confirmDeleteDrawId === d.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDeleteDraw(d.id)}
                                    className="min-h-[30px] rounded-lg bg-red-700 px-2.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDrawId(null)}
                                    className="min-h-[30px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDrawId(d.id)}
                                  className="min-h-[30px] rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                                >
                                  Delete
                                </button>
                              ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums sm:grid-cols-4">
                  <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2">
                    <p className="font-semibold text-slate-500">Tickets Checked</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                      {savedSlotReport.checked}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2">
                    <p className="font-semibold text-slate-500">Exact Winners</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                      {savedSlotReport.exactWinners}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2">
                    <p className="font-semibold text-slate-500">Last 2 Winners</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                      {savedSlotReport.last2Winners}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2">
                    <p className="font-semibold text-slate-500">Total Payout</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                      {formatMoney(savedSlotReport.totalPayout)}
                    </p>
                  </div>
                </div>

                {savedSlotReport.winners.length > 0 ? (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-emerald-950">
                      Winning Tickets ({savedSlotReport.winners.length})
                    </p>
                    <ul className="max-h-60 divide-y divide-emerald-200/70 overflow-y-auto rounded-lg border border-emerald-200 bg-white px-3 text-xs tabular-nums">
                      {savedSlotReport.winners.map((w) => (
                        <li
                          key={w.betId}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-slate-900">
                              {w.chosenNumber}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-medium text-slate-800">
                              {w.buyerName}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span className="text-slate-600">
                              Agent: {w.agentLabel}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span className="text-slate-600">
                              Bet {formatMoney(w.betAmount)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-900">
                              {w.winType}
                            </span>
                            <span className="font-mono font-bold text-emerald-800">
                              +{formatMoney(w.prize)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    No winning tickets for this draw result.
                  </p>
                )}
              </div>
            )}

            {recentDraws.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold text-slate-500">
                  Recent Saved Draws
                </h3>
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {recentDraws.map((d) => (
                    <li
                      key={d.id}
                      className="flex flex-col gap-2 py-2.5 tabular-nums sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-sm font-bold text-slate-900">
                          {d.winningNumber}
                        </span>
                        {!d.isManualHistory &&
                        d.drawTime &&
                        d.drawGame &&
                        isLast2GoverningDraw(d.drawDate, d.drawTime, d.drawGame) ? (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 border border-emerald-200">
                            Last2: {d.winningNumber.slice(-2)}
                          </span>
                        ) : !d.isManualHistory && d.drawTime && d.drawGame ? (
                          <span className="rounded bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
                            Exact only
                          </span>
                        ) : null}
                        <span className="text-xs font-semibold text-slate-700">
                          {d.drawGame ?? 'Draw'}
                        </span>
                        <span className="text-xs text-slate-500">
                          {d.drawDate}
                          {d.drawTime ? ` · ${d.drawTime}` : ''}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-slate-600">
                          {d.isManualHistory
                            ? d.winnersCount === 0
                              ? `${formatMoney(d.prizeAmount)} · No winner, prize carried over`
                              : `${formatMoney(d.prizeAmount)} · ${d.winnersCount} ${d.winnersCount === 1 ? 'winner' : 'winners'}`
                            : `${d.exactWinnersCount ?? 0} Exact · ${d.last2WinnersCount ?? 0} Last2 / ${d.checkedCount} checked${typeof d.totalEstimatedPayout === 'number' ? ` · ${formatMoney(d.totalEstimatedPayout)}` : ''}`}
                        </span>
                        {!d.isManualHistory && d.drawTime && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDrawDate(d.drawDate);
                                setDrawTime(d.drawTime!);
                                if (d.drawGame) {
                                  setWinningNumbers({ [d.drawGame]: d.winningNumber });
                                }
                                setDrawFeedback(null);
                              }}
                              className="min-h-[28px] rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              View / Edit
                            </button>
                            {onDeleteDrawResult &&
                              (confirmDeleteDrawId === d.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDeleteDraw(d.id)}
                                    className="min-h-[28px] rounded-md bg-red-700 px-2 text-[11px] font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDrawId(null)}
                                    className="min-h-[28px] rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDrawId(d.id)}
                                  className="min-h-[28px] rounded-md border border-red-200 bg-white px-2 text-[11px] font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                                >
                                  Delete
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                Winning Tickets
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 font-bold text-red-800">
                  Unpaid Total:{' '}
                  {formatMoney(
                    winningTickets
                      .filter((t) => !t.paid)
                      .reduce((sum, t) => sum + (Number(t.prizeWon) || 0), 0),
                  )}
                </span>
                <span className="font-medium text-slate-500">
                  {winningTickets.filter((t) => !t.paid).length} unpaid ·{' '}
                  {winningTickets.length} total
                </span>
              </div>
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
                    .map((b) => `${b.chosenNumber} (${getBetWinLabel(b) ?? b.matchedTier ?? 'WINNING'})`)
                    .join(', ');
                  const ticketKey = getTicketKey(ticket);
                  return (
                    <li
                      key={ticketKey}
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
                        <div className="inline-flex min-h-[44px] flex-col items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-1 text-center text-xs font-semibold text-emerald-800 whitespace-nowrap shrink-0">
                          <span>PAID</span>
                          {ticket.paidAt ? (
                            <span className="font-mono text-[10px] font-medium text-emerald-700">
                              {formatPaidDateTime(ticket.paidAt)}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePayClick(ticketKey)}
                          className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 active:scale-[0.98] whitespace-nowrap shrink-0"
                        >
                          Mark PAID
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
                Void Tickets
              </h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {voidableTickets.length} active · {voidedCount} voided
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Agents can void one line within 3 min and before draw cut-off. Admin can void anytime.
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
                No active tickets available to void.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {voidableTickets.map(({ ticket, info }) => {
                  const bets = getTicketBets(ticket);
                  const ticketKey = getTicketKey(ticket);
                  const isConfirming = confirmVoidId === ticketKey;
                  return (
                    <li key={ticketKey} className="py-3 first:pt-1 last:pb-0">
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
                            {info.agentCanVoid
                              ? `Agent void: ${formatDurationShort(info.agentRemainingMs)} left`
                              : !info.isBeforeCutoff
                                ? 'Past draw cut-off (Admin can void)'
                                : 'Agent window expired (Admin can void)'}
                          </p>
                        </div>

                        {isConfirming ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleConfirmVoid(ticketKey, ticket.id)}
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
                            onClick={() => setConfirmVoidId(ticketKey)}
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
