import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Flame,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  UserPlus,
  X,
} from 'lucide-react';
import {
  DRAW_TIMES,
  type AdminTransferRecord,
  type AgentDailyHistoryRecord,
  type AppUser,
  type AppUserStatus,
  type BetLimitGameKey,
  type ClosedNumberGame,
  type ClosedNumberRecord,
  type DayCloseRecord,
  type DrawGame,
  type DrawResult,
  type DrawTime,
  type LimitSettings,
  type PerGameBetLimits,
  type PerUserDailyComputation,
  type PrizeRates,
  type Ticket,
  type UserRole,
} from '../types';
import {
  computePerUserDailyList,
  formatDurationShort,
  formatMoney,
  formatTimeShort,
  getDayName,
  getDefaultDrawTime,
  getHotNumberStatsForGame,
  getLast2GoverningGame,
  getMaxBetForGame,
  getRequiredDigitsForGame,
  getScheduledGames,
  getTicketBets,
  getTicketKey,
  getTodayLocalDate,
  isTicketAdminVoidAllowed,
  normalizeDrawDate,
  normalizeDrawTime,
  normalizeTicketStatusValue,
  roundMoney,
  sanitizeLotteryNumberInput,
} from '../storage';

type AdminSectionTab =
  | 'computation'
  | 'tickets'
  | 'results'
  | 'numbers'
  | 'users'
  | 'close-day';

const ADMIN_TABS: { id: AdminSectionTab; label: string }[] = [
  { id: 'computation', label: 'Computation' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'results', label: 'Results' },
  { id: 'numbers', label: 'Numbers' },
  { id: 'users', label: 'Users' },
  { id: 'close-day', label: 'Close Day' },
];

const CLOSED_GAMES: ClosedNumberGame[] = ['3D', '4D', '6D', 'Last 2'];

interface AdminDashboardProps {
  unlocked: boolean;
  adminEmail: string;
  authChecking: boolean;
  authError: string;
  currentUsername: string;
  onAdminSignIn: (
    email: string,
    password: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onAdminSignOut: () => Promise<void>;

  tickets: Ticket[];
  draws: DrawResult[];
  prizeRates: PrizeRates;
  limits: LimitSettings;
  appUsers: AppUser[];
  dailyHistory: AgentDailyHistoryRecord[];
  adminTransfers: AdminTransferRecord[];
  dayCloses: DayCloseRecord[];
  closedNumbers: ClosedNumberRecord[];
  closedDates: string[];
  nowMs: number;

  onVoidTicket: (
    ticketId: string,
  ) => Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }>;
  onSavePrizeRates: (
    next: PrizeRates,
  ) => { ok: true } | { ok: false; error: string };
  onSaveLimits: (
    next: LimitSettings,
  ) => { ok: true } | { ok: false; error: string };
  onSaveDrawResults: (
    entries: {
      drawDate: string;
      drawTime: DrawTime;
      drawGame: DrawGame;
      winningNumber: string;
    }[],
    prizeRatesOverride?: PrizeRates,
  ) => Promise<
    | {
        ok: true;
        results: {
          draw: DrawResult;
          checkedCount: number;
          winnersCount: number;
          lostCount: number;
          totalEstimatedPayout: number;
          corrected: boolean;
        }[];
        slotSummary: {
          ticketsCheckedCount: number;
          winnersCount: number;
          lostCount: number;
          stillPendingCount: number;
          totalEstimatedPayout: number;
        };
        firestoreErrorMessage?: string;
      }
    | { ok: false; error: string }
  >;
  onDeleteDrawResult: (
    drawId: string,
  ) =>
    | { ok: true; deletedDraw: DrawResult; resetBetCount: number }
    | { ok: false; error: string };

  onCreateAppUser: (input: {
    name: string;
    username: string;
    pin: string;
    role: UserRole;
    status: AppUserStatus;
  }) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
  onResetAppUserPin: (
    userId: string,
    newPin: string,
  ) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
  onSetAppUserStatus: (
    userId: string,
    nextStatus: AppUserStatus,
  ) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;

  onCloseNumber: (input: {
    game: ClosedNumberGame;
    number: string;
    drawTime: 'ALL' | DrawTime;
  }) => { ok: true; record: ClosedNumberRecord } | { ok: false; error: string };
  onReopenNumber: (id: string) => void;

  onRecordAdminAddedAmount: (input: {
    userKey: string;
    username: string;
    displayName: string;
    date: string;
    drawTime: DrawTime;
    amount: number;
    note?: string;
  }) => { ok: true; record: AdminTransferRecord } | { ok: false; error: string };

  onCloseDate: (dateStr: string) => DayCloseRecord;
  onReopenDate: (dateStr: string) => void;
}

function formatSimpleStatus(status: string): { label: string; className: string } {
  const s = normalizeTicketStatusValue(status);
  if (s === 'WINNING') return { label: 'Winning', className: 'text-emerald-700 font-semibold' };
  if (s === 'Losing') return { label: 'Lost', className: 'text-slate-600 font-medium' };
  if (s === 'Voided') return { label: 'Void', className: 'text-red-700 font-medium' };
  return { label: 'Pending', className: 'text-amber-700 font-semibold' };
}

function getBetGameLabel(chosenNumber: string, betType?: string): string {
  if (betType === 'last2' || chosenNumber.length === 2) return 'Last 2';
  if (chosenNumber.length === 3) return '3D';
  if (chosenNumber.length === 4) return '4D';
  if (chosenNumber.length === 6) return '6D';
  return '—';
}

export function AdminDashboard({
  unlocked,
  adminEmail,
  authChecking,
  authError,
  currentUsername,
  onAdminSignIn,
  onAdminSignOut,
  tickets,
  draws,
  prizeRates,
  limits,
  appUsers,
  dailyHistory,
  adminTransfers,
  closedNumbers,
  closedDates,
  nowMs,
  onVoidTicket,
  onSavePrizeRates,
  onSaveLimits,
  onSaveDrawResults,
  onDeleteDrawResult,
  onCreateAppUser,
  onResetAppUserPin,
  onSetAppUserStatus,
  onCloseNumber,
  onReopenNumber,
  onRecordAdminAddedAmount,
  onCloseDate,
  onReopenDate,
}: AdminDashboardProps) {
  const today = getTodayLocalDate(nowMs);
  const [activeTab, setActiveTab] = useState<AdminSectionTab>('computation');
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Firebase Admin login form (only if Firebase Auth session is disconnected)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Computation user detail drawer
  const [selectedUserKey, setSelectedUserKey] = useState<string | null>(null);
  const [addedAmountInput, setAddedAmountInput] = useState('');
  const [addedDrawTime, setAddedDrawTime] = useState<DrawTime>(() => getDefaultDrawTime());
  const [addedNote, setAddedNote] = useState('');

  // Tickets filters
  const [ticketUserFilter, setTicketUserFilter] = useState<string>('ALL');
  const [ticketDrawFilter, setTicketDrawFilter] = useState<'ALL' | DrawTime>('ALL');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<
    'ALL' | 'Pending' | 'WINNING' | 'Losing' | 'Voided'
  >('ALL');
  const [ticketSearch, setTicketSearch] = useState('');
  const [confirmVoidKey, setConfirmVoidKey] = useState<string | null>(null);
  const [voidBusyKey, setVoidBusyKey] = useState<string | null>(null);

  // Results & Winning Price
  const [resultDrawTime, setResultDrawTime] = useState<DrawTime>(() => getDefaultDrawTime());
  const [winningInputs, setWinningInputs] = useState<Partial<Record<DrawGame, string>>>({});
  const [isSavingResult, setIsSavingResult] = useState(false);
  const [confirmDeleteDrawId, setConfirmDeleteDrawId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState<{
    last2: string;
    '3D': string;
    '4D': string;
    '6D': string;
  }>(() => ({
    last2: String(prizeRates.last2),
    '3D': String(prizeRates['3D']),
    '4D': String(prizeRates['4D']),
    '6D': String(prizeRates['6D']),
  }));
  const [limitDraft, setLimitDraft] = useState<Record<BetLimitGameKey, string>>(() => ({
    '3D': String(getMaxBetForGame(limits, '3D')),
    '4D': String(getMaxBetForGame(limits, '4D')),
    '6D': String(getMaxBetForGame(limits, '6D')),
    last2: String(getMaxBetForGame(limits, 'last2')),
  }));

  // Closed Hot Numbers & Hot Tracker
  const [closeGame, setCloseGame] = useState<ClosedNumberGame>('3D');
  const [closeDrawTime, setCloseDrawTime] = useState<'ALL' | DrawTime>('ALL');
  const [closeNumInput, setCloseNumInput] = useState('');
  const [hotGameTab, setHotGameTab] = useState<ClosedNumberGame>('3D');

  // Users (single unified list)
  const [newUserName, setNewUserName] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserPin, setNewUserPin] = useState('');
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [editingPinUserId, setEditingPinUserId] = useState<string | null>(null);
  const [editPinValue, setEditPinValue] = useState('');
  const [userBusyId, setUserBusyId] = useState<string | null>(null);

  // Close Day confirmation
  const [confirmCloseDay, setConfirmCloseDay] = useState(false);
  const [historyUserFilter, setHistoryUserFilter] = useState<string>('ALL');

  const isSelectedDateClosed = closedDates.includes(selectedDate);

  // 1. Per-user separate daily computation (strictly unmixed!)
  const userComputations = useMemo(
    () =>
      computePerUserDailyList({
        dateStr: selectedDate,
        appUsers,
        tickets,
        dailyHistory,
        adminTransfers,
      }),
    [selectedDate, appUsers, tickets, dailyHistory, adminTransfers],
  );

  // Grand Total shown cleanly at the bottom only
  const grandTotal = useMemo(() => {
    return userComputations.reduce(
      (acc, u) => ({
        previousCarryover: roundMoney(acc.previousCarryover + u.previousCarryover),
        grossSales: roundMoney(acc.grossSales + u.grossSales),
        commission: roundMoney(acc.commission + u.commission),
        netSales: roundMoney(acc.netSales + u.netSales),
        totalPool: roundMoney(acc.totalPool + u.totalPool),
        totalPayout: roundMoney(acc.totalPayout + u.totalPayout),
        adminAddedAmount: roundMoney(acc.adminAddedAmount + u.adminAddedAmount),
        shortfall: roundMoney(acc.shortfall + u.shortfall),
        carryoverToNextDay: roundMoney(acc.carryoverToNextDay + u.carryoverToNextDay),
        ticketCount: acc.ticketCount + u.ticketCount,
      }),
      {
        previousCarryover: 0,
        grossSales: 0,
        commission: 0,
        netSales: 0,
        totalPool: 0,
        totalPayout: 0,
        adminAddedAmount: 0,
        shortfall: 0,
        carryoverToNextDay: 0,
        ticketCount: 0,
      },
    );
  }, [userComputations]);

  const selectedUserComp: PerUserDailyComputation | null = useMemo(
    () => userComputations.find((u) => u.userKey === selectedUserKey) ?? null,
    [userComputations, selectedUserKey],
  );

  // All tickets for selected date with canonical user info
  const dayTicketsWithOwner = useMemo(() => {
    const map = new Map<string, PerUserDailyComputation>();
    for (const u of userComputations) {
      for (const t of u.tickets) {
        map.set(getTicketKey(t), u);
      }
    }
    return tickets
      .filter((t) => normalizeDrawDate(t.date, t.drawAt ?? t.createdAt) === selectedDate)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((t) => {
        const owner = map.get(getTicketKey(t));
        return {
          ticket: t,
          ownerKey: owner?.userKey ?? (t.username || t.agentCode || 'unassigned').toLowerCase(),
          ownerName: owner?.displayName ?? t.agentName ?? t.agentCode ?? 'Unassigned',
        };
      });
  }, [tickets, selectedDate, userComputations]);

  const filteredTickets = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return dayTicketsWithOwner.filter(({ ticket, ownerKey, ownerName }) => {
      if (ticketUserFilter !== 'ALL' && ownerKey !== ticketUserFilter) return false;
      const tDraw = normalizeDrawTime(ticket.drawTime ?? ticket.draw, ticket.drawAt);
      if (ticketDrawFilter !== 'ALL' && tDraw !== ticketDrawFilter) return false;
      const normStatus = normalizeTicketStatusValue(ticket.status);
      if (ticketStatusFilter !== 'ALL') {
        if (ticketStatusFilter === 'Pending') {
          if (normStatus === 'WINNING' || normStatus === 'Losing' || normStatus === 'Voided') {
            return false;
          }
        } else if (normStatus !== ticketStatusFilter) {
          return false;
        }
      }
      if (!q) return true;
      const bets = getTicketBets(ticket);
      return (
        ticket.id.toLowerCase().includes(q) ||
        ownerName.toLowerCase().includes(q) ||
        bets.some((b) => b.chosenNumber.includes(q))
      );
    });
  }, [dayTicketsWithOwner, ticketUserFilter, ticketDrawFilter, ticketStatusFilter, ticketSearch]);

  // Scheduled games & existing saved draws for Results tab
  const scheduledGames = useMemo(
    () => getScheduledGames(selectedDate, resultDrawTime),
    [selectedDate, resultDrawTime],
  );
  const last2Game = useMemo(
    () => getLast2GoverningGame(selectedDate, resultDrawTime),
    [selectedDate, resultDrawTime],
  );
  const savedDrawsForDate = useMemo(
    () =>
      draws
        .filter(
          (d) => !d.isManualHistory && normalizeDrawDate(d.drawDate) === selectedDate,
        )
        .sort((a, b) => (a.drawTime ?? '').localeCompare(b.drawTime ?? '')),
    [draws, selectedDate],
  );

  // Winners grouped strictly per user for selectedDate + resultDrawTime
  const winnersByUserForSlot = useMemo(() => {
    const groups: {
      userKey: string;
      displayName: string;
      totalPayout: number;
      tickets: Ticket[];
    }[] = [];
    for (const u of userComputations) {
      const slotWins = u.tickets.filter((t) => {
        const s = normalizeTicketStatusValue(t.status);
        if (s !== 'WINNING') return false;
        const tDraw = normalizeDrawTime(t.drawTime ?? t.draw, t.drawAt);
        return tDraw === resultDrawTime;
      });
      if (slotWins.length === 0) continue;
      groups.push({
        userKey: u.userKey,
        displayName: u.displayName,
        totalPayout: roundMoney(
          slotWins.reduce((sum, t) => sum + (Number(t.prizeWon) || 0), 0),
        ),
        tickets: slotWins,
      });
    }
    return groups;
  }, [userComputations, resultDrawTime]);

  // Hot Numbers Tracker (Admin Only)
  const hotStats = useMemo(
    () => getHotNumberStatsForGame(draws, hotGameTab),
    [draws, hotGameTab],
  );

  // Unified Users list: carryovers matched per user
  const unifiedUsersList = useMemo(() => {
    const compMap = new Map<string, PerUserDailyComputation>();
    for (const c of userComputations) {
      compMap.set(c.username, c);
    }
    return [...appUsers]
      .sort((a, b) => {
        const aIsLea = a.username === 'lea' || a.name.toLowerCase() === 'lea';
        const bIsLea = b.username === 'lea' || b.name.toLowerCase() === 'lea';
        if (aIsLea && !bIsLea) return -1;
        if (!aIsLea && bIsLea) return 1;
        if (a.role !== b.role) return a.role === 'Admin' ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((user) => ({
        user,
        carryover: compMap.get(user.username)?.carryoverToNextDay ?? 0,
      }));
  }, [appUsers, userComputations]);

  // History rows filtered by user
  const filteredHistoryRows = useMemo(() => {
    return dailyHistory
      .filter((h) => {
        if (historyUserFilter === 'ALL') return true;
        const uCode = (h.agentCode || h.agentName || '').trim().toLowerCase();
        return uCode === historyUserFilter || h.agentName.trim().toLowerCase() === historyUserFilter;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.closedAt.localeCompare(a.closedAt));
  }, [dailyHistory, historyUserFilter]);

  function showOk(text: string) {
    setBanner({ type: 'ok', text });
  }
  function showError(text: string) {
    setBanner({ type: 'error', text });
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError('');
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError('Enter your Admin email and password.');
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await onAdminSignIn(loginEmail.trim(), loginPassword);
      if (!res.ok) {
        setLoginError(res.error);
        setLoginPassword('');
      }
    } finally {
      setIsLoggingIn(false);
    }
  }

  async function handleConfirmVoid(ticket: Ticket) {
    const key = getTicketKey(ticket);
    setVoidBusyKey(key);
    setBanner(null);
    try {
      const res = await onVoidTicket(key);
      setConfirmVoidKey(null);
      if (!res.ok) {
        showError(res.error);
      } else {
        showOk(`Ticket ${ticket.id} voided.`);
      }
    } finally {
      setVoidBusyKey(null);
    }
  }

  function handleSavePricesSubmit(e: FormEvent) {
    e.preventDefault();
    const nextRates: PrizeRates = {
      last2: Number(priceDraft.last2),
      '3D': Number(priceDraft['3D']),
      '4D': Number(priceDraft['4D']),
      '6D': Number(priceDraft['6D']),
    };
    const res = onSavePrizeRates(nextRates);
    if (!res.ok) {
      showError(res.error);
      return;
    }
    showOk('Winning prices updated.');
  }

  function handleSaveBetLimitsSubmit(e: FormEvent) {
    e.preventDefault();
    const keys: BetLimitGameKey[] = ['3D', '4D', '6D', 'last2'];
    const nextPerGame: PerGameBetLimits = {
      '3D': Number(limitDraft['3D']),
      '4D': Number(limitDraft['4D']),
      '6D': Number(limitDraft['6D']),
      last2: Number(limitDraft.last2),
    };
    for (const k of keys) {
      const val = nextPerGame[k];
      if (!Number.isFinite(val) || val <= 0) {
        showError(`${k === 'last2' ? 'Last 2' : k} Max Bet Per Number must be more than 0.`);
        return;
      }
    }
    const maxOverall = Math.max(
      nextPerGame['3D'],
      nextPerGame['4D'],
      nextPerGame['6D'],
      nextPerGame.last2,
    );
    const res = onSaveLimits({
      ...limits,
      maxBetPerNumber: maxOverall,
      perGameMaxBet: nextPerGame,
    });
    if (!res.ok) {
      showError(res.error);
      return;
    }
    showOk('Admin bet limits saved. New limits apply to new tickets only.');
  }

  async function handleSaveResultSubmit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const toSave: {
      drawDate: string;
      drawTime: DrawTime;
      drawGame: DrawGame;
      winningNumber: string;
    }[] = [];

    for (const g of scheduledGames) {
      const raw = sanitizeLotteryNumberInput(winningInputs[g] ?? '');
      if (!raw) continue;
      const req = getRequiredDigitsForGame(g);
      if (raw.length !== req) {
        showError(`${g} winning number must be exactly ${req} digits.`);
        return;
      }
      toSave.push({
        drawDate: selectedDate,
        drawTime: resultDrawTime,
        drawGame: g,
        winningNumber: raw,
      });
    }

    if (toSave.length === 0) {
      showError('Enter at least one winning number.');
      return;
    }

    const nextRates: PrizeRates = {
      last2: Number(priceDraft.last2) || prizeRates.last2,
      '3D': Number(priceDraft['3D']) || prizeRates['3D'],
      '4D': Number(priceDraft['4D']) || prizeRates['4D'],
      '6D': Number(priceDraft['6D']) || prizeRates['6D'],
    };

    setIsSavingResult(true);
    try {
      const res = await onSaveDrawResults(toSave, nextRates);
      if (!res.ok) {
        showError(res.error);
        return;
      }
      setWinningInputs({});
      const summary = res.slotSummary;
      const errSuffix = res.firestoreErrorMessage
        ? ` (Cloud sync warning: ${res.firestoreErrorMessage})`
        : '';
      showOk(
        `Result saved for ${selectedDate} ${resultDrawTime}. ${summary.winnersCount} Winning, ${summary.lostCount} Lost, Total Payout ${formatMoney(summary.totalEstimatedPayout)}.${errSuffix}`,
      );
    } finally {
      setIsSavingResult(false);
    }
  }

  function handleCloseNumberSubmit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const res = onCloseNumber({
      game: closeGame,
      number: closeNumInput,
      drawTime: closeDrawTime,
    });
    if (!res.ok) {
      showError(res.error);
      return;
    }
    setCloseNumInput('');
    showOk(
      `Closed ${res.record.game} number ${res.record.number} (${res.record.drawTime === 'ALL' ? 'All Draws' : res.record.drawTime}).`,
    );
  }

  async function handleCreateUserSubmit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    if (!newUserName.trim() || !newUserUsername.trim() || !newUserPin.trim()) {
      showError('Enter name, username, and PIN.');
      return;
    }
    setIsCreatingUser(true);
    try {
      const res = await onCreateAppUser({
        name: newUserName.trim(),
        username: newUserUsername.trim(),
        pin: newUserPin.trim(),
        role: 'Agent',
        status: 'Active',
      });
      if (!res.ok) {
        showError(res.error);
        return;
      }
      setNewUserName('');
      setNewUserUsername('');
      setNewUserPin('');
      showOk(`Created agent "${res.user.name}" (${res.user.username}) with 0 carryover.`);
    } finally {
      setIsCreatingUser(false);
    }
  }

  async function handleSaveNewPin(user: AppUser) {
    setBanner(null);
    if (editPinValue.trim().length < 4) {
      showError('PIN must be at least 4 characters.');
      return;
    }
    setUserBusyId(user.id);
    try {
      const res = await onResetAppUserPin(user.id, editPinValue.trim());
      if (!res.ok) {
        showError(res.error);
        return;
      }
      setEditingPinUserId(null);
      setEditPinValue('');
      showOk(`PIN updated for ${user.name}.`);
    } finally {
      setUserBusyId(null);
    }
  }

  async function handleToggleUserStatus(user: AppUser) {
    setBanner(null);
    const nextStatus: AppUserStatus = user.status === 'Blocked' ? 'Active' : 'Blocked';
    setUserBusyId(user.id);
    try {
      const res = await onSetAppUserStatus(user.id, nextStatus);
      if (!res.ok) {
        showError(res.error);
        return;
      }
      showOk(`${user.name} is now ${nextStatus}.`);
    } finally {
      setUserBusyId(null);
    }
  }

  function handleAddAmountSubmit(e: FormEvent, comp: PerUserDailyComputation) {
    e.preventDefault();
    setBanner(null);
    const amt = Number(addedAmountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      showError('Enter a valid amount greater than 0.');
      return;
    }
    const res = onRecordAdminAddedAmount({
      userKey: comp.userKey,
      username: comp.username,
      displayName: comp.displayName,
      date: selectedDate,
      drawTime: addedDrawTime,
      amount: amt,
      note: addedNote.trim() || undefined,
    });
    if (!res.ok) {
      showError(res.error);
      return;
    }
    setAddedAmountInput('');
    setAddedNote('');
    showOk(
      `Added ${formatMoney(res.record.amount)} for ${comp.displayName} (${selectedDate} ${addedDrawTime}).`,
    );
  }

  function handleConfirmCloseDayAction() {
    setBanner(null);
    const rec = onCloseDate(selectedDate);
    setConfirmCloseDay(false);
    showOk(
      `Closed ${rec.date}. Sales locked and each user's carryover saved for the next day.`,
    );
  }

  // Firebase Auth loading
  if (authChecking) {
    return (
      <div className="mx-auto max-w-md py-12 text-center">
        <p className="text-sm font-medium text-slate-600">Checking admin session…</p>
      </div>
    );
  }

  // Only show Firebase login screen if not signed into Firebase Admin (NO second Admin PIN!)
  if (!unlocked) {
    const displayedError = loginError || authError;
    return (
      <div className="mx-auto max-w-md py-8">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Admin Sign In
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Sign in once with your authorized Admin account.
          </p>

          {displayedError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{displayedError}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="adm-email" className="block text-sm font-semibold text-slate-800">
                Email
              </label>
              <input
                id="adm-email"
                type="email"
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
            <div>
              <label htmlFor="adm-pass" className="block text-sm font-semibold text-slate-800">
                Password
              </label>
              <input
                id="adm-pass"
                type="password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
            <button
              type="submit"
              disabled={isLoggingIn}
              className="min-h-[46px] w-full rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400"
            >
              {isLoggingIn ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Admin
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
            <span>{adminEmail || currentUsername}</span>
            <span aria-hidden="true">·</span>
            <span>
              {selectedDate} ({getDayName(selectedDate)})
            </span>
            <span aria-hidden="true">·</span>
            <span className={isSelectedDateClosed ? 'font-semibold text-red-700' : 'font-semibold text-emerald-700'}>
              {isSelectedDateClosed ? 'Day Closed' : 'Day Open'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5">
            <Calendar className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <input
              type="date"
              aria-label="Select date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
                setSelectedUserKey(null);
              }}
              className="min-h-[40px] bg-transparent text-sm font-medium text-slate-900 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void onAdminSignOut()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm font-medium ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss message"
            className="rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Clean Single-Row Navigation Tabs */}
      <nav
        aria-label="Admin sections"
        className="flex gap-1 overflow-x-auto border-b border-slate-200 pb-px"
      >
        {ADMIN_TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setBanner(null);
              }}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[44px] shrink-0 whitespace-nowrap border-b-2 px-4 text-sm font-semibold transition-colors ${
                active
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* ==================== 1. PER USER COMPUTATION ==================== */}
      {activeTab === 'computation' && (
        <div className="space-y-5">
          {userComputations.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              No users or tickets for {selectedDate} yet. Add an agent in the Users tab.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {userComputations.map((u) => {
                const isSelected = selectedUserKey === u.userKey;
                return (
                  <button
                    key={u.userKey}
                    type="button"
                    onClick={() => {
                      setSelectedUserKey(isSelected ? null : u.userKey);
                      setAddedAmountInput(u.shortfall > 0 ? String(u.shortfall) : '');
                      setAddedNote('');
                    }}
                    className={`w-full rounded-xl border bg-white p-5 text-left transition-colors ${
                      isSelected
                        ? 'border-blue-700 ring-1 ring-blue-700'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          {u.displayName}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {u.ticketCount} {u.ticketCount === 1 ? 'ticket' : 'tickets'}
                          {u.status === 'Blocked' ? ' · Blocked' : ''}
                          {u.shortfall > 0 ? ' · Shortfall' : ''}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-700">
                        Details
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>

                    <dl className="mt-3 space-y-1.5 text-sm font-mono tabular-nums">
                      <div className="flex justify-between">
                        <dt className="font-sans text-slate-600">Previous Carryover</dt>
                        <dd className="text-slate-900">{formatMoney(u.previousCarryover)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="font-sans text-slate-600">+ Today Gross</dt>
                        <dd className="text-slate-900">{formatMoney(u.grossSales)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="font-sans text-slate-600">− 10% Commission</dt>
                        <dd className="text-slate-600">−{formatMoney(u.commission)}</dd>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 pt-1.5 font-semibold">
                        <dt className="font-sans text-slate-800">= Today Net</dt>
                        <dd className="text-slate-900">{formatMoney(u.netSales)}</dd>
                      </div>
                      <div className="flex justify-between font-semibold">
                        <dt className="font-sans text-slate-800">= Total Pool</dt>
                        <dd className="text-slate-900">{formatMoney(u.totalPool)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="font-sans text-slate-600">
                          − Total Payout ({u.winningTicketCount} win)
                        </dt>
                        <dd className={u.totalPayout > 0 ? 'text-red-700 font-semibold' : 'text-slate-900'}>
                          {u.totalPayout > 0 ? `−${formatMoney(u.totalPayout)}` : formatMoney(0)}
                        </dd>
                      </div>
                      {u.adminAddedAmount > 0 && (
                        <div className="flex justify-between">
                          <dt className="font-sans text-blue-700">+ Admin Added</dt>
                          <dd className="text-blue-700 font-semibold">
                            +{formatMoney(u.adminAddedAmount)}
                          </dd>
                        </div>
                      )}
                      {u.shortfall > 0 && (
                        <div className="flex justify-between pt-1 font-bold text-red-700">
                          <dt className="font-sans">Shortfall (Need to Add)</dt>
                          <dd>{formatMoney(u.shortfall)}</dd>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold">
                        <dt className="font-sans text-slate-900">Carryover to Next Day</dt>
                        <dd className={u.shortfall > 0 ? 'text-slate-500' : 'text-emerald-700'}>
                          {formatMoney(u.carryoverToNextDay)}
                        </dd>
                      </div>
                    </dl>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected User Detail Drawer (Tickets, Admin Added Amount, Carryover History) */}
          {selectedUserComp && (
            <section className="rounded-xl border border-slate-300 bg-white p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {selectedUserComp.displayName} — {selectedDate}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Separate computation, tickets, and carryover history for this user only.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUserKey(null)}
                  aria-label="Close user details"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Admin Added Amount (Shortfall / Pundo) */}
              <div className="mt-5">
                <h3 className="text-sm font-bold text-slate-900">
                  Admin Added Amount ({selectedUserComp.displayName})
                </h3>
                {selectedUserComp.shortfall > 0 && (
                  <p className="mt-1 text-xs font-semibold text-red-700">
                    Pool is short by {formatMoney(selectedUserComp.shortfall)}. Record the money added to pay this user&apos;s winner. After paying, carryover becomes 0.
                  </p>
                )}
                <form
                  onSubmit={(e) => handleAddAmountSubmit(e, selectedUserComp)}
                  className="mt-2.5 grid gap-2 sm:grid-cols-4"
                >
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="Amount added"
                    value={addedAmountInput}
                    onChange={(e) => setAddedAmountInput(e.target.value)}
                    className="min-h-[42px] rounded-lg border border-slate-300 px-3 font-mono text-sm tabular-nums focus:border-blue-700 focus:outline-none"
                  />
                  <select
                    value={addedDrawTime}
                    onChange={(e) => setAddedDrawTime(e.target.value as DrawTime)}
                    aria-label="Draw time for added amount"
                    className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
                  >
                    {DRAW_TIMES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Note (optional)"
                    value={addedNote}
                    onChange={(e) => setAddedNote(e.target.value)}
                    className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
                  >
                    Save Added Amount
                  </button>
                </form>

                {selectedUserComp.addedRecords.length > 0 && (
                  <div className="mt-3 space-y-1 text-xs text-slate-700">
                    {selectedUserComp.addedRecords.map((tr) => (
                      <div key={tr.id} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-1.5">
                        <span>
                          {tr.date} · {tr.note || 'Admin added'}
                        </span>
                        <span className="font-mono font-semibold text-blue-700 tabular-nums">
                          +{formatMoney(tr.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* This User's Tickets for Selected Date */}
              <div className="mt-6 border-t border-slate-200 pt-5">
                <h3 className="text-sm font-bold text-slate-900">
                  Tickets ({selectedUserComp.tickets.length})
                </h3>
                {selectedUserComp.tickets.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No tickets submitted by {selectedUserComp.displayName} on {selectedDate}.
                  </p>
                ) : (
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-semibold">Ticket</th>
                          <th className="py-2 pr-3 font-semibold">Numbers</th>
                          <th className="py-2 pr-3 font-semibold">Draw</th>
                          <th className="py-2 pr-3 text-right font-semibold">Amount</th>
                          <th className="py-2 pr-3 text-right font-semibold">Payout</th>
                          <th className="py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedUserComp.tickets.map((t) => {
                          const st = formatSimpleStatus(t.status);
                          const bets = getTicketBets(t);
                          return (
                            <tr key={getTicketKey(t)}>
                              <td className="py-2 pr-3 font-mono font-medium text-slate-900">{t.id}</td>
                              <td className="py-2 pr-3 font-mono text-slate-800">
                                {bets.map((b) => `${b.chosenNumber} (${getBetGameLabel(b.chosenNumber, b.betType)})`).join(', ')}
                              </td>
                              <td className="py-2 pr-3 text-slate-600">{t.drawTime ?? t.draw ?? '—'}</td>
                              <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatMoney(t.amount)}</td>
                              <td className="py-2 pr-3 text-right font-mono tabular-nums">
                                {t.prizeWon > 0 ? formatMoney(t.prizeWon) : '—'}
                              </td>
                              <td className={`py-2 ${st.className}`}>{st.label}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* This User's Carryover History */}
              <div className="mt-6 border-t border-slate-200 pt-5">
                <h3 className="text-sm font-bold text-slate-900">
                  Carryover History ({selectedUserComp.displayName})
                </h3>
                {selectedUserComp.history.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No closed days recorded yet for {selectedUserComp.displayName}.
                  </p>
                ) : (
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-semibold">Date</th>
                          <th className="py-2 pr-3 text-right font-semibold">Prev</th>
                          <th className="py-2 pr-3 text-right font-semibold">Gross</th>
                          <th className="py-2 pr-3 text-right font-semibold">Net</th>
                          <th className="py-2 pr-3 text-right font-semibold">Payout</th>
                          <th className="py-2 pr-3 text-right font-semibold">Added</th>
                          <th className="py-2 text-right font-semibold">Carryover</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {selectedUserComp.history.map((h) => (
                          <tr key={h.id}>
                            <td className="py-2 pr-3 font-sans text-slate-900">{h.date}</td>
                            <td className="py-2 pr-3 text-right">{formatMoney(h.previousCarryover ?? h.previousBalance)}</td>
                            <td className="py-2 pr-3 text-right">{formatMoney(h.grossSales)}</td>
                            <td className="py-2 pr-3 text-right">{formatMoney(h.netRemit)}</td>
                            <td className="py-2 pr-3 text-right">{formatMoney(h.totalPayout ?? h.payoutsPaid)}</td>
                            <td className="py-2 pr-3 text-right">{formatMoney(h.adminAddedAmount ?? h.adminTransferred ?? 0)}</td>
                            <td className="py-2 text-right font-bold text-emerald-700">
                              {formatMoney(Math.max(0, h.carryoverToNextDay ?? h.remainingBalance))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Grand Total Footer Strip (separate from per-user cards) */}
          {userComputations.length > 0 && (
            <section className="rounded-xl border border-slate-300 bg-slate-900 p-5 text-white">
              <h2 className="text-xs font-semibold tracking-wide text-slate-300">
                Grand Total — {selectedDate} (All Users Summary)
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-4 font-mono text-sm tabular-nums sm:grid-cols-4">
                <div>
                  <p className="font-sans text-xs text-slate-400">Prev Carryover</p>
                  <p className="mt-0.5 text-base font-bold">{formatMoney(grandTotal.previousCarryover)}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-slate-400">Total Gross</p>
                  <p className="mt-0.5 text-base font-bold">{formatMoney(grandTotal.grossSales)}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-slate-400">10% Commission</p>
                  <p className="mt-0.5 text-base font-bold">{formatMoney(grandTotal.commission)}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-slate-400">Total Net</p>
                  <p className="mt-0.5 text-base font-bold">{formatMoney(grandTotal.netSales)}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-slate-400">Total Pool</p>
                  <p className="mt-0.5 text-base font-bold">{formatMoney(grandTotal.totalPool)}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-slate-400">Total Payout</p>
                  <p className="mt-0.5 text-base font-bold text-red-300">{formatMoney(grandTotal.totalPayout)}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-slate-400">Admin Added</p>
                  <p className="mt-0.5 text-base font-bold text-blue-300">{formatMoney(grandTotal.adminAddedAmount)}</p>
                </div>
                <div>
                  <p className="font-sans text-xs text-slate-400">Next Carryover</p>
                  <p className="mt-0.5 text-base font-bold text-emerald-300">{formatMoney(grandTotal.carryoverToNextDay)}</p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==================== 2. SUBMITTED TICKETS + 30-MIN VOID ==================== */}
      {activeTab === 'tickets' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                placeholder="Search ticket or number"
                value={ticketSearch}
                onChange={(e) => setTicketSearch(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by user"
              value={ticketUserFilter}
              onChange={(e) => setTicketUserFilter(e.target.value)}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="ALL">All Users</option>
              {userComputations.map((u) => (
                <option key={u.userKey} value={u.userKey}>
                  {u.displayName}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by draw"
              value={ticketDrawFilter}
              onChange={(e) => setTicketDrawFilter(e.target.value as 'ALL' | DrawTime)}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="ALL">All Draws</option>
              {DRAW_TIMES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={ticketStatusFilter}
              onChange={(e) =>
                setTicketStatusFilter(
                  e.target.value as 'ALL' | 'Pending' | 'WINNING' | 'Losing' | 'Voided',
                )
              }
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="WINNING">Winning</option>
              <option value="Losing">Lost</option>
              <option value="Voided">Void</option>
            </select>
          </div>

          <p className="text-xs text-slate-500">
            Showing {filteredTickets.length} {filteredTickets.length === 1 ? 'ticket' : 'tickets'} on {selectedDate}. Void is allowed only within 30 minutes of submission while the day is open.
          </p>

          {filteredTickets.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No matching tickets.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Ticket #</th>
                    <th className="py-2.5 pr-3 font-semibold">Agent</th>
                    <th className="py-2.5 pr-3 font-semibold">Game / Number</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">Amount</th>
                    <th className="py-2.5 pr-3 font-semibold">Date / Time</th>
                    <th className="py-2.5 pr-3 font-semibold">Draw</th>
                    <th className="py-2.5 pr-3 font-semibold">Status</th>
                    <th className="py-2.5 text-right font-semibold">Void</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTickets.map(({ ticket, ownerName }) => {
                    const tKey = getTicketKey(ticket);
                    const st = formatSimpleStatus(ticket.status);
                    const bets = getTicketBets(ticket);
                    const voidCheck = isTicketAdminVoidAllowed(ticket, closedDates, nowMs);
                    const isConfirming = confirmVoidKey === tKey;
                    return (
                      <tr key={tKey} className="align-top">
                        <td className="py-3 pr-3 font-mono text-xs font-semibold text-slate-900">
                          {ticket.id}
                        </td>
                        <td className="py-3 pr-3 text-xs font-medium text-slate-800">
                          {ownerName}
                        </td>
                        <td className="py-3 pr-3 font-mono text-xs text-slate-900">
                          {bets.map((b) => (
                            <div key={b.id}>
                              {getBetGameLabel(b.chosenNumber, b.betType)} {b.chosenNumber}
                            </div>
                          ))}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono text-xs tabular-nums text-slate-900">
                          {formatMoney(ticket.amount)}
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-600 tabular-nums">
                          {ticket.date} {formatTimeShort(ticket.createdAtIso ?? ticket.createdAt)}
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-700">
                          {ticket.drawTime ?? ticket.draw ?? '—'}
                        </td>
                        <td className={`py-3 pr-3 text-xs ${st.className}`}>
                          {st.label}
                          {ticket.status === 'WINNING' && ticket.prizeWon > 0 && (
                            <span className="block font-mono font-normal text-emerald-800 tabular-nums">
                              {formatMoney(ticket.prizeWon)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={voidBusyKey === tKey}
                                onClick={() => void handleConfirmVoid(ticket)}
                                className="min-h-[32px] rounded-md bg-red-700 px-2.5 text-xs font-semibold text-white hover:bg-red-800 disabled:bg-slate-400"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmVoidKey(null)}
                                className="min-h-[32px] rounded-md border border-slate-300 px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!voidCheck.allowed}
                              onClick={() => setConfirmVoidKey(tKey)}
                              title={voidCheck.allowed ? `Void within ${formatDurationShort(voidCheck.remainingMs)}` : voidCheck.reason}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-transparent"
                            >
                              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                              {voidCheck.allowed
                                ? `Void (${formatDurationShort(voidCheck.remainingMs)})`
                                : voidCheck.reason}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ==================== 3. ENTER RESULT + WINNING PRICE ==================== */}
      {activeTab === 'results' && (
        <div className="space-y-5">
          {/* Enter Result */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">Enter Result</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Saving a result automatically checks all tickets for {selectedDate} {resultDrawTime}. Void tickets stay Void.
            </p>

            <div className="mt-4 flex gap-1.5 rounded-lg bg-slate-100 p-1 sm:max-w-xs">
              {DRAW_TIMES.map((dt) => (
                <button
                  key={dt}
                  type="button"
                  onClick={() => {
                    setResultDrawTime(dt);
                    setWinningInputs({});
                  }}
                  className={`min-h-[38px] flex-1 rounded-md text-sm font-semibold transition-colors ${
                    resultDrawTime === dt
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {dt}
                </button>
              ))}
            </div>

            <form onSubmit={handleSaveResultSubmit} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {scheduledGames.map((g) => {
                  const req = getRequiredDigitsForGame(g);
                  const existing = savedDrawsForDate.find(
                    (d) => normalizeDrawTime(d.drawTime) === resultDrawTime && d.drawGame === g,
                  );
                  return (
                    <div key={g}>
                      <label htmlFor={`res-${g}`} className="block text-sm font-semibold text-slate-800">
                        {g} Winning Number ({req} digits)
                        {g === last2Game ? ' · sets Last 2' : ''}
                      </label>
                      <input
                        id={`res-${g}`}
                        type="text"
                        inputMode="numeric"
                        maxLength={req}
                        placeholder={existing ? `Saved: ${existing.winningNumber}` : `${req} digits`}
                        value={winningInputs[g] ?? ''}
                        onChange={(e) =>
                          setWinningInputs((prev) => ({
                            ...prev,
                            [g]: sanitizeLotteryNumberInput(e.target.value).slice(0, req),
                          }))
                        }
                        className="mt-1 block min-h-[46px] w-full rounded-lg border border-slate-300 px-3 font-mono text-lg font-bold tracking-widest text-slate-900 focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={isSavingResult || isSelectedDateClosed}
                className="min-h-[46px] rounded-lg bg-blue-700 px-6 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400"
              >
                {isSavingResult
                  ? 'Saving & Checking…'
                  : isSelectedDateClosed
                    ? 'Day Closed — Reopen to Edit'
                    : `Save Result & Check Tickets (${resultDrawTime})`}
              </button>
            </form>

            {/* Saved Results for Selected Date */}
            {savedDrawsForDate.length > 0 && (
              <div className="mt-6 border-t border-slate-200 pt-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Saved Results — {selectedDate}
                </h3>
                <div className="mt-2 divide-y divide-slate-100">
                  {savedDrawsForDate.map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700">{d.drawTime}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">{d.drawGame}</span>
                        <span className="font-mono text-base font-bold tracking-wider text-blue-700">
                          {d.winningNumber}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-xs text-slate-500">
                          {d.winnersCount} win
                        </span>
                      </div>
                      {!isSelectedDateClosed && (
                        confirmDeleteDrawId === d.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const res = onDeleteDrawResult(d.id);
                                setConfirmDeleteDrawId(null);
                                if (!res.ok) showError(res.error);
                                else showOk(`Deleted ${d.drawGame} result (${res.resetBetCount} bets reset to Pending).`);
                              }}
                              className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDrawId(null)}
                              className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDrawId(d.id)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remove
                          </button>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Winning Tickets & Payout per User */}
            <div className="mt-6 border-t border-slate-200 pt-4">
              <h3 className="text-sm font-bold text-slate-900">
                Winning Tickets per User ({selectedDate} {resultDrawTime})
              </h3>
              {winnersByUserForSlot.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No winning tickets for this draw.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {winnersByUserForSlot.map((g) => (
                    <div key={g.userKey} className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
                      <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                        <span>{g.displayName}</span>
                        <span className="font-mono text-emerald-800 tabular-nums">
                          Total Payout: {formatMoney(g.totalPayout)}
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700">
                        {g.tickets.map((t) => (
                          <li key={getTicketKey(t)} className="flex justify-between font-mono tabular-nums">
                            <span>
                              {t.id} · {t.chosenNumber}
                            </span>
                            <span className="font-semibold text-emerald-800">
                              {formatMoney(t.prizeWon)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Winning Price per Game */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">Winning Price (per ₱1 Bet)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Used automatically to calculate payouts when checking winning results.
            </p>
            <form onSubmit={handleSavePricesSubmit} className="mt-4 grid gap-3 sm:grid-cols-5">
              {(['3D', '4D', '6D', 'last2'] as const).map((k) => (
                <div key={k}>
                  <label htmlFor={`price-${k}`} className="block text-xs font-semibold text-slate-700">
                    {k === 'last2' ? 'Last 2' : k}
                  </label>
                  <input
                    id={`price-${k}`}
                    type="number"
                    min="1"
                    step="1"
                    value={priceDraft[k]}
                    onChange={(e) => setPriceDraft((prev) => ({ ...prev, [k]: e.target.value }))}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm font-semibold tabular-nums focus:border-blue-700 focus:outline-none"
                  />
                </div>
              ))}
              <div className="flex items-end">
                <button
                  type="submit"
                  className="min-h-[42px] w-full rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Save Prices
                </button>
              </div>
            </form>
          </section>

          {/* Admin Bet Limit (Max Bet Per Number) — Admin Only */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">
              Admin Bet Limit (Max Bet Per Number)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Maximum total bet per number, per game, per draw across all users combined.
              Changes apply to new tickets only. Admin only — agents never see total limits or maximum payout.
            </p>
            <form onSubmit={handleSaveBetLimitsSubmit} className="mt-4 space-y-3">
              {(['3D', '4D', '6D', 'last2'] as BetLimitGameKey[]).map((k) => {
                const label = k === 'last2' ? 'Last 2' : k;
                const maxBetVal = Number(limitDraft[k]);
                const validMaxBet = Number.isFinite(maxBetVal) && maxBetVal > 0 ? maxBetVal : 0;
                const winPriceVal = Number(priceDraft[k]);
                const validWinPrice =
                  Number.isFinite(winPriceVal) && winPriceVal > 0 ? winPriceVal : prizeRates[k];
                const maxExposure = roundMoney(validMaxBet * validWinPrice);

                return (
                  <div
                    key={k}
                    className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="sm:col-span-4">
                      <label
                        htmlFor={`bet-limit-${k}`}
                        className="block text-xs font-semibold text-slate-800"
                      >
                        {label} Max Bet Per Number (₱)
                      </label>
                      <input
                        id={`bet-limit-${k}`}
                        type="number"
                        min="1"
                        step="1"
                        value={limitDraft[k]}
                        onChange={(e) =>
                          setLimitDraft((prev) => ({ ...prev, [k]: e.target.value }))
                        }
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-semibold tabular-nums focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-8">
                      <p className="text-[11px] font-medium text-slate-500">
                        Max Bet × Winning Price = Maximum Payout Admin Will Pay
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                        ₱{formatMoney(validMaxBet)} × ₱{formatMoney(validWinPrice)} ={' '}
                        <span className="text-red-700">₱{formatMoney(maxExposure)}</span>
                      </p>
                    </div>
                  </div>
                );
              })}
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Save Bet Limits
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ==================== 4. CLOSED HOT NUMBERS + HOT NUMBERS TRACKER ==================== */}
      {activeTab === 'numbers' && (
        <div className="space-y-5">
          {/* Close Hot Number */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">Close Hot Number</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Closed numbers are blocked from selling with message: &ldquo;Number closed by Admin.&rdquo;
            </p>

            <form onSubmit={handleCloseNumberSubmit} className="mt-4 grid gap-3 sm:grid-cols-4">
              <select
                aria-label="Game to close number"
                value={closeGame}
                onChange={(e) => {
                  setCloseGame(e.target.value as ClosedNumberGame);
                  setCloseNumInput('');
                }}
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
              >
                {CLOSED_GAMES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <select
                aria-label="Draw time to close number"
                value={closeDrawTime}
                onChange={(e) => setCloseDrawTime(e.target.value as 'ALL' | DrawTime)}
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="ALL">All Draws</option>
                {DRAW_TIMES.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
              <input
                type="text"
                inputMode="numeric"
                placeholder={
                  closeGame === 'Last 2'
                    ? '2 digits (e.g. 04)'
                    : `${getRequiredDigitsForGame(closeGame as DrawGame)} digits (e.g. ${closeGame === '3D' ? '604' : closeGame === '4D' ? '1234' : '123456'})`
                }
                value={closeNumInput}
                onChange={(e) => setCloseNumInput(sanitizeLotteryNumberInput(e.target.value))}
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 font-mono text-sm font-bold tracking-wider focus:border-blue-700 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Close Number
              </button>
            </form>

            <div className="mt-4">
              {closedNumbers.length === 0 ? (
                <p className="text-xs text-slate-500">No closed numbers right now.</p>
              ) : (
                <div className="divide-y divide-slate-100 border-t border-slate-200">
                  {closedNumbers.map((rec) => (
                    <div key={rec.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700">{rec.game}</span>
                        <span className="font-mono text-base font-bold text-red-700 tracking-wider">
                          {rec.number}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-xs text-slate-600">
                          {rec.drawTime === 'ALL' ? 'All Draws' : rec.drawTime}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onReopenNumber(rec.id);
                          showOk(`Reopened ${rec.game} ${rec.number}.`);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        Reopen
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Winning Tracker / Hot Numbers (Admin Only) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Flame className="h-5 w-5 text-amber-600" aria-hidden="true" />
                <h2 className="text-lg font-bold text-slate-900">Hot Numbers Tracker</h2>
              </div>
              <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
                {CLOSED_GAMES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setHotGameTab(g)}
                    className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors ${
                      hotGameTab === g
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Admin only · Based on {hotStats.totalResults} saved {hotGameTab} results.
            </p>

            <div className="mt-4 grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-600">Top 5 Hot Numbers</h3>
                {hotStats.topNumbers.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No results recorded yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 text-sm font-mono tabular-nums">
                    {hotStats.topNumbers.map((item) => (
                      <li key={item.number} className="flex items-center justify-between py-2">
                        <span className="font-bold text-slate-900 tracking-wider">{item.number}</span>
                        <span className="font-sans text-xs text-slate-600">
                          {item.count} {item.count === 1 ? 'draw' : 'draws'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <h3 className="mt-5 text-xs font-semibold text-slate-600">Top 5 Hot Digits</h3>
                {hotStats.topDigits.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No digits recorded yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 text-sm font-mono tabular-nums">
                    {hotStats.topDigits.map((item) => (
                      <li key={item.digit} className="flex items-center justify-between py-2">
                        <span className="font-bold text-slate-900">Digit {item.digit}</span>
                        <span className="font-sans text-xs text-slate-600">{item.count} hits</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-600">Last 10 Results History</h3>
                {hotStats.last10Results.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No results recorded yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 text-sm">
                    {hotStats.last10Results.map((r) => (
                      <li key={r.id} className="flex items-center justify-between py-2">
                        <span className="text-xs text-slate-600">
                          {r.drawDate} {r.drawTime ? `· ${r.drawTime}` : ''}
                        </span>
                        <span className="font-mono font-bold text-slate-900 tracking-wider">
                          {r.winningNumber}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== 5. SINGLE UNIFIED USERS LIST + CREATE USER ==================== */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          {/* Create User */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">Create User</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              New agents start with 0 carryover. Existing users (including Lea) are never overwritten.
            </p>
            <form onSubmit={handleCreateUserSubmit} className="mt-4 grid gap-3 sm:grid-cols-4">
              <input
                type="text"
                placeholder="Full Name"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Username"
                autoCapitalize="none"
                value={newUserUsername}
                onChange={(e) => setNewUserUsername(e.target.value)}
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
              />
              <input
                type="password"
                placeholder="PIN (4+ characters)"
                value={newUserPin}
                onChange={(e) => setNewUserPin(e.target.value)}
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isCreatingUser}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                {isCreatingUser ? 'Adding…' : 'Create User'}
              </button>
            </form>
          </section>

          {/* ONE Clean Users List (NO PINs, NO phone numbers) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">
              Users ({unifiedUsersList.length})
            </h2>
            <div className="mt-3 divide-y divide-slate-100">
              {unifiedUsersList.map(({ user, carryover }) => {
                const isEditing = editingPinUserId === user.id;
                const isSelf = user.username === currentUsername;
                return (
                  <div
                    key={user.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {user.name}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">
                          @{user.username}
                        </span>
                      </p>
                      <p className="text-xs text-slate-600">
                        {user.role}
                        <span aria-hidden="true"> · </span>
                        <span className={user.status === 'Blocked' ? 'font-semibold text-red-700' : 'text-emerald-700'}>
                          {user.status}
                        </span>
                        {user.role === 'Agent' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">
                              Carryover {formatMoney(carryover)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isEditing ? (
                        <>
                          <input
                            type="password"
                            placeholder="New PIN"
                            value={editPinValue}
                            onChange={(e) => setEditPinValue(e.target.value)}
                            className="min-h-[36px] w-32 rounded-lg border border-slate-300 px-2.5 text-xs focus:border-blue-700 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={userBusyId === user.id}
                            onClick={() => void handleSaveNewPin(user)}
                            className="min-h-[36px] rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPinUserId(null);
                              setEditPinValue('');
                            }}
                            className="min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-700"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPinUserId(user.id);
                              setEditPinValue('');
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                          >
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                            Change PIN
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={userBusyId === user.id}
                              onClick={() => void handleToggleUserStatus(user)}
                              className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold ${
                                user.status === 'Blocked'
                                  ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                                  : 'border-red-200 text-red-700 hover:bg-red-50'
                              }`}
                            >
                              {user.status === 'Blocked' ? 'Unblock' : 'Block'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ==================== 6. CLOSE DAY + FINAL SUMMARY + HISTORY ==================== */}
      {activeTab === 'close-day' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Close Day — {selectedDate}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isSelectedDateClosed
                    ? 'This date is closed and locked. Agents cannot sell, and tickets cannot be voided or edited.'
                    : 'Closing locks ticket sales and voids for this date, and saves each user’s carryover to the next day.'}
                </p>
              </div>

              {isSelectedDateClosed ? (
                <button
                  type="button"
                  onClick={() => {
                    onReopenDate(selectedDate);
                    showOk(`Reopened ${selectedDate}.`);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Reopen Day
                </button>
              ) : confirmCloseDay ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmCloseDayAction}
                    className="min-h-[44px] rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800"
                  >
                    Confirm Close Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCloseDay(false)}
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCloseDay(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="hidden" aria-hidden="true" />
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Close Day
                </button>
              )}
            </div>

            {/* Final Summary per User */}
            <h3 className="mt-5 border-t border-slate-200 pt-4 text-sm font-bold text-slate-900">
              Final Summary per User ({selectedDate})
            </h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">User</th>
                    <th className="py-2 pr-3 text-right font-semibold">Prev</th>
                    <th className="py-2 pr-3 text-right font-semibold">Gross</th>
                    <th className="py-2 pr-3 text-right font-semibold">Comm (10%)</th>
                    <th className="py-2 pr-3 text-right font-semibold">Net</th>
                    <th className="py-2 pr-3 text-right font-semibold">Pool</th>
                    <th className="py-2 pr-3 text-right font-semibold">Payout</th>
                    <th className="py-2 pr-3 text-right font-semibold">Added</th>
                    <th className="py-2 text-right font-semibold">Carryover</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {userComputations.map((u) => (
                    <tr key={u.userKey}>
                      <td className="py-2.5 pr-3 font-sans font-semibold text-slate-900">{u.displayName}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(u.previousCarryover)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(u.grossSales)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(u.commission)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(u.netSales)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(u.totalPool)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(u.totalPayout)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatMoney(u.adminAddedAmount)}</td>
                      <td className="py-2.5 text-right font-bold text-emerald-700">
                        {formatMoney(u.carryoverToNextDay)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Saved Daily Computation History per User */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">
                Daily Carryover History
              </h2>
              <select
                aria-label="Filter history by user"
                value={historyUserFilter}
                onChange={(e) => setHistoryUserFilter(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs focus:border-blue-700 focus:outline-none"
              >
                <option value="ALL">All Users</option>
                {userComputations.map((u) => (
                  <option key={u.userKey} value={u.userKey}>
                    {u.displayName}
                  </option>
                ))}
              </select>
            </div>
            {filteredHistoryRows.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No closed day records saved yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[660px] text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Date</th>
                      <th className="py-2 pr-3 font-semibold">User</th>
                      <th className="py-2 pr-3 text-right font-semibold">Prev</th>
                      <th className="py-2 pr-3 text-right font-semibold">Gross</th>
                      <th className="py-2 pr-3 text-right font-semibold">Net</th>
                      <th className="py-2 pr-3 text-right font-semibold">Payout</th>
                      <th className="py-2 pr-3 text-right font-semibold">Added</th>
                      <th className="py-2 text-right font-semibold">Carryover</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {filteredHistoryRows.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 pr-3 font-sans text-slate-900">{h.date}</td>
                        <td className="py-2 pr-3 font-sans font-semibold text-slate-800">{h.agentName}</td>
                        <td className="py-2 pr-3 text-right">{formatMoney(h.previousCarryover ?? h.previousBalance)}</td>
                        <td className="py-2 pr-3 text-right">{formatMoney(h.grossSales)}</td>
                        <td className="py-2 pr-3 text-right">{formatMoney(h.netRemit)}</td>
                        <td className="py-2 pr-3 text-right">{formatMoney(h.totalPayout ?? h.payoutsPaid)}</td>
                        <td className="py-2 pr-3 text-right">{formatMoney(h.adminAddedAmount ?? h.adminTransferred ?? 0)}</td>
                        <td className="py-2 text-right font-bold text-emerald-700">
                          {formatMoney(Math.max(0, h.carryoverToNextDay ?? h.remainingBalance))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
