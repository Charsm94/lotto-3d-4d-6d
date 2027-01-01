import { useEffect, useState } from 'react';
import {
  Calculator,
  FileSpreadsheet,
  Home,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { ADMIN_UID, auth, db } from './firebase';
import type {
  ActiveUserSession,
  AdminDeductionRecord,
  AdminTransferMethod,
  AdminTransferRecord,
  AgentAccount,
  AgentDailyHistoryRecord,
  AgentLoginRecord,
  AgentOpeningVerification,
  AgentRemittanceRecord,
  AgentStatus,
  AppUser,
  AppUserStatus,
  AuditAction,
  AuditLogEntry,
  BetLimitGameKey,
  ClosedNumberGame,
  ClosedNumberRecord,
  DailySalesRecord,
  DayCloseRecord,
  DrawGame,
  DrawResult,
  DrawTime,
  LimitSettings,
  MatchTier,
  PayoutRecord,
  PrizeRates,
  TabId,
  Ticket,
  BetType,
  TicketBet,
  UserRole,
  VoidActor,
} from './types';
import {
  ADMIN_AUTO_LOCK_MS,
  COMMISSION_RATE,
  INACTIVITY_LOGOUT_MS,
  LOCKOUT_DURATION_MS,
  MAX_WRONG_PIN_ATTEMPTS,
  buildBetTotalsBySlot,
  calculateRemainingAmount,
  clearActiveUserSession,
  clearAgentProfile,
  clearAllAdminSessions,
  computeAgentTrackerRows,
  computePerUserDailyList,
  createAuditEntry,
  createSeedAdminUser,
  deriveTicketStatus,
  diagnoseSlotNoMatch,
  evaluateTicketsForDrawResult,
  findClosedNumberMatch,
  findTicketByKey,
  formatDurationShort,
  formatMoney,
  generateSaltHex,
  generateTicketId,
  generateUniqueId,
  getAgentKey,
  getAgentPreviousBalance,
  getBetType,
  getDrawCutoffInfo,
  getGameBetLimitKey,
  getMaxBetForGame,
  getNumberBetSlotKey,
  getNumberLimitStatus,
  getNumberScheduleError,
  getOrCreateDeviceId,
  getPhilippineParts,
  getRequiredDigitsForGame,
  getScheduledGames,
  getTicketAdminVoidRemainingMs,
  getTicketBets,
  getTicketKey,
  getTodayLocalDate,
  getVoidWindowInfo,
  hashUserPin,
  isAdminOnlyTab,
  isLast2GoverningDraw,
  isAgentOpeningVerified,
  isTicketAdminVoidAllowed,
  isUncheckedTicketStatus,
  normalizeChosenNumber,
  normalizeDrawDate,
  normalizeDrawTime,
  normalizeTicketStatusValue,
  resetTicketsForDeletedDraw,
  isValidSalesAdminUnlock,
  loadActiveUserSession,
  loadAdminDeductions,
  loadAdminTransfers,
  loadAgentDailyHistory,
  loadAgentLogins,
  loadAgentProfile,
  loadAgentRemittances,
  loadAgents,
  loadAppUsers,
  loadAuditLogs,
  loadClosedDates,
  loadClosedNumbers,
  loadDailySales,
  loadDayCloses,
  loadDraws,
  loadLastAutoCloseDate,
  loadLimits,
  loadOpeningVerifications,
  loadPayouts,
  loadPrizeRates,
  loadSavedTicketDocIds,
  normalizeAgentCode,
  normalizeAgentName,
  normalizeUsername,
  removeSavedTicketDocId,
  resolveAuthorizedTab,
  roundMoney,
  saveActiveUserSession,
  saveAdminDeductions,
  saveAdminTransfers,
  saveAgentDailyHistory,
  saveAgentLogins,
  saveAgentProfile,
  saveAgentRemittances,
  saveAgents,
  saveAppUsers,
  saveAuditLogs,
  saveClosedDates,
  saveClosedNumbers,
  saveDailySales,
  saveDayCloses,
  saveDraws,
  saveLastAutoCloseDate,
  saveLimits,
  saveOpeningVerifications,
  savePayouts,
  savePrizeRates,
  saveTicketDocId,
  verifyUserPin,
  type SalesAdminUnlockSession,
} from './storage';
import {
  SheetsAuthError,
  appendDailySalesToSheet,
  appendAgentLoginToSheet,
  createLotterySpreadsheet,
  ensureLotteryTabs,
  fetchAgentsFromSheet,
  initGoogleAuth,
  loadAutoSyncEnabled,
  loadSavedSpreadsheetId,
  saveAutoSyncEnabled,
  saveSpreadsheetId,
  signInWithGoogleForSheets,
  signOutGoogleSheets,
  syncAgentsToSheet,
  syncAllToSpreadsheet,
  syncNewDataToSpreadsheet,
} from './googleSheets';
import { BuyTicketScreen } from './components/BuyTicketScreen';
import { TicketsScreen } from './components/TicketsScreen';
import { AdminDashboard } from './components/AdminDashboard';
import { PayoutsScreen } from './components/PayoutsScreen';
import { TicketReceiptPrint } from './components/TicketReceiptPrint';
import { HistoryCheckerScreen } from './components/HistoryCheckerScreen';
import { HomeHubScreen } from './components/HomeHubScreen';
import { CheckQuickScreen } from './components/CheckQuickScreen';
import { CalculatorScreen } from './components/CalculatorScreen';
import { DailySalesScreen } from './components/DailySalesScreen';
import { AgentLoginModal } from './components/AgentLoginModal';
import {
  BLUETOOTH_FAIL_MSG,
  NOT_CONNECTED_SAVE_WARNING,
  USB_FAIL_MSG,
  buildTestPrintEscPos,
  buildTicketEscPos,
  connectBluetoothPrinter,
  connectUsbPrinter,
  disconnectThermalPrinter,
  sendEscPos,
  type ThermalPrinterConnection,
} from './thermalPrinter';

const NAV_ITEMS: {
  id: TabId;
  label: string;
  mobileLabel?: string;
  icon: typeof Home;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'check', label: 'Check', icon: SearchCheck },
  { id: 'calculator', label: 'Calculator', mobileLabel: 'Calc', icon: Calculator },
  { id: 'daily-sales', label: 'Daily Sales', mobileLabel: 'Sales', icon: FileSpreadsheet },
  { id: 'admin', label: 'Admin', icon: ShieldCheck },
];

function cleanBetForFirestore(bet: TicketBet): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {
    id: bet.id,
    chosenNumber: bet.chosenNumber,
    betType: getBetType(bet),
    amount: bet.amount,
    status: bet.status,
    prizeWon: bet.prizeWon,
  };
  if (bet.matchedTier !== undefined) cleaned.matchedTier = bet.matchedTier;
  if (bet.matchedGame !== undefined) cleaned.matchedGame = bet.matchedGame;
  if (bet.winType !== undefined) cleaned.winType = bet.winType;
  if (bet.voidedAt !== undefined) cleaned.voidedAt = bet.voidedAt;
  if (bet.voidedBy !== undefined) cleaned.voidedBy = bet.voidedBy;
  return cleaned;
}

function parseTimestampToIso(value: unknown): string | undefined {
  if (!value) return undefined;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      const d = (value as { toDate: () => Date }).toDate();
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    } catch {
      return undefined;
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    try {
      const d = new Date(value);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    } catch {
      return undefined;
    }
  }
  if (typeof value === 'string') {
    const parsed = new Date(value).getTime();
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return undefined;
}

function mapFirestoreTicket(
  docId: string,
  data: Record<string, unknown>,
): Ticket {
  const createdAt =
    parseTimestampToIso(data.createdAt) ??
    parseTimestampToIso(data.createdAtIso) ??
    parseTimestampToIso(data.created_at) ??
    parseTimestampToIso(data.timestamp) ??
    new Date().toISOString();
  const drawAt = parseTimestampToIso(data.drawAt);
  const cutoffAt = parseTimestampToIso(data.cutoffAt);

  const rawDate = data.date ?? data.drawDate ?? data.draw_date;
  const normalizedDate =
    normalizeDrawDate(rawDate, drawAt ?? createdAt) ||
    getTodayLocalDate();

  const rawDraw =
    data.drawTime ??
    data.draw ??
    data.drawSlot ??
    data.draw_time ??
    data.draw_slot;
  const normalizedDrawTime = normalizeDrawTime(
    rawDraw,
    drawAt,
  );
  const topChosen = normalizeChosenNumber(data.chosenNumber, data.betType);

  const rawAgentId =
    typeof data.agentId === 'string'
      ? data.agentId
      : typeof data.userId === 'string'
        ? data.userId
        : '';
  const rawUsername =
    typeof data.username === 'string'
      ? data.username
      : typeof data.agentUsername === 'string'
        ? data.agentUsername
        : '';
  const rawAgentCode =
    typeof data.agentCode === 'string' && data.agentCode
      ? data.agentCode
      : rawUsername
        ? rawUsername.toUpperCase()
        : rawAgentId
          ? rawAgentId.toUpperCase()
          : '';
  const rawAgentName =
    typeof data.agentName === 'string' && data.agentName
      ? data.agentName
      : typeof data.fullName === 'string' && data.fullName
        ? data.fullName
        : typeof data.name === 'string' && data.name
          ? data.name
          : typeof data.agent === 'string' && data.agent
            ? data.agent
            : rawAgentCode;

  const normalizedStatus = normalizeTicketStatusValue(data.status);

  const rawTicket = {
    ...(data as Partial<Ticket>),
    id: typeof data.id === 'string' ? data.id : docId,
    docId,
    buyerName: typeof data.buyerName === 'string' ? data.buyerName : '',
    buyerPhone: typeof data.buyerPhone === 'string' ? data.buyerPhone : '',
    chosenNumber: topChosen,
    amount: Number(data.totalAmount ?? data.amount) || 0,
    totalAmount: Number(data.totalAmount ?? data.amount) || 0,
    date: normalizedDate,
    drawDate: normalizedDate,
    ...(normalizedDrawTime ? { drawTime: normalizedDrawTime, draw: normalizedDrawTime } : {}),
    createdAt,
    createdAtIso:
      typeof data.createdAtIso === 'string' ? data.createdAtIso : createdAt,
    ...(drawAt ? { drawAt } : {}),
    ...(cutoffAt ? { cutoffAt } : {}),
    status: normalizedStatus,
    prizeWon: Number(data.prizeWon) || 0,
    paid: Boolean(data.paid),
    agentId: rawAgentId || rawAgentCode,
    username: rawUsername || rawAgentCode.toLowerCase(),
    agentCode: rawAgentCode,
    agentName: rawAgentName,
    printCount:
      typeof data.printCount === 'number' && Number.isFinite(data.printCount)
        ? Math.max(0, Math.floor(data.printCount))
        : 0,
  } as Ticket;

  const rawBets = getTicketBets(rawTicket).map((b) => {
    const chosenNumber = normalizeChosenNumber(b.chosenNumber, b.betType);
    const betStatus = normalizeTicketStatusValue(b.status);
    return {
      ...b,
      chosenNumber,
      betType: getBetType({ betType: b.betType, chosenNumber }),
      amount: Number(b.amount) || 0,
      prizeWon: Number(b.prizeWon) || 0,
      status: betStatus,
    };
  });

  // Handle legacy tickets that were marked Voided only at top-level
  const bets =
    normalizedStatus === 'Voided'
      ? rawBets.map((b) => ({
          ...b,
          status: 'Voided' as const,
          prizeWon: 0,
          ...(b.voidedAt ?? rawTicket.voidedAt
            ? { voidedAt: b.voidedAt ?? rawTicket.voidedAt }
            : {}),
          ...(b.voidedBy ?? rawTicket.voidedBy
            ? { voidedBy: b.voidedBy ?? rawTicket.voidedBy }
            : {}),
        }))
      : rawBets;

  const remainingAmount = calculateRemainingAmount(bets);
  const prizeWon = bets.reduce(
    (sum, b) => (b.status === 'Voided' ? sum : sum + (Number(b.prizeWon) || 0)),
    0,
  );
  const status = normalizedStatus === 'Voided' ? 'Voided' : deriveTicketStatus(bets);

  return {
    ...rawTicket,
    docId,
    chosenNumber: bets[0]?.chosenNumber ?? rawTicket.chosenNumber,
    amount: remainingAmount,
    totalAmount: remainingAmount,
    prizeWon,
    status,
    bets,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>(() => loadPayouts());
  const [dayCloses, setDayCloses] = useState<DayCloseRecord[]>(() =>
    loadDayCloses(),
  );
  const [draws, setDraws] = useState<DrawResult[]>(() => loadDraws());
  const [limits, setLimits] = useState<LimitSettings>(() => loadLimits());
  const [allUsersTodayBetTotals, setAllUsersTodayBetTotals] = useState<Map<string, number>>(
    () => new Map(),
  );
  const [prizeRates, setPrizeRates] = useState<PrizeRates>(() =>
    loadPrizeRates(),
  );
  const [dailySales, setDailySales] = useState<DailySalesRecord[]>(() =>
    loadDailySales(),
  );
  const [adminDeductions, setAdminDeductions] = useState<AdminDeductionRecord[]>(
    () => loadAdminDeductions(),
  );
  const [agentProfile, setAgentProfile] = useState<AgentLoginRecord | null>(() =>
    loadAgentProfile(),
  );
  const [agentLogins, setAgentLogins] = useState<AgentLoginRecord[]>(() =>
    loadAgentLogins(),
  );
  const [agents, setAgents] = useState<AgentAccount[]>(() => loadAgents());
  const [agentRemittances, setAgentRemittances] = useState<AgentRemittanceRecord[]>(
    () => loadAgentRemittances(),
  );
  const [adminTransfers, setAdminTransfers] = useState<AdminTransferRecord[]>(
    () => loadAdminTransfers(),
  );
  const [agentDailyHistory, setAgentDailyHistory] = useState<
    AgentDailyHistoryRecord[]
  >(() => loadAgentDailyHistory());
  const [openingVerifications, setOpeningVerifications] = useState<
    AgentOpeningVerification[]
  >(() => loadOpeningVerifications());
  const [lastAutoCloseDate, setLastAutoCloseDate] = useState<string>(() =>
    loadLastAutoCloseDate(),
  );
  const [appUsers, setAppUsers] = useState<AppUser[]>(() => loadAppUsers());
  const [activeSession, setActiveSession] = useState<ActiveUserSession | null>(
    () => loadActiveUserSession(),
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    loadAuditLogs(),
  );
  const [closedNumbers, setClosedNumbers] = useState<ClosedNumberRecord[]>(() =>
    loadClosedNumbers(),
  );
  const [closedDates, setClosedDates] = useState<string[]>(() =>
    loadClosedDates(),
  );
  const [loginStatusBanner, setLoginStatusBanner] = useState('');
  const [accessDeniedBanner, setAccessDeniedBanner] = useState('');
  const [adminLockMessage, setAdminLockMessage] = useState('');
  // Admin PIN unlock lives strictly in memory, tied to the current Admin username session.
  const [salesAdminUnlock, setSalesAdminUnlock] =
    useState<SalesAdminUnlockSession | null>(null);
  const [isSyncingNewSheets, setIsSyncingNewSheets] = useState(false);
  const [newSheetsMessage, setNewSheetsMessage] = useState('');
  const [newSheetsError, setNewSheetsError] = useState('');
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [adminAuthChecking, setAdminAuthChecking] = useState(true);
  const [adminAuthError, setAdminAuthError] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const isUserAdmin = activeSession?.role === 'Admin';
  const isFirebaseAdminConnected = Boolean(adminUser?.uid === ADMIN_UID);
  const salesAdminUnlocked = isValidSalesAdminUnlock(
    salesAdminUnlock,
    activeSession,
    nowMs,
  );
  const adminUnlocked = Boolean(isUserAdmin && isFirebaseAdminConnected);

  // Admin-only Google Sheets state (access token kept in memory only).
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [sheetsToken, setSheetsToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [spreadsheetId, setSpreadsheetId] = useState<string>(() =>
    loadSavedSpreadsheetId(),
  );
  const [spreadsheetTitle, setSpreadsheetTitle] = useState('');
  const [autoSync, setAutoSync] = useState<boolean>(() => loadAutoSyncEnabled());
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [lastSyncMessage, setLastSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  const [printJob, setPrintJob] = useState<{
    ticket: Ticket;
    isDuplicate: boolean;
    printedAt: string;
  } | null>(null);

  // Xprinter XP-P203A / XP-P300 thermal printer state (Bluetooth / USB)
  const [printerConn, setPrinterConn] =
    useState<ThermalPrinterConnection | null>(null);
  const [isPrinterBusy, setIsPrinterBusy] = useState(false);
  const [printerStatusMsg, setPrinterStatusMsg] = useState('');
  const [printerErrorMsg, setPrinterErrorMsg] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Restore Admin session straight into unified Admin Dashboard on reload
  useEffect(() => {
    const current = loadActiveUserSession();
    if (!current) {
      window.history.replaceState({ tab: 'home' }, '', '#login');
      return;
    }
    if (current.role === 'Admin') {
      setActiveTab('admin');
      window.history.replaceState({ tab: 'admin' }, '', '#admin');
      return;
    }
    if (window.location.hash === '#sales-admin' || window.location.hash === '#admin') {
      window.history.replaceState({ tab: 'home' }, '', '#home');
      setAccessDeniedBanner('Access Denied: Admin access is restricted to Admin accounts.');
    }
  }, []);

  function clearAdminSessionState(opts?: {
    signOutFirebase?: boolean;
    lockMessage?: string;
  }) {
    setSalesAdminUnlock(null);
    clearAllAdminSessions();
    if (opts?.lockMessage !== undefined) {
      setAdminLockMessage(opts.lockMessage);
    }
    if (opts?.signOutFirebase) {
      setAdminUser(null);
      setAdminAuthError('');
      if (auth.currentUser) {
        void signOut(auth);
      }
    }
  }

  function appendAudit(
    action: AuditAction,
    details: string,
    options?: {
      username?: string;
      role?: UserRole | 'System';
      targetUsername?: string;
    },
  ) {
    const entry = createAuditEntry({
      action,
      username: options?.username ?? activeSession?.username ?? 'system',
      role: options?.role ?? activeSession?.role ?? 'System',
      targetUsername: options?.targetUsername,
      details,
    });
    setAuditLogs((prev) => {
      const next = [entry, ...prev].slice(0, 500);
      saveAuditLogs(next);
      return next;
    });
  }

  // Real-time Firestore sync for app_users collection
  useEffect(() => {
    const q = query(collection(db, 'app_users'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const remoteUsers: AppUser[] = snapshot.docs.map((snap) => {
          const data = snap.data();
          return {
            id: snap.id,
            name: String(data.name || ''),
            username: normalizeUsername(String(data.username || '')),
            pinHash: String(data.pinHash || ''),
            pinSalt: String(data.pinSalt || ''),
            role: data.role === 'Admin' ? 'Admin' : 'Agent',
            status: data.status === 'Blocked' ? 'Blocked' : 'Active',
            mustChangePin: Boolean(data.mustChangePin),
            failedAttempts: Number(data.failedAttempts) || 0,
            lockedUntilMs: Number(data.lockedUntilMs) || 0,
            createdAt: String(data.createdAt || new Date().toISOString()),
            updatedAt: String(data.updatedAt || new Date().toISOString()),
          };
        });

        if (remoteUsers.length > 0) {
          setAppUsers(remoteUsers);
          saveAppUsers(remoteUsers);
        } else if (adminUser?.uid === ADMIN_UID) {
          // If Firestore app_users is empty and Admin is connected, seed initial Admin
          void createSeedAdminUser().then(async (seed) => {
            try {
              await setDoc(doc(db, 'app_users', seed.id), {
                name: seed.name,
                username: seed.username,
                pinHash: seed.pinHash,
                pinSalt: seed.pinSalt,
                role: seed.role,
                status: seed.status,
                mustChangePin: seed.mustChangePin,
                failedAttempts: seed.failedAttempts,
                lockedUntilMs: seed.lockedUntilMs,
                createdAt: seed.createdAt,
                updatedAt: seed.updatedAt,
              });
            } catch (err) {
              console.warn('Could not seed admin user in Firestore:', err);
            }
          });
        }
      },
      (err) => {
        // App_users listener errors must NEVER affect active sessions or kick out Admin
        console.warn('Firestore app_users subscription notice (using cache):', err);
      },
    );
    return unsubscribe;
  }, [adminUser?.uid]);

  // Verify restored session on reload & enforce immediate logout if Blocked (Agents only)
  useEffect(() => {
    if (!activeSession) return;
    // CRITICAL: Signed-in Firebase Admin or any Admin session is authenticated via Firebase Auth
    // and must NEVER be kicked out by agent session checks or app_users listener updates!
    if (
      activeSession.role === 'Admin' ||
      isFirebaseAdminConnected ||
      adminUser?.uid === ADMIN_UID
    ) {
      return;
    }
    if (appUsers.length === 0) return;
    const matched = appUsers.find((u) => u.id === activeSession.userId);
    if (!matched) {
      clearActiveUserSession();
      clearAgentProfile();
      clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
      setActiveSession(null);
      setAgentProfile(null);
      setSheetsToken(null);
      setGoogleUser(null);
      setTickets([]);
      setActiveTab('home');
      setAccessDeniedBanner('');
      window.history.replaceState({ tab: 'home' }, '', '#login');
      setLoginStatusBanner('Session ended. Please log in again.');
      return;
    }
    if (matched.status === 'Blocked') {
      clearActiveUserSession();
      clearAgentProfile();
      clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
      setActiveSession(null);
      setAgentProfile(null);
      setSheetsToken(null);
      setGoogleUser(null);
      setTickets([]);
      setActiveTab('home');
      setAccessDeniedBanner('');
      window.history.replaceState({ tab: 'home' }, '', '#login');
      setLoginStatusBanner('Access Denied: your account has been blocked by Admin.');
      appendAudit('FORCE_LOGOUT_BLOCKED', `Blocked user "${matched.username}" logged out immediately.`, {
        username: matched.username,
        role: matched.role,
      });
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appUsers, activeSession?.userId, activeSession?.role, isFirebaseAdminConnected, adminUser?.uid]);

  // Track user activity to reset 30-minute inactivity timer (and 5-minute Admin timer when on Admin page)
  useEffect(() => {
    if (!activeSession) return;
    let lastWritten = activeSession.lastActivityMs;
    const bump = () => {
      const now = Date.now();
      if (now - lastWritten < 5000) return;
      lastWritten = now;
      setActiveSession((prev) => {
        if (!prev) return prev;
        const next = { ...prev, lastActivityMs: now };
        saveActiveUserSession(next);
        return next;
      });
      if (isAdminOnlyTab(activeTab)) {
        setSalesAdminUnlock((prev) => {
          if (!prev) return prev;
          if (
            activeSession.role !== 'Admin' ||
            prev.userId !== activeSession.userId ||
            normalizeUsername(prev.username) !== normalizeUsername(activeSession.username)
          ) {
            return null;
          }
          return { ...prev, lastActivityMs: now };
        });
      }
    };
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const ev of events) {
      window.addEventListener(ev, bump, { passive: true });
    }
    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, bump);
      }
    };
  }, [activeSession?.userId, activeSession?.role, activeSession?.username, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Enforce 30-minute inactivity auto-logout while app stays open
  useEffect(() => {
    if (!activeSession) return;
    if (nowMs - activeSession.lastActivityMs >= INACTIVITY_LOGOUT_MS) {
      const user = activeSession;
      clearActiveUserSession();
      clearAgentProfile();
      clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
      setActiveSession(null);
      setAgentProfile(null);
      setSheetsToken(null);
      setGoogleUser(null);
      setTickets([]);
      setActiveTab('home');
      setAccessDeniedBanner('');
      window.history.replaceState({ tab: 'home' }, '', '#login');
      setLoginStatusBanner('Logged out automatically after 30 minutes of inactivity.');
      appendAudit('AUTO_LOGOUT', 'Auto-logout after 30 minutes of inactivity.', {
        username: user.username,
        role: user.role,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowMs, activeSession?.lastActivityMs]);

  // Single login flow: no second Admin PIN auto-lock timer.

  // Re-check role on browser Back/Forward navigation so Agents can never reach cached Admin views
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const rawHash = window.location.hash.replace('#', '');
      const stateTab =
        event.state && typeof (event.state as { tab?: unknown }).tab === 'string'
          ? (event.state as { tab: string }).tab
          : '';
      const requested = (stateTab || rawHash || 'home') as TabId;

      if (!activeSession) {
        clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
        setActiveTab('home');
        if (isAdminOnlyTab(requested) || rawHash !== 'login') {
          window.history.replaceState({ tab: 'home' }, '', '#login');
        }
        return;
      }

      const check = resolveAuthorizedTab(requested, activeSession, 'home');
      if (check.denied) {
        clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
        setActiveTab('home');
        setAccessDeniedBanner(
          'Access Denied: Admin access is restricted to Admin accounts.',
        );
        window.history.replaceState({ tab: 'home' }, '', '#home');
        appendAudit(
          'ACCESS_DENIED',
          `Blocked Back navigation to "${requested}" for role ${activeSession.role}.`,
          { username: activeSession.username, role: activeSession.role },
        );
        return;
      }

      const knownTabs: TabId[] = [
        'home',
        'check',
        'calculator',
        'daily-sales',
        'sales-admin',
        'buy',
        'tickets',
        'history',
        'admin',
        'payouts',
      ];
      setActiveTab(knownTabs.includes(check.tab) ? check.tab : 'home');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession?.userId, activeSession?.role, activeSession?.username]);

  // Reactive guard: immediately redirect to Home and clear Admin session if non-Admin lands on Admin tab
  useEffect(() => {
    if (!isAdminOnlyTab(activeTab)) return;
    if (!activeSession || !isUserAdmin) {
      clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
      setActiveTab('home');
      if (activeSession && !isUserAdmin) {
        setAccessDeniedBanner(
          'Access Denied: Admin access is restricted to Admin accounts.',
        );
        window.history.replaceState({ tab: 'home' }, '', '#home');
        appendAudit(
          'ACCESS_DENIED',
          `Redirected non-Admin user "${activeSession.username}" away from "${activeTab}".`,
          { username: activeSession.username, role: activeSession.role },
        );
      } else {
        window.history.replaceState({ tab: 'home' }, '', '#login');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isUserAdmin, activeSession?.userId]);

  // Firebase Auth listener for Admin panel only (Agents must never hold a Firebase Admin session)
  const activeSessionRole = activeSession?.role ?? null;
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setAdminUser(null);
        setAdminAuthChecking(false);
        return;
      }
      if (activeSessionRole && activeSessionRole !== 'Admin') {
        setAdminUser(null);
        setAdminAuthError('');
        setAdminAuthChecking(false);
        void signOut(auth);
        return;
      }
      if (user.uid !== ADMIN_UID) {
        setAdminUser(null);
        setAdminAuthError(`Access Denied. Not Admin. (UID ${user.uid} is not authorized)`);
        setAdminAuthChecking(false);
        void signOut(auth);
        return;
      }
      setAdminUser(user);
      setAdminAuthError('');
      setAdminAuthChecking(false);
    });
    return unsubscribe;
  }, [activeSessionRole]);

  // Admin (authorized UID): listen to all tickets in real-time with onSnapshot.
  // Bettors (not logged in): NEVER run a collection query or onSnapshot; wait for
  // auth check and load only saved localStorage document IDs via getDoc.
  useEffect(() => {
    if (adminAuthChecking) return;

    if (!isUserAdmin || !adminUnlocked) {
      // Immediately clear any tickets left in state if Admin logged out or session switched to Agent.
      setTickets((prev) => {
        const savedSet = new Set(loadSavedTicketDocIds());
        if (savedSet.size === 0) return [];
        return prev.filter((t) => (t.docId ? savedSet.has(t.docId) : true));
      });
      return;
    }

    const ticketsQuery = query(collection(db, 'tickets'));
    const unsubscribe = onSnapshot(
      ticketsQuery,
      (snapshot) => {
        const nextTickets = snapshot.docs.map((snap) =>
          mapFirestoreTicket(
            snap.id,
            snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>,
          ),
        );
        nextTickets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setTickets(nextTickets);
      },
      (err) => {
        console.error('Firestore tickets subscription error:', err);
      },
    );
    return unsubscribe;
  }, [adminAuthChecking, isUserAdmin, adminUnlocked]);

  // Real-time Agent/Bettor loader: subscribe with onSnapshot to each saved ticket document ID
  // so Admin draw results, corrections, and deletions update Agents instantly with zero refresh.
  useEffect(() => {
    if (adminAuthChecking || adminUnlocked || !activeSession) return;

    const savedIds = loadSavedTicketDocIds();
    if (savedIds.length === 0) {
      setTickets((prev) => prev.filter((t) => !t.docId));
      return;
    }

    const unsubscribes = savedIds.map((docId) =>
      onSnapshot(
        doc(db, 'tickets', docId),
        (snap) => {
          if (!snap.exists()) {
            removeSavedTicketDocId(docId);
            setTickets((prev) => prev.filter((t) => t.docId !== docId));
            return;
          }
          const updated = mapFirestoreTicket(
            snap.id,
            snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>,
          );
          setTickets((prev) => {
            const exists = prev.some((t) => t.docId === snap.id);
            const next = exists
              ? prev.map((t) => (t.docId === snap.id ? updated : t))
              : [updated, ...prev];
            return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          });
        },
        (err) => {
          console.error(`Failed to watch ticket ${docId}:`, err);
        },
      ),
    );

    return () => {
      for (const unsub of unsubscribes) unsub();
    };
  }, [adminAuthChecking, adminUnlocked, activeSession?.userId]);

  // Real-time aggregate bet totals across ALL users for today (numeric totals only;
  // other agents' tickets and buyer info are never exposed to agent views).
  useEffect(() => {
    const todayStr = getTodayLocalDate(nowMs);
    const ticketsQuery = query(collection(db, 'tickets'));
    const unsubscribe = onSnapshot(
      ticketsQuery,
      (snapshot) => {
        const mapped = snapshot.docs.map((snap) =>
          mapFirestoreTicket(
            snap.id,
            snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>,
          ),
        );
        setAllUsersTodayBetTotals(buildBetTotalsBySlot(mapped, todayStr));
      },
      () => {
        // Silent fallback to local tickets if offline
      },
    );
    return unsubscribe;
    // Re-subscribe when the Philippine calendar date rolls over
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getTodayLocalDate(nowMs)]);

  // Best-effort Firestore sync for Admin bet limits (falls back silently to localStorage).
  useEffect(() => {
    const limitsRef = doc(db, 'settings', 'bet_limits');
    const unsubscribe = onSnapshot(
      limitsRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<LimitSettings>;
        const rawPerGame = data.perGameMaxBet;
        if (!rawPerGame) return;
        const current = loadLimits();
        const pick = (k: BetLimitGameKey): number => {
          const v = Number(rawPerGame[k]);
          return Number.isFinite(v) && v > 0 ? v : getMaxBetForGame(current, k);
        };
        const merged: LimitSettings = {
          maxBetPerNumber:
            typeof data.maxBetPerNumber === 'number' && data.maxBetPerNumber > 0
              ? data.maxBetPerNumber
              : current.maxBetPerNumber,
          dailyLimit:
            typeof data.dailyLimit === 'number' && data.dailyLimit > 0
              ? data.dailyLimit
              : current.dailyLimit,
          perGameMaxBet: {
            '3D': pick('3D'),
            '4D': pick('4D'),
            '6D': pick('6D'),
            last2: pick('last2'),
          },
        };
        setLimits(merged);
        saveLimits(merged);
      },
      () => {
        // Silently keep localStorage limits if rules restrict unauthenticated reads
      },
    );
    return unsubscribe;
  }, []);

  // Real-time cross-tab sync for draws, prize rates, limits, closed numbers, closed dates, and history
  useEffect(() => {
    const syncFromStorage = () => {
      setDraws(loadDraws());
      setPrizeRates(loadPrizeRates());
      setLimits(loadLimits());
      setClosedNumbers(loadClosedNumbers());
      setClosedDates(loadClosedDates());
      setAgentDailyHistory(loadAgentDailyHistory());
      setAdminTransfers(loadAdminTransfers());
      setAuditLogs(loadAuditLogs());
    };
    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === 'lottery_draws_v1' ||
        event.key === 'lottery_prize_rates_v3' ||
        event.key === 'lottery_limits_v1' ||
        event.key === 'lottery_closed_numbers_v1' ||
        event.key === 'lottery_closed_dates_v1' ||
        event.key === 'lottery_agent_daily_history_v1' ||
        event.key === 'lottery_admin_transfers_v1' ||
        event.key === 'lottery_audit_logs_v1'
      ) {
        syncFromStorage();
      }
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('lotto-check-sync-v1');
      channel.onmessage = () => {
        syncFromStorage();
      };
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
    };
  }, []);

  useEffect(() => {
    if (!printJob) return;
    let rafId = 0;
    let timerId = 0;
    rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        window.print();
      }, 80);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [printJob]);

  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintJob(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (signedInUser, accessToken) => {
        setGoogleUser(signedInUser);
        setSheetsToken(accessToken);
        setIsCheckingAuth(false);
      },
      () => {
        setGoogleUser(null);
        setSheetsToken(null);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  async function handleGoogleSignIn() {
    setSyncError('');
    setLastSyncMessage('');
    const { user, accessToken } = await signInWithGoogleForSheets();
    setGoogleUser(user);
    setSheetsToken(accessToken);
    if (spreadsheetId) {
      try {
        const meta = await ensureLotteryTabs(spreadsheetId, accessToken);
        setSpreadsheetTitle(meta.title);
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          setSheetsToken(null);
        }
      }
    }
  }

  async function handleGoogleSignOut() {
    await signOutGoogleSheets();
    setGoogleUser(null);
    setSheetsToken(null);
    setLastSyncMessage('');
    setSyncError('');
  }

  async function handleCreateSheet() {
    if (!sheetsToken) return;
    setSyncError('');
    setIsSyncingSheets(true);
    try {
      const created = await createLotterySpreadsheet(sheetsToken);
      setSpreadsheetId(created.spreadsheetId);
      setSpreadsheetTitle(created.title);
      saveSpreadsheetId(created.spreadsheetId);
      const synced = await syncAllToSpreadsheet(
        created.spreadsheetId,
        sheetsToken,
        tickets,
        draws,
      );
      setLastSyncMessage(
        `Created "${created.title}" and saved ${synced.ticketRowsWritten} bet rows & ${synced.resultRowsWritten} draw results.`,
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setSheetsToken(null);
      }
      setSyncError(err instanceof Error ? err.message : 'Failed to create Google Sheet.');
      throw err;
    } finally {
      setIsSyncingSheets(false);
    }
  }

  async function handleConnectSheet(id: string) {
    if (!sheetsToken) return;
    setSyncError('');
    setIsSyncingSheets(true);
    try {
      const meta = await ensureLotteryTabs(id, sheetsToken);
      setSpreadsheetId(id);
      setSpreadsheetTitle(meta.title);
      saveSpreadsheetId(id);
      setLastSyncMessage(`Connected to "${meta.title}". Ready to sync.`);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setSheetsToken(null);
      }
      setSyncError(err instanceof Error ? err.message : 'Could not connect to Google Sheet.');
      throw err;
    } finally {
      setIsSyncingSheets(false);
    }
  }

  function handleDisconnectSheet() {
    setSpreadsheetId('');
    setSpreadsheetTitle('');
    saveSpreadsheetId('');
    setLastSyncMessage('');
    setSyncError('');
  }

  function handleToggleAutoSync(next: boolean) {
    setAutoSync(next);
    saveAutoSyncEnabled(next);
  }

  async function runSheetsSync(
    nextTickets: Ticket[],
    nextDraws: DrawResult[],
  ) {
    if (!sheetsToken || !spreadsheetId) return;
    setIsSyncingSheets(true);
    setSyncError('');
    try {
      const synced = await syncAllToSpreadsheet(
        spreadsheetId,
        sheetsToken,
        nextTickets,
        nextDraws,
      );
      setLastSyncMessage(
        `Synced ${synced.ticketRowsWritten} bet rows & ${synced.resultRowsWritten} draw results to Google Sheets.`,
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setSheetsToken(null);
      }
      setSyncError(
        err instanceof Error ? err.message : 'Failed to sync with Google Sheets.',
      );
    } finally {
      setIsSyncingSheets(false);
    }
  }

  async function handleManualSyncAll() {
    await runSheetsSync(tickets, draws);
  }

  function handleTabChange(tab: TabId) {
    const check = resolveAuthorizedTab(tab, activeSession, 'home');
    if (check.denied) {
      clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
      setActiveTab('home');
      setAccessDeniedBanner(
        'Access Denied: Admin access is restricted to Admin accounts.',
      );
      window.history.replaceState({ tab: 'home' }, '', '#home');
      if (activeSession) {
        appendAudit(
          'ACCESS_DENIED',
          `Denied access to "${tab}" for role ${activeSession.role}.`,
          { username: activeSession.username, role: activeSession.role },
        );
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }
    if (tab !== 'home') {
      setAccessDeniedBanner('');
    }
    setActiveTab(check.tab);
    window.history.pushState({ tab: check.tab }, '', `#${check.tab}`);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  const FIREBASE_ADMIN_REQUIRED_ERROR = 'Login as Firebase Admin first.';

  function formatFirebaseAdminAuthError(err: unknown): string {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const message =
      err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';

    const suffix = code ? ` (${code})` : '';
    switch (code) {
      case 'auth/wrong-password':
        return `Wrong password.${suffix}`;
      case 'auth/invalid-credential':
        return `Invalid email or password.${suffix}`;
      case 'auth/user-not-found':
        return `User not found.${suffix}`;
      case 'auth/invalid-email':
        return `Invalid email address.${suffix}`;
      case 'auth/user-disabled':
        return `This Firebase user account is disabled.${suffix}`;
      case 'auth/too-many-requests':
        return `Too many failed attempts. Please try again later.${suffix}`;
      case 'auth/operation-not-allowed':
        return `Email/Password sign-in is not enabled in Firebase Authentication.${suffix}`;
      case 'auth/network-request-failed':
        return `Network error while contacting Firebase Authentication.${suffix}`;
      default:
        return message || `Firebase login failed.${suffix}`;
    }
  }

  function completeFirebaseAdminLogin(user: User) {
    setAdminUser(user);
    setAdminAuthError('');

    // Route directly to unified Admin Dashboard — NO second Admin PIN required!
    if (!activeSession) {
      const matchedAdmin = appUsers.find(
        (u) => u.role === 'Admin' && u.status === 'Active',
      );
      const now = Date.now();
      const nowIso = new Date().toISOString();
      const session: ActiveUserSession = {
        userId: matchedAdmin?.id ?? `fb-${user.uid}`,
        username: matchedAdmin?.username ?? 'admin',
        name: matchedAdmin?.name ?? user.email ?? 'Admin',
        role: 'Admin',
        mustChangePin: false,
        loggedInAt: nowIso,
        lastActivityMs: now,
      };
      setAdminLockMessage('');
      setActiveSession(session);
      saveActiveUserSession(session);

      const profileRecord: AgentLoginRecord = {
        id: generateUniqueId('LOG'),
        agentCode: session.username.toUpperCase(),
        fullName: session.name,
        deviceId: getOrCreateDeviceId(),
        registeredAt: nowIso,
        syncedToSheets: false,
      };
      setAgentProfile(profileRecord);
      saveAgentProfile(profileRecord);

      setAccessDeniedBanner('');
      setLoginStatusBanner('');
      setActiveTab('admin');
      window.history.replaceState({ tab: 'admin' }, '', '#admin');
    } else if (activeSession.role === 'Admin') {
      setActiveTab('admin');
      window.history.replaceState({ tab: 'admin' }, '', '#admin');
    }
  }

  async function handleAdminSignIn(
    email: string,
    password: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (activeSession && !isUserAdmin) {
      setAdminAuthError('Access Denied. Not Admin.');
      return { ok: false, error: 'Access Denied. Not Admin.' };
    }
    setAdminAuthError('');
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      if (credential.user.uid !== ADMIN_UID) {
        await signOut(auth);
        setAdminUser(null);
        const unauthorizedMsg = `Access Denied. Not Admin. UID (${credential.user.uid}) is not authorized.`;
        setAdminAuthError(unauthorizedMsg);
        return { ok: false, error: unauthorizedMsg };
      }
      completeFirebaseAdminLogin(credential.user);
      return { ok: true };
    } catch (err) {
      const message = formatFirebaseAdminAuthError(err);
      setAdminAuthError(message);
      return { ok: false, error: message };
    }
  }

  async function handleAdminSignOut(): Promise<void> {
    handleLogoutAgent();
  }

  function handleBuyTicket(input: {
    buyerName: string;
    buyerPhone: string;
    drawTime: DrawTime;
    bets: { chosenNumber: string; amount: number; betType?: BetType }[];
  }):
    | { ok: true; ticket: Ticket; printed?: boolean; printWarning?: string }
    | { ok: false; error: string } {
    if (!input.bets || input.bets.length === 0) {
      return { ok: false, error: 'Please add at least one bet.' };
    }

    const today = getTodayLocalDate();
    const currentNow = Date.now();

    // Block sales when the date is closed by Admin
    if (closedDates.includes(today)) {
      return {
        ok: false,
        error: `Sales for ${today} are closed by Admin.`,
      };
    }

    // Enforce 15-minute draw cutoff (exempt agent username "test" for testing purposes)
    const isTestAccount =
      normalizeUsername(activeSession?.username ?? '') === 'test' ||
      normalizeUsername(agentProfile?.agentCode ?? '') === 'test';
    const cutoff = getDrawCutoffInfo(today, input.drawTime, currentNow);
    if (cutoff.isClosed && !isTestAccount) {
      return {
        ok: false,
        error: `Cut-off reached: ticket sales for ${input.drawTime} closed at ${cutoff.cutoffLabel} (15 minutes before draw).`,
      };
    }

    // Version 10: Opening Verification gate when an agent has carried-over balance from yesterday
    if (agentProfile) {
      const activeAgentKey = getAgentKey(
        agentProfile.agentCode,
        agentProfile.fullName,
      );
      const openingBal = getAgentPreviousBalance(
        activeAgentKey,
        today,
        agentDailyHistory,
      );
      if (
        openingBal > 0 &&
        !isAgentOpeningVerified(today, activeAgentKey, openingVerifications)
      ) {
        return {
          ok: false,
          error: `Opening Balance (${formatMoney(openingBal)}) not verified yet. Ask Admin to tap Verify Opening for ${agentProfile.fullName} before accepting new tickets today.`,
        };
      }
    }

    // Active (non-voided) tickets for today
    const activeTodayTickets = tickets.filter(
      (t) => t.date === today && t.status !== 'Voided',
    );

    const localSlotTotals = buildBetTotalsBySlot(activeTodayTickets, today);
    let existingDailyTotal = 0;
    for (const t of activeTodayTickets) {
      for (const b of getTicketBets(t)) {
        if (b.status === 'Voided') continue;
        existingDailyTotal += b.amount;
      }
    }
    const combinedSlotTotals = new Map<string, number>(allUsersTodayBetTotals);
    for (const [k, v] of localSlotTotals.entries()) {
      const globalVal = combinedSlotTotals.get(k) ?? 0;
      if (v > globalVal) combinedSlotTotals.set(k, v);
    }

    const addedBySlot = new Map<
      string,
      { gameKey: BetLimitGameKey; amount: number }
    >();
    let totalNewAmount = 0;

    for (let i = 0; i < input.bets.length; i += 1) {
      const bet = input.bets[i];
      const prefix = input.bets.length > 1 ? `Bet #${i + 1}: ` : '';

      // Block unscheduled lengths or mismatched Exact / Last 2 bet types
      const schedErr = getNumberScheduleError(
        bet.chosenNumber,
        today,
        input.drawTime,
        bet.betType,
      );
      if (schedErr) {
        return { ok: false, error: `${prefix}${schedErr}` };
      }

      // Block closed hot numbers set by Admin
      const closedMatch = findClosedNumberMatch(
        closedNumbers,
        bet.chosenNumber,
        input.drawTime,
        bet.betType,
      );
      if (closedMatch) {
        return { ok: false, error: 'Number closed by Admin.' };
      }

      if (!Number.isFinite(bet.amount) || bet.amount <= 0) {
        return {
          ok: false,
          error: `${prefix}Amount must be more than 0.`,
        };
      }

      const gameKey = getGameBetLimitKey(bet.chosenNumber, bet.betType);
      const slotKey = getNumberBetSlotKey(input.drawTime, gameKey, bet.chosenNumber);
      const prev = addedBySlot.get(slotKey);
      addedBySlot.set(slotKey, {
        gameKey,
        amount: (prev?.amount ?? 0) + bet.amount,
      });
      totalNewAmount += bet.amount;
    }

    // Enforce Admin Bet Limit per number + game + date + draw (ALL users combined)
    for (const [slotKey, entry] of addedBySlot.entries()) {
      const already = combinedSlotTotals.get(slotKey) ?? 0;
      const maxLimit = getMaxBetForGame(limits, entry.gameKey);
      const status = getNumberLimitStatus(already, maxLimit);
      if (status.state === 'full' || already + entry.amount > maxLimit) {
        return {
          ok: false,
          error: `Limit reached. Remaining allowed bet for this number is only ₱${formatMoney(status.remaining)}`,
        };
      }
    }

    // Enforce Daily Limit
    if (existingDailyTotal + totalNewAmount > limits.dailyLimit) {
      const remaining = Math.max(0, limits.dailyLimit - existingDailyTotal);
      return {
        ok: false,
        error: `Daily limit exceeded. Remaining allowed today: ${formatMoney(remaining)} (limit: ${formatMoney(limits.dailyLimit)}).`,
      };
    }

    const ticketId = generateTicketId(tickets);
    const ticketBets = input.bets.map((b, idx) => ({
      id: `${ticketId}-B${idx + 1}`,
      chosenNumber: b.chosenNumber,
      betType: getBetType({ betType: b.betType, chosenNumber: b.chosenNumber }),
      amount: b.amount,
      status: 'Pending' as const,
      prizeWon: 0,
    }));

    const currentAgentCode =
      agentProfile?.agentCode ?? activeSession?.username?.toUpperCase() ?? '';
    const currentAgentName =
      agentProfile?.fullName ?? activeSession?.name ?? currentAgentCode;
    const currentAgentId =
      activeSession?.userId ?? agentProfile?.id ?? currentAgentCode;
    const currentUsername =
      activeSession?.username ?? currentAgentCode.toLowerCase();
    const createdAt = new Date(currentNow).toISOString();
    const drawAtIso = new Date(cutoff.drawAtMs).toISOString();
    const cutoffAtIso = new Date(cutoff.cutoffAtMs).toISOString();
    const newTicket: Ticket = {
      id: ticketId,
      buyerName: input.buyerName,
      buyerPhone: input.buyerPhone,
      chosenNumber: ticketBets[0].chosenNumber,
      amount: totalNewAmount,
      totalAmount: totalNewAmount,
      bets: ticketBets,
      date: today,
      drawDate: today,
      draw: input.drawTime,
      drawTime: input.drawTime,
      drawAt: drawAtIso,
      cutoffAt: cutoffAtIso,
      createdAt,
      createdAtIso: createdAt,
      status: 'Pending',
      prizeWon: 0,
      paid: false,
      printCount: 0,
      agentId: currentAgentId,
      username: currentUsername,
      agentCode: currentAgentCode,
      agentName: currentAgentName,
    };

    if (!adminUnlocked) {
      setTickets((prev) => [newTicket, ...prev]);
    }

    const firestoreTicketData = {
      id: newTicket.id,
      buyerName: newTicket.buyerName,
      buyerPhone: newTicket.buyerPhone,
      chosenNumber: newTicket.chosenNumber,
      amount: newTicket.amount,
      totalAmount: totalNewAmount,
      bets: newTicket.bets.map(cleanBetForFirestore),
      date: newTicket.date,
      drawDate: newTicket.date,
      draw: newTicket.drawTime,
      drawTime: newTicket.drawTime,
      drawSlot: newTicket.drawTime,
      drawAt: Timestamp.fromMillis(cutoff.drawAtMs),
      cutoffAt: Timestamp.fromMillis(cutoff.cutoffAtMs),
      createdAt: serverTimestamp(),
      createdAtIso: createdAt,
      status: 'Pending',
      prizeWon: newTicket.prizeWon,
      paid: newTicket.paid,
      printCount: 0,
      agentId: currentAgentId,
      username: currentUsername,
      agentCode: currentAgentCode,
      agentName: currentAgentName,
    };

    const addDocPromise = addDoc(
      collection(db, 'tickets'),
      firestoreTicketData,
    )
      .then((docRef) => {
        saveTicketDocId(docRef.id);
        setTickets((prev) =>
          prev.map((t) =>
            t.id === newTicket.id && t.createdAt === createdAt
              ? { ...t, docId: docRef.id }
              : t,
          ),
        );
        return docRef;
      })
      .catch((err) => {
        console.error('Failed to save ticket to Firestore:', err);
        setLoginStatusBanner(
          `Warning: Ticket ${newTicket.id} failed to sync to cloud: ${err instanceof Error ? err.message : String(err)}`,
        );
        return null;
      });

    // Auto-print via connected Xprinter (Bluetooth / USB); otherwise warn & allow RE-PRINT later
    if (!printerConn) {
      setPrinterStatusMsg('');
      setPrinterErrorMsg(NOT_CONNECTED_SAVE_WARNING);
      return {
        ok: true,
        ticket: newTicket,
        printed: false,
        printWarning: NOT_CONNECTED_SAVE_WARNING,
      };
    }

    setIsPrinterBusy(true);
    setPrinterErrorMsg('');
    setPrinterStatusMsg('');
    const printedAt = new Date().toISOString();
    const payload = buildTicketEscPos(newTicket, {
      printCount: 1,
      printedAt,
      cashierName: currentAgentName
        ? `${currentAgentName}${currentAgentCode ? ` (${currentAgentCode})` : ''}`
        : 'Agent',
    });

    void sendEscPos(printerConn, payload)
      .then(async () => {
        const docRef = await addDocPromise;
        if (docRef) {
          try {
            await updateDoc(doc(db, 'tickets', docRef.id), {
              printCount: 1,
              lastPrintedAt: printedAt,
            });
          } catch (err) {
            console.warn('Could not update printCount in Firestore:', err);
          }
          if (!adminUnlocked) {
            setTickets((prev) =>
              prev.map((t) =>
                t.docId === docRef.id ||
                (t.id === newTicket.id && t.createdAt === createdAt)
                  ? { ...t, docId: docRef.id, printCount: 1, lastPrintedAt: printedAt }
                  : t,
              ),
            );
          }
        }
        setPrinterStatusMsg(`Printed ticket ${newTicket.id}.`);
      })
      .catch((err) => {
        setPrinterErrorMsg(
          err instanceof Error
            ? err.message
            : printerConn.transport === 'bluetooth'
              ? BLUETOOTH_FAIL_MSG
              : USB_FAIL_MSG,
        );
      })
      .finally(() => {
        setIsPrinterBusy(false);
      });

    return { ok: true, ticket: newTicket, printed: true };
  }

  async function handleConnectBluetooth() {
    setPrinterErrorMsg('');
    setPrinterStatusMsg('');
    setIsPrinterBusy(true);
    try {
      const conn = await connectBluetoothPrinter(() => {
        setPrinterConn(null);
        setPrinterStatusMsg('');
        setPrinterErrorMsg(BLUETOOTH_FAIL_MSG);
      });
      setPrinterConn(conn);
      setPrinterStatusMsg(`Connected to ${conn.name} via Bluetooth.`);
    } catch (err) {
      setPrinterErrorMsg(
        err instanceof Error ? err.message : BLUETOOTH_FAIL_MSG,
      );
    } finally {
      setIsPrinterBusy(false);
    }
  }

  async function handleConnectUsb() {
    setPrinterErrorMsg('');
    setPrinterStatusMsg('');
    setIsPrinterBusy(true);
    try {
      const conn = await connectUsbPrinter();
      setPrinterConn(conn);
      setPrinterStatusMsg(`Connected to ${conn.name} via USB.`);
    } catch (err) {
      setPrinterErrorMsg(err instanceof Error ? err.message : USB_FAIL_MSG);
    } finally {
      setIsPrinterBusy(false);
    }
  }

  async function handleDisconnectPrinter() {
    setIsPrinterBusy(true);
    await disconnectThermalPrinter(printerConn);
    setPrinterConn(null);
    setPrinterStatusMsg('');
    setPrinterErrorMsg('');
    setIsPrinterBusy(false);
  }

  async function handleTestPrint() {
    if (!printerConn) {
      setPrinterErrorMsg(NOT_CONNECTED_SAVE_WARNING);
      return;
    }
    setPrinterErrorMsg('');
    setPrinterStatusMsg('');
    setIsPrinterBusy(true);
    try {
      const payload = buildTestPrintEscPos(
        printerConn.name,
        printerConn.transport,
      );
      await sendEscPos(printerConn, payload);
      setPrinterStatusMsg('Test print sent to printer.');
    } catch (err) {
      setPrinterErrorMsg(
        err instanceof Error
          ? err.message
          : printerConn.transport === 'bluetooth'
            ? BLUETOOTH_FAIL_MSG
            : USB_FAIL_MSG,
      );
    } finally {
      setIsPrinterBusy(false);
    }
  }

  async function handlePrintTicket(
    ticketId: string,
  ): Promise<{ ok: true; isDuplicate: boolean; printCount: number } | { ok: false; error: string }> {
    const target = findTicketByKey(tickets, ticketId);
    if (!target) {
      return { ok: false, error: 'Ticket not found.' };
    }
    const targetKey = getTicketKey(target);
    if (target.status === 'Voided') {
      return { ok: false, error: 'Voided tickets cannot be printed.' };
    }
    if (!printerConn) {
      return {
        ok: false,
        error: 'Printer not connected. Connect XP-P203A on Buy Ticket first.',
      };
    }

    const currentCount =
      typeof target.printCount === 'number' && Number.isFinite(target.printCount)
        ? Math.max(0, Math.floor(target.printCount))
        : 0;
    const nextCount = currentCount + 1;
    const isReprint = nextCount >= 2;
    const printedAt = new Date().toISOString();

    setIsPrinterBusy(true);
    setPrinterErrorMsg('');
    setPrinterStatusMsg('');
    try {
      const payload = buildTicketEscPos(target, {
        printCount: nextCount,
        printedAt,
        cashierName:
          target.agentName || agentProfile?.fullName
            ? `${target.agentName || agentProfile?.fullName}${
                target.agentCode || agentProfile?.agentCode
                  ? ` (${target.agentCode || agentProfile?.agentCode})`
                  : ''
              }`
            : 'Agent',
      });
      await sendEscPos(printerConn, payload);

      const targetDocId = target.docId;
      if (targetDocId) {
        try {
          await updateDoc(doc(db, 'tickets', targetDocId), {
            printCount: nextCount,
            lastPrintedAt: printedAt,
          });
        } catch (err) {
          console.warn('Could not update printCount in Firestore:', err);
        }
      }
      if (!adminUnlocked) {
        setTickets((prev) =>
          prev.map((t) =>
            getTicketKey(t) === targetKey
              ? { ...t, printCount: nextCount, lastPrintedAt: printedAt }
              : t,
          ),
        );
      }
      setPrinterStatusMsg(
        isReprint
          ? `Re-printed ${target.id} (* RE-PRINT COPY *).`
          : `Printed ticket ${target.id}.`,
      );
      return { ok: true, isDuplicate: isReprint, printCount: nextCount };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : printerConn.transport === 'bluetooth'
            ? BLUETOOTH_FAIL_MSG
            : USB_FAIL_MSG;
      setPrinterErrorMsg(msg);
      return { ok: false, error: msg };
    } finally {
      setIsPrinterBusy(false);
    }
  }

  function getFirestoreWriteErrorMessage(err: unknown, context: string): string {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const message = err instanceof Error ? err.message : String(err ?? '');
    const isPermissionError =
      code === 'permission-denied' ||
      message.toLowerCase().includes('missing or insufficient permissions');

    if (isPermissionError) {
      return adminUnlocked
        ? `Missing Firestore permissions to ${context}. Check your Firestore security rules for lotto-3d-4d-6d.`
        : `Firestore security rules blocked this action. Sign in to Ticket Admin (Firebase) to ${context}, or allow agent line-void updates in your Firestore rules.`;
    }
    return `Failed to ${context} in Firestore. Please check your connection and try again.`;
  }

  async function handleVoidTicketBet(
    ticketId: string,
    betId: string,
    actor: VoidActor,
  ): Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }> {
    const target = findTicketByKey(tickets, ticketId);
    if (!target) {
      return { ok: false, error: 'Ticket not found.' };
    }
    const targetKey = getTicketKey(target);
    const bets = getTicketBets(target);
    const betTarget = bets.find((b) => b.id === betId);
    if (!betTarget) {
      return { ok: false, error: 'Bet line not found.' };
    }
    if (betTarget.status === 'Voided') {
      return { ok: false, error: 'This bet line is already voided.' };
    }

    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    if (closedDates.includes(target.date)) {
      return { ok: false, error: 'This date is closed and locked. Tickets cannot be voided.' };
    }
    if (actor === 'Agent') {
      if (target.paid || (betTarget.status !== 'Pending' && betTarget.status !== 'Active')) {
        return { ok: false, error: 'Settled or paid lines cannot be voided by Agent.' };
      }
      const windowInfo = getVoidWindowInfo(target, Date.now());
      if (!windowInfo.agentCanVoid) {
        return {
          ok: false,
          error: !windowInfo.isBeforeCutoff
            ? 'Draw cut-off reached. Agents can no longer void lines on this ticket.'
            : 'Agent 3-minute void window has expired.',
        };
      }
    } else if (!adminUnlocked) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    } else if (getTicketAdminVoidRemainingMs(target, Date.now()) <= 0) {
      return {
        ok: false,
        error: 'Void window expired. Tickets can only be voided within 30 minutes of submission.',
      };
    }

    const voidedAt = new Date().toISOString();
    const nextBets: TicketBet[] = bets.map((b) =>
      b.id === betId
        ? {
            ...b,
            status: 'Voided' as const,
            prizeWon: 0,
            voidedAt,
            voidedBy: actor,
          }
        : b,
    );

    const nextTotalAmount = calculateRemainingAmount(nextBets);
    const nextPrizeWon = nextBets.reduce(
      (sum, b) => (b.status === 'Voided' ? sum : sum + (Number(b.prizeWon) || 0)),
      0,
    );
    const nextStatus = deriveTicketStatus(nextBets);

    const updatedTicket: Ticket = {
      ...target,
      bets: nextBets,
      amount: nextTotalAmount,
      totalAmount: nextTotalAmount,
      status: nextStatus,
      prizeWon: nextPrizeWon,
      ...(nextStatus === 'Voided' ? { voidedAt, voidedBy: actor } : {}),
    };

    if (target.docId) {
      const firestorePayload: Record<string, unknown> = {
        bets: nextBets.map(cleanBetForFirestore),
        status: nextStatus,
        amount: nextTotalAmount,
        totalAmount: nextTotalAmount,
      };
      if (nextPrizeWon !== (Number(target.prizeWon) || 0)) {
        firestorePayload.prizeWon = nextPrizeWon;
      }
      if (nextStatus === 'Voided') {
        firestorePayload.voidedAt = voidedAt;
        firestorePayload.voidedBy = actor;
      }

      try {
        await updateDoc(doc(db, 'tickets', target.docId), firestorePayload);
        if (!adminUnlocked) {
          setTickets((prev) =>
            prev.map((t) => (getTicketKey(t) === targetKey ? updatedTicket : t)),
          );
        }
      } catch (err) {
        console.warn('Firestore void bet line rejected:', err);
        return {
          ok: false,
          error: getFirestoreWriteErrorMessage(err, 'void this bet line'),
        };
      }
    } else if (!adminUnlocked) {
      setTickets((prev) =>
        prev.map((t) => (getTicketKey(t) === targetKey ? updatedTicket : t)),
      );
    }

    appendAudit(
      'BET_VOID',
      `Voided bet ${betTarget.chosenNumber} (${formatMoney(betTarget.amount)}) on ticket ${target.id} as ${actor}.`,
    );

    return { ok: true, ticket: updatedTicket };
  }

  async function handleVoidTicket(
    ticketId: string,
    actor: VoidActor,
  ): Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }> {
    const target = findTicketByKey(tickets, ticketId);
    if (!target) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (target.status === 'Voided') {
      return { ok: false, error: 'This ticket is already voided.' };
    }

    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const bets = getTicketBets(target);
    if (actor === 'Agent') {
      if (bets.length > 1) {
        return {
          ok: false,
          error: 'Agents can void one line at a time in the Tickets tab.',
        };
      }
      return handleVoidTicketBet(ticketId, bets[0].id, 'Agent');
    }

    if (!adminUnlocked) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    if (closedDates.includes(target.date)) {
      return { ok: false, error: 'This date is closed and locked. Tickets cannot be voided.' };
    }
    if (getTicketAdminVoidRemainingMs(target, Date.now()) <= 0) {
      return {
        ok: false,
        error: 'Void window expired. Tickets can only be voided within 30 minutes of submission.',
      };
    }

    const voidedAt = new Date().toISOString();
    const nextBets: TicketBet[] = bets.map((b) =>
      b.status === 'Voided'
        ? b
        : {
            ...b,
            status: 'Voided' as const,
            prizeWon: 0,
            voidedAt,
            voidedBy: 'Admin' as const,
          },
    );
    const updatedTicket: Ticket = {
      ...target,
      bets: nextBets,
      amount: 0,
      totalAmount: 0,
      status: 'Voided',
      prizeWon: 0,
      voidedAt,
      voidedBy: 'Admin',
    };

    if (target.docId) {
      try {
        await updateDoc(doc(db, 'tickets', target.docId), {
          bets: nextBets.map(cleanBetForFirestore),
          status: 'Voided',
          amount: 0,
          totalAmount: 0,
          prizeWon: 0,
          voidedAt,
          voidedBy: 'Admin',
        });
      } catch (err) {
        console.warn('Firestore void ticket rejected:', err);
        return {
          ok: false,
          error: getFirestoreWriteErrorMessage(err, 'void this ticket'),
        };
      }
    }

    appendAudit(
      'TICKET_VOID',
      `Voided entire ticket ${target.id} (${formatMoney(target.amount)}) as ${actor}.`,
    );

    return { ok: true, ticket: updatedTicket };
  }

  async function handleDeleteTicket(
    ticketId: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isFirebaseAdminConnected || !adminUnlocked) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const target = findTicketByKey(tickets, ticketId);
    if (!target) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (!target.docId) {
      return { ok: false, error: 'Ticket is not synced to Firestore yet.' };
    }
    try {
      await deleteDoc(doc(db, 'tickets', target.docId));
      removeSavedTicketDocId(target.docId);
      return { ok: true };
    } catch (err) {
      console.error('Failed to delete ticket in Firestore:', err);
      return { ok: false, error: 'Failed to delete ticket.' };
    }
  }

  function notifyCrossTabSync() {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('lotto-check-sync-v1');
        ch.postMessage({ type: 'sync', at: Date.now() });
        ch.close();
      }
    } catch {
      // Ignore BroadcastChannel restriction errors.
    }
  }

  function buildFirestoreTicketResultPayload(upd: Ticket): Record<string, unknown> {
    const hasExactWin = upd.bets.some(
      (b) => b.status === 'WINNING' && b.winType === 'WINNER-EXACT',
    );
    const hasLast2Win = upd.bets.some(
      (b) => b.status === 'WINNING' && b.winType === 'WINNER-LAST2',
    );
    return {
      bets: upd.bets.map(cleanBetForFirestore),
      status: upd.status,
      amount: upd.amount,
      totalAmount: upd.amount,
      prizeWon: upd.prizeWon,
      winType: hasExactWin ? 'WINNER-EXACT' : hasLast2Win ? 'WINNER-LAST2' : null,
      date: normalizeDrawDate(upd.date, upd.drawAt ?? upd.createdAt),
      drawDate: normalizeDrawDate(upd.date, upd.drawAt ?? upd.createdAt),
      ...(upd.drawTime
        ? {
            drawTime: normalizeDrawTime(upd.drawTime, upd.drawAt) ?? upd.drawTime,
            draw: normalizeDrawTime(upd.drawTime, upd.drawAt) ?? upd.drawTime,
            drawSlot: normalizeDrawTime(upd.drawTime, upd.drawAt) ?? upd.drawTime,
          }
        : {}),
      checkedAt: new Date().toISOString(),
    };
  }

  async function syncTicketsToFirestore(toSync: Ticket[]): Promise<{
    updatedCount: number;
    failedCount: number;
    errorMessage?: string;
  }> {
    const withDocId = toSync.filter((t) => Boolean(t.docId));
    if (withDocId.length === 0) {
      return { updatedCount: 0, failedCount: 0 };
    }
    const settled = await Promise.allSettled(
      withDocId.map((upd) =>
        updateDoc(
          doc(db, 'tickets', upd.docId!),
          buildFirestoreTicketResultPayload(upd),
        ),
      ),
    );
    let updatedCount = 0;
    let failedCount = 0;
    let firstError = '';
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        updatedCount += 1;
      } else {
        failedCount += 1;
        if (!firstError) {
          firstError =
            item.reason instanceof Error
              ? item.reason.message
              : String(item.reason ?? 'Firestore write failed.');
        }
        console.error('Failed to update draw result in Firestore:', item.reason);
      }
    }
    return {
      updatedCount,
      failedCount,
      ...(firstError ? { errorMessage: firstError } : {}),
    };
  }

  function summarizeSlotTickets(
    list: Ticket[],
    drawDate: string,
    drawTime: DrawTime,
  ): {
    ticketsCheckedCount: number;
    winnersCount: number;
    lostCount: number;
    exactWinnersCount: number;
    last2WinnersCount: number;
    stillPendingCount: number;
    totalEstimatedPayout: number;
  } {
    const targetDate = normalizeDrawDate(drawDate);
    const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
    let ticketsCheckedCount = 0;
    let winnersCount = 0;
    let lostCount = 0;
    let exactWinnersCount = 0;
    let last2WinnersCount = 0;
    let stillPendingCount = 0;
    let totalEstimatedPayout = 0;

    for (const t of list) {
      if (normalizeTicketStatusValue(t.status) === 'Voided') continue;
      const tDate = normalizeDrawDate(t.date, t.drawAt ?? t.createdAt);
      if (tDate !== targetDate) continue;
      const tTime = normalizeDrawTime(t.drawTime, t.drawAt);
      if (tTime && tTime !== targetTime) continue;

      const bets = getTicketBets(t);
      const nonVoidBets = bets.filter(
        (b) => normalizeTicketStatusValue(b.status) !== 'Voided',
      );
      if (nonVoidBets.length === 0) continue;

      let ticketHadChecked = false;
      for (const b of nonVoidBets) {
        const s = normalizeTicketStatusValue(b.status);
        if (s === 'WINNING') {
          ticketHadChecked = true;
          winnersCount += 1;
          if (b.winType === 'WINNER-LAST2' || b.matchedTier === 'Last 2') {
            last2WinnersCount += 1;
          } else {
            exactWinnersCount += 1;
          }
          totalEstimatedPayout += Number(b.prizeWon) || 0;
        } else if (s === 'Losing') {
          ticketHadChecked = true;
          lostCount += 1;
        } else if (isUncheckedTicketStatus(s)) {
          stillPendingCount += 1;
        }
      }
      if (ticketHadChecked) {
        ticketsCheckedCount += 1;
      }
    }

    return {
      ticketsCheckedCount,
      winnersCount,
      lostCount,
      exactWinnersCount,
      last2WinnersCount,
      stillPendingCount,
      totalEstimatedPayout: Math.round(totalEstimatedPayout * 100) / 100,
    };
  }

  async function applyDrawSaves(
    entries: {
      drawDate: string;
      drawTime: DrawTime;
      drawGame: DrawGame;
      winningNumber: string;
    }[],
    nextRates: PrizeRates,
  ): Promise<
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
  > {
    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    if (entries.length === 0) {
      return { ok: false, error: 'Please enter at least one winning number.' };
    }

    const rateEntries: [keyof PrizeRates, string][] = [
      ['last2', 'Last 2'],
      ['3D', '3D'],
      ['4D', '4D'],
      ['6D', '6D'],
    ];
    for (const [key, label] of rateEntries) {
      const val = nextRates[key];
      if (!Number.isFinite(val) || val < 1) {
        return {
          ok: false,
          error: `Prize rate for ${label} must start from 1 or higher.`,
        };
      }
    }

    const normalizedEntries = entries.map((e) => ({
      ...e,
      drawDate: normalizeDrawDate(e.drawDate),
      drawTime: normalizeDrawTime(e.drawTime) ?? e.drawTime,
      winningNumber: normalizeChosenNumber(e.winningNumber),
    }));

    for (const entry of normalizedEntries) {
      if (!entry.drawDate) {
        return { ok: false, error: 'Please select a Draw Date.' };
      }
      const scheduledGames = getScheduledGames(entry.drawDate, entry.drawTime);
      if (!scheduledGames.includes(entry.drawGame)) {
        return {
          ok: false,
          error: `${entry.drawGame} is not scheduled for ${entry.drawDate} ${entry.drawTime}. Allowed: ${scheduledGames.join(' + ')}.`,
        };
      }
      const requiredLen = getRequiredDigitsForGame(entry.drawGame);
      if (
        entry.winningNumber.length !== requiredLen ||
        !/^\d+$/.test(entry.winningNumber)
      ) {
        return {
          ok: false,
          error: `Winning Number for ${entry.drawGame} must be exactly ${requiredLen} digits.`,
        };
      }
    }

    let workingTickets = tickets;
    let workingDraws = draws;
    const changedByKey = new Map<string, Ticket>();
    const results: {
      draw: DrawResult;
      checkedCount: number;
      winnersCount: number;
      lostCount: number;
      exactWinnersCount: number;
      last2WinnersCount: number;
      totalEstimatedPayout: number;
      corrected: boolean;
      previousWinningNumber?: string;
    }[] = [];

    const nowIso = new Date().toISOString();

    for (const entry of normalizedEntries) {
      const governsLast2 = isLast2GoverningDraw(
        entry.drawDate,
        entry.drawTime,
        entry.drawGame,
      );
      const existingDraw = workingDraws.find(
        (d) =>
          !d.isManualHistory &&
          normalizeDrawDate(d.drawDate) === entry.drawDate &&
          normalizeDrawTime(d.drawTime) === entry.drawTime &&
          d.drawGame === entry.drawGame,
      );

      const placeholderDraw: DrawResult = {
        id: existingDraw ? existingDraw.id : generateUniqueId('DRW'),
        drawDate: entry.drawDate,
        drawTime: entry.drawTime,
        drawGame: entry.drawGame,
        winningNumber: entry.winningNumber,
        prizeAmount: nextRates[entry.drawGame],
        prizeRates: { ...nextRates },
        governsLast2,
        winnersCount: 0,
        exactWinnersCount: 0,
        last2WinnersCount: 0,
        checkedCount: 0,
        totalEstimatedPayout: 0,
        savedAt: nowIso,
        ...(existingDraw ? { updatedAt: nowIso } : {}),
      };

      const nextDrawsDraft = existingDraw
        ? workingDraws.map((d) => (d.id === existingDraw.id ? placeholderDraw : d))
        : [placeholderDraw, ...workingDraws];

      const evalResult = evaluateTicketsForDrawResult({
        tickets: workingTickets,
        drawDate: entry.drawDate,
        drawTime: entry.drawTime,
        drawGame: entry.drawGame,
        winningNumber: entry.winningNumber,
        prizeRates: nextRates,
        allDrawsAfterSave: nextDrawsDraft,
        recheckSettled: true,
      });

      workingTickets = evalResult.updatedTickets;
      for (const upd of evalResult.changedTickets) {
        changedByKey.set(getTicketKey(upd), upd);
      }

      const savedDraw: DrawResult = {
        ...placeholderDraw,
        winnersCount: evalResult.winnersCount,
        exactWinnersCount: evalResult.exactWinnersCount,
        last2WinnersCount: evalResult.last2WinnersCount,
        checkedCount: evalResult.checkedCount,
        totalEstimatedPayout: evalResult.totalEstimatedPayout,
      };

      workingDraws = existingDraw
        ? workingDraws.map((d) => (d.id === existingDraw.id ? savedDraw : d))
        : [savedDraw, ...workingDraws];

      results.push({
        draw: savedDraw,
        checkedCount: evalResult.checkedCount,
        winnersCount: evalResult.winnersCount,
        lostCount: evalResult.lostCount,
        exactWinnersCount: evalResult.exactWinnersCount,
        last2WinnersCount: evalResult.last2WinnersCount,
        totalEstimatedPayout: evalResult.totalEstimatedPayout,
        corrected: Boolean(existingDraw),
        previousWinningNumber: existingDraw?.winningNumber,
      });
    }

    const first = normalizedEntries[0];
    // Always re-run ALL saved results for this slot so companion games / legacy Active tickets
    // are guaranteed settled together.
    const allSlotDraws = workingDraws
      .filter(
        (d) =>
          !d.isManualHistory &&
          normalizeDrawDate(d.drawDate) === first.drawDate &&
          normalizeDrawTime(d.drawTime) === first.drawTime &&
          d.drawGame,
      )
      .sort((a, b) => (a.drawGame === '3D' ? -1 : b.drawGame === '3D' ? 1 : 0));

    for (const slotDraw of allSlotDraws) {
      if (!slotDraw.drawGame) continue;
      const recheck = evaluateTicketsForDrawResult({
        tickets: workingTickets,
        drawDate: first.drawDate,
        drawTime: first.drawTime,
        drawGame: slotDraw.drawGame,
        winningNumber: slotDraw.winningNumber,
        prizeRates: nextRates,
        allDrawsAfterSave: workingDraws,
        recheckSettled: true,
      });
      workingTickets = recheck.updatedTickets;
      for (const upd of recheck.changedTickets) {
        changedByKey.set(getTicketKey(upd), upd);
      }
    }

    // Update local state IMMEDIATELY so settled tickets never stay Active/Pending.
    setTickets(workingTickets);
    setPrizeRates({ ...nextRates });
    savePrizeRates(nextRates);
    setDraws(workingDraws);
    saveDraws(workingDraws);

    // Await Firestore writes so status updates are confirmed in Firestore and errors surface clearly.
    const syncRes = await syncTicketsToFirestore(Array.from(changedByKey.values()));
    notifyCrossTabSync();

    const slotSummary = summarizeSlotTickets(
      workingTickets,
      first.drawDate,
      first.drawTime,
    );
    const noMatchWarning =
      slotSummary.winnersCount + slotSummary.lostCount === 0
        ? diagnoseSlotNoMatch(workingTickets, first.drawDate, first.drawTime)
        : undefined;

    for (const r of results) {
      const last2Note = r.draw.governsLast2
        ? ` (Last2 ${r.draw.winningNumber.slice(-2)})`
        : ' (Exact only · Last2 from other draw)';
      if (r.corrected) {
        appendAudit(
          'DRAW_SAVE',
          `Corrected ${r.draw.drawGame} result for ${r.draw.drawDate} ${r.draw.drawTime}: ${r.previousWinningNumber} → ${r.draw.winningNumber}${last2Note}. Checked ${r.checkedCount} bets: ${r.winnersCount} winners, ${r.lostCount} lost, payout ${formatMoney(r.totalEstimatedPayout)}.`,
        );
      } else {
        appendAudit(
          'DRAW_SAVE',
          `Saved ${r.draw.drawGame} result ${r.draw.winningNumber}${last2Note} for ${r.draw.drawDate} ${r.draw.drawTime}: ${r.winnersCount} winners, ${r.lostCount} lost (${r.checkedCount} checked), payout ${formatMoney(r.totalEstimatedPayout)}.`,
        );
      }
    }

    const scheduled = getScheduledGames(first.drawDate, first.drawTime);
    const savedGames = new Set(allSlotDraws.map((d) => d.drawGame as DrawGame));
    const missingGames = scheduled.filter((g) => !savedGames.has(g));

    return {
      ok: true,
      results,
      missingGames,
      slotComplete: missingGames.length === 0,
      slotSummary,
      firestoreUpdatedCount: syncRes.updatedCount,
      firestoreFailedCount: syncRes.failedCount,
      ...(syncRes.errorMessage ? { firestoreErrorMessage: syncRes.errorMessage } : {}),
      ...(noMatchWarning ? { noMatchWarning } : {}),
    };
  }

  async function handleSaveDrawResult(input: {
    drawDate: string;
    drawTime: DrawTime;
    drawGame: DrawGame;
    winningNumber: string;
    prizeRates: PrizeRates;
  }): Promise<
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
  > {
    const res = await applyDrawSaves(
      [
        {
          drawDate: input.drawDate,
          drawTime: input.drawTime,
          drawGame: input.drawGame,
          winningNumber: input.winningNumber,
        },
      ],
      input.prizeRates,
    );
    if (!res.ok) return res;
    const item = res.results[0];
    return {
      ok: true,
      draw: item.draw,
      checkedCount: item.checkedCount,
      winnersCount: item.winnersCount,
      lostCount: item.lostCount,
      exactWinnersCount: item.exactWinnersCount,
      last2WinnersCount: item.last2WinnersCount,
      totalEstimatedPayout: item.totalEstimatedPayout,
      corrected: item.corrected,
      previousWinningNumber: item.previousWinningNumber,
      missingGames: res.missingGames,
      slotComplete: res.slotComplete,
      ticketsCheckedCount: res.slotSummary.ticketsCheckedCount,
      stillPendingCount: res.slotSummary.stillPendingCount,
      firestoreUpdatedCount: res.firestoreUpdatedCount,
      firestoreFailedCount: res.firestoreFailedCount,
      ...(res.firestoreErrorMessage
        ? { firestoreErrorMessage: res.firestoreErrorMessage }
        : {}),
      ...(res.noMatchWarning ? { noMatchWarning: res.noMatchWarning } : {}),
    };
  }

  async function handleSaveDrawResults(input: {
    drawDate: string;
    drawTime: DrawTime;
    results: { drawGame: DrawGame; winningNumber: string }[];
    prizeRates: PrizeRates;
  }): Promise<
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
  > {
    return applyDrawSaves(
      input.results.map((r) => ({
        drawDate: input.drawDate,
        drawTime: input.drawTime,
        drawGame: r.drawGame,
        winningNumber: r.winningNumber,
      })),
      input.prizeRates,
    );
  }

  async function handleRecheckDraw(
    drawDate: string,
    drawTime: DrawTime,
    overrideRates?: PrizeRates,
  ): Promise<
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
  > {
    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const targetDate = normalizeDrawDate(drawDate);
    const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
    const slotDraws = draws
      .filter(
        (d) =>
          !d.isManualHistory &&
          normalizeDrawDate(d.drawDate) === targetDate &&
          normalizeDrawTime(d.drawTime) === targetTime &&
          d.drawGame,
      )
      .sort((a, b) => (a.drawGame === '3D' ? -1 : b.drawGame === '3D' ? 1 : 0));

    if (slotDraws.length === 0) {
      return {
        ok: false,
        error: `No saved draw result found for ${targetDate} ${targetTime}. Enter and save the winning number first.`,
      };
    }

    const activeRates = overrideRates ?? prizeRates;
    let workingTickets = tickets;
    const syncMap = new Map<string, Ticket>();

    for (const d of slotDraws) {
      if (!d.drawGame) continue;
      const res = evaluateTicketsForDrawResult({
        tickets: workingTickets,
        drawDate: targetDate,
        drawTime: targetTime,
        drawGame: d.drawGame,
        winningNumber: d.winningNumber,
        prizeRates: activeRates,
        allDrawsAfterSave: draws,
        recheckSettled: true,
      });
      workingTickets = res.updatedTickets;
      for (const upd of res.changedTickets) {
        syncMap.set(getTicketKey(upd), upd);
      }
    }

    // Force-sync ALL settled tickets in this slot that have a docId, in case a legacy Firestore
    // document had stale top-level status='Active' while its bet array was already evaluated.
    for (const t of workingTickets) {
      if (!t.docId) continue;
      if (normalizeTicketStatusValue(t.status) === 'Voided') continue;
      const tDate = normalizeDrawDate(t.date, t.drawAt ?? t.createdAt);
      const tTime = normalizeDrawTime(t.drawTime, t.drawAt);
      if (tDate !== targetDate) continue;
      if (tTime && tTime !== targetTime) continue;
      syncMap.set(getTicketKey(t), t);
    }

    setTickets(workingTickets);
    const syncRes = await syncTicketsToFirestore(Array.from(syncMap.values()));

    // Update draw summary counts so Recent Saved Draws stays accurate too
    const nextDraws = draws.map((d) => {
      if (
        d.isManualHistory ||
        normalizeDrawDate(d.drawDate) !== targetDate ||
        normalizeDrawTime(d.drawTime) !== targetTime ||
        !d.drawGame
      ) {
        return d;
      }
      const ev = evaluateTicketsForDrawResult({
        tickets: workingTickets,
        drawDate: targetDate,
        drawTime: targetTime,
        drawGame: d.drawGame,
        winningNumber: d.winningNumber,
        prizeRates: activeRates,
        allDrawsAfterSave: draws,
        recheckSettled: true,
      });
      return {
        ...d,
        checkedCount: ev.checkedCount,
        winnersCount: ev.winnersCount,
        exactWinnersCount: ev.exactWinnersCount,
        last2WinnersCount: ev.last2WinnersCount,
        totalEstimatedPayout: ev.totalEstimatedPayout,
      };
    });
    setDraws(nextDraws);
    saveDraws(nextDraws);
    notifyCrossTabSync();

    const summary = summarizeSlotTickets(workingTickets, targetDate, targetTime);
    const scheduled = getScheduledGames(targetDate, targetTime);
    const savedGames = new Set(slotDraws.map((d) => d.drawGame as DrawGame));
    const missingGames = scheduled.filter((g) => !savedGames.has(g));
    const noMatchWarning =
      summary.winnersCount + summary.lostCount === 0
        ? diagnoseSlotNoMatch(workingTickets, targetDate, targetTime)
        : undefined;

    appendAudit(
      'DRAW_SAVE',
      `Rechecked ${targetDate} ${targetTime}: ${summary.ticketsCheckedCount} tickets checked, ${summary.winnersCount} winners, ${summary.lostCount} lost (${syncRes.updatedCount} Firestore updated${syncRes.failedCount > 0 ? `, ${syncRes.failedCount} failed` : ''}).`,
    );

    return {
      ok: true,
      ticketsCheckedCount: summary.ticketsCheckedCount,
      betsCheckedCount: summary.winnersCount + summary.lostCount,
      winnersCount: summary.winnersCount,
      lostCount: summary.lostCount,
      stillPendingCount: summary.stillPendingCount,
      exactWinnersCount: summary.exactWinnersCount,
      last2WinnersCount: summary.last2WinnersCount,
      totalEstimatedPayout: summary.totalEstimatedPayout,
      missingGames,
      firestoreUpdatedCount: syncRes.updatedCount,
      firestoreFailedCount: syncRes.failedCount,
      ...(syncRes.errorMessage ? { firestoreErrorMessage: syncRes.errorMessage } : {}),
      ...(noMatchWarning ? { noMatchWarning } : {}),
    };
  }

  function handleDeleteDrawResult(
    drawId: string,
  ):
    | { ok: true; deletedDraw: DrawResult; resetBetCount: number }
    | { ok: false; error: string } {
    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const target = draws.find((d) => d.id === drawId && !d.isManualHistory);
    if (!target || !target.drawTime) {
      return { ok: false, error: 'Saved draw result not found.' };
    }

    const resetResult = resetTicketsForDeletedDraw(
      tickets,
      target.drawDate,
      target.drawTime,
      target.drawGame,
    );
    setTickets(resetResult.updatedTickets);

    for (const upd of resetResult.changedTickets) {
      if (!upd.docId) continue;
      void updateDoc(doc(db, 'tickets', upd.docId), {
        bets: upd.bets.map(cleanBetForFirestore),
        status: upd.status,
        amount: upd.amount,
        totalAmount: upd.amount,
        prizeWon: upd.prizeWon,
      }).catch((err) => {
        console.error('Failed to reset ticket in Firestore after draw delete:', err);
      });
    }

    const nextDraws = draws.filter((d) => d.id !== drawId);
    setDraws(nextDraws);
    saveDraws(nextDraws);
    notifyCrossTabSync();

    appendAudit(
      'DRAW_DELETE',
      `Deleted ${target.drawGame ?? 'Draw'} result ${target.winningNumber} for ${target.drawDate} ${target.drawTime}. Reset ${resetResult.resetBetCount} bets back to PENDING.`,
    );

    return {
      ok: true,
      deletedDraw: target,
      resetBetCount: resetResult.resetBetCount,
    };
  }

  function handleAddPastDrawResult(input: {
    drawGame: DrawGame;
    drawDate: string;
    winningNumber: string;
    prizeAmount: number;
    winnersCount: number;
  }): { ok: true; draw: DrawResult } | { ok: false; error: string } {
    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    if (!input.drawDate) {
      return { ok: false, error: 'Please select a Draw Date.' };
    }
    const reqDigits = getRequiredDigitsForGame(input.drawGame);
    if (
      input.winningNumber.length !== reqDigits ||
      !/^\d+$/.test(input.winningNumber)
    ) {
      return {
        ok: false,
        error: `Winning Number for ${input.drawGame} must be exactly ${reqDigits} digits.`,
      };
    }
    if (!Number.isFinite(input.prizeAmount) || input.prizeAmount < 0) {
      return { ok: false, error: 'Prize Amount must be 0 or higher.' };
    }
    if (!Number.isInteger(input.winnersCount) || input.winnersCount < 0) {
      return {
        ok: false,
        error: 'Number of Winners must be a whole number (0 or higher).',
      };
    }

    const newDraw: DrawResult = {
      id: generateUniqueId('HIST'),
      drawDate: input.drawDate,
      drawGame: input.drawGame,
      winningNumber: input.winningNumber,
      prizeAmount: input.prizeAmount,
      winnersCount: input.winnersCount,
      checkedCount: 0,
      isManualHistory: true,
      savedAt: new Date().toISOString(),
    };

    const nextDraws = [newDraw, ...draws];
    setDraws(nextDraws);
    saveDraws(nextDraws);

    if (autoSync && sheetsToken && spreadsheetId) {
      void runSheetsSync(tickets, nextDraws);
    }

    return { ok: true, draw: newDraw };
  }

  function handleSavePrizeRates(
    next: PrizeRates,
  ): { ok: true } | { ok: false; error: string } {
    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const rateEntries: [keyof PrizeRates, string][] = [
      ['last2', 'Last 2'],
      ['3D', '3D'],
      ['4D', '4D'],
      ['6D', '6D'],
    ];
    for (const [key, label] of rateEntries) {
      if (!Number.isFinite(next[key]) || next[key] < 1) {
        return {
          ok: false,
          error: `Prize rate for ${label} must start from 1 or higher.`,
        };
      }
    }
    setPrizeRates({ ...next });
    savePrizeRates(next);
    return { ok: true };
  }

  function handlePayWinner(
    ticketId: string,
  ): { ok: true; payout: PayoutRecord } | { ok: false; error: string } {
    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const target = findTicketByKey(tickets, ticketId);
    if (!target) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (target.status !== 'WINNING') {
      return { ok: false, error: 'Only WINNING tickets can be paid.' };
    }
    if (target.paid || payouts.some((p) => p.ticketId === target.id)) {
      return { ok: false, error: 'This ticket has already been paid.' };
    }

    const winningNumbers = getTicketBets(target)
      .filter((b) => b.status === 'WINNING')
      .map((b) => b.chosenNumber);

    const today = getTodayLocalDate();
    const paidAtIso = new Date().toISOString();
    const newPayout: PayoutRecord = {
      id: generateUniqueId('PAY'),
      ticketId: target.id,
      winnerName: target.buyerName,
      chosenNumber:
        winningNumbers.length > 0
          ? winningNumbers.join(', ')
          : target.chosenNumber,
      amountPaid: target.prizeWon,
      datePaid: today,
      createdAt: paidAtIso,
      agentCode: target.agentCode || agentProfile?.agentCode || '',
      agentName: target.agentName || agentProfile?.fullName || '',
    };

    // Update local tickets immediately so unpaid winning total drops right away
    // and the ticket cannot be paid twice.
    const targetKey = getTicketKey(target);
    setTickets((prev) =>
      prev.map((t) =>
        getTicketKey(t) === targetKey
          ? { ...t, paid: true, paidAt: paidAtIso }
          : t,
      ),
    );

    if (target.docId) {
      void updateDoc(doc(db, 'tickets', target.docId), {
        paid: true,
        paidAt: paidAtIso,
      }).catch((err) => {
        console.error('Failed to update payout in Firestore:', err);
      });
    }

    const nextPayouts = [newPayout, ...payouts];
    setPayouts(nextPayouts);
    savePayouts(nextPayouts);

    appendAudit(
      'PAYOUT',
      `Marked ticket ${target.id} PAID (${formatMoney(target.prizeWon)}) to ${target.buyerName} · Method: Agent cash payout · Paid by: ${activeSession?.username ?? 'system'} · Agent: ${newPayout.agentName || newPayout.agentCode || 'N/A'} · Time: ${paidAtIso}.`,
      { targetUsername: newPayout.agentCode || undefined },
    );

    return { ok: true, payout: newPayout };
  }

  function archiveDayToHistory(
    targetDate: string,
    isAutoClosed: boolean,
  ): DayCloseRecord {
    const activeDayTickets = tickets.filter(
      (t) => t.date === targetDate && t.status !== 'Voided',
    );
    const totalSales = activeDayTickets.reduce((sum, t) => sum + t.amount, 0);
    const totalPayouts = payouts
      .filter((p) => p.datePaid === targetDate)
      .reduce((sum, p) => sum + p.amountPaid, 0);
    const winnerCount = activeDayTickets.filter(
      (t) => t.status === 'WINNING',
    ).length;
    const closedAt = new Date().toISOString();

    const record: DayCloseRecord = {
      id: generateUniqueId('CLS'),
      date: targetDate,
      totalSales,
      totalPayouts,
      profit: totalSales - totalPayouts,
      ticketCount: activeDayTickets.length,
      winnerCount,
      closedAt,
      agentCode: agentProfile?.agentCode ?? '',
      agentName: agentProfile?.fullName ?? '',
    };

    // Archive per-agent summary to agentDailyHistory WITHOUT resetting remainingBalance
    // so unpaid/unremitted balances automatically carry forward to the next day opening.
    // Save strict per-user daily computation snapshot (never mixes users together; preserves Lea!)
    const perUserRows = computePerUserDailyList({
      dateStr: targetDate,
      appUsers,
      tickets,
      dailyHistory: agentDailyHistory,
      adminTransfers,
    });

    const nextHistory = [...agentDailyHistory];
    for (const u of perUserRows) {
      const hasActivity =
        u.grossSales > 0 ||
        u.previousCarryover > 0 ||
        u.totalPayout > 0 ||
        u.adminAddedAmount > 0 ||
        u.carryoverToNextDay > 0;
      if (!hasActivity) continue;

      const agentCode = u.username.toUpperCase();
      const agentKey = getAgentKey(agentCode, u.displayName);
      const entry: AgentDailyHistoryRecord = {
        id: generateUniqueId('ADH'),
        date: targetDate,
        agentKey,
        agentCode,
        agentName: u.displayName,
        grossSales: u.grossSales,
        commission: u.commission,
        netRemit: u.netSales,
        payoutsPaid: u.totalPayout,
        unpaidPayouts: 0,
        previousBalance: u.previousCarryover,
        balanceAfterPayout: roundMoney(u.totalPool - u.totalPayout),
        adminTransferred: u.adminAddedAmount,
        agentToRemit: u.carryoverToNextDay,
        adminToTransferPending: u.shortfall,
        remitted: 0,
        remainingBalance: u.carryoverToNextDay,
        openingVerified: true,
        ticketCount: u.ticketCount,
        byDraw: {
          '2PM': { grossSales: 0, commission: 0, netRemit: 0, ticketCount: 0 },
          '5PM': { grossSales: 0, commission: 0, netRemit: 0, ticketCount: 0 },
          '9PM': { grossSales: 0, commission: 0, netRemit: 0, ticketCount: 0 },
        },
        closedAt,
        isAutoClosed,
        previousCarryover: u.previousCarryover,
        totalPool: u.totalPool,
        totalPayout: u.totalPayout,
        adminAddedAmount: u.adminAddedAmount,
        shortfall: u.shortfall,
        carryoverToNextDay: u.carryoverToNextDay,
      };
      const existingIdx = nextHistory.findIndex(
        (h) =>
          h.date === targetDate &&
          (normalizeUsername(h.agentCode ?? '') === u.username ||
            normalizeUsername(h.agentName ?? '') === normalizeUsername(u.displayName)),
      );
      if (existingIdx >= 0) {
        nextHistory[existingIdx] = entry;
      } else {
        nextHistory.unshift(entry);
      }
    }

    setAgentDailyHistory(nextHistory);
    saveAgentDailyHistory(nextHistory);

    const nextCloses = [record, ...dayCloses];
    setDayCloses(nextCloses);
    saveDayCloses(nextCloses);

    if (targetDate >= lastAutoCloseDate) {
      setLastAutoCloseDate(targetDate);
      saveLastAutoCloseDate(targetDate);
    }

    notifyCrossTabSync();
    return record;
  }

  function handleCloseSpecificDate(dateStr: string): DayCloseRecord {
    const rec = archiveDayToHistory(dateStr, false);
    if (!closedDates.includes(dateStr)) {
      const next = [dateStr, ...closedDates].sort((a, b) => b.localeCompare(a));
      setClosedDates(next);
      saveClosedDates(next);
    }
    notifyCrossTabSync();
    return rec;
  }

  function handleReopenDate(dateStr: string): void {
    const next = closedDates.filter((d) => d !== dateStr);
    setClosedDates(next);
    saveClosedDates(next);
    notifyCrossTabSync();
  }

  function handleCloseNumber(input: {
    game: ClosedNumberGame;
    number: string;
    drawTime: 'ALL' | DrawTime;
  }): { ok: true; record: ClosedNumberRecord } | { ok: false; error: string } {
    const cleanNum = input.number.replace(/\D/g, '');
    const reqLen = input.game === 'Last 2' ? 2 : getRequiredDigitsForGame(input.game as DrawGame);
    if (cleanNum.length !== reqLen) {
      return { ok: false, error: `${input.game} number must be exactly ${reqLen} digits.` };
    }
    const exists = closedNumbers.some(
      (r) => r.game === input.game && r.number === cleanNum && r.drawTime === input.drawTime,
    );
    if (exists) {
      return { ok: false, error: `${input.game} ${cleanNum} is already closed for that draw.` };
    }
    const record: ClosedNumberRecord = {
      id: generateUniqueId('CLN'),
      game: input.game,
      number: cleanNum,
      drawTime: input.drawTime,
      closedAt: new Date().toISOString(),
    };
    const next = [record, ...closedNumbers];
    setClosedNumbers(next);
    saveClosedNumbers(next);
    notifyCrossTabSync();
    return { ok: true, record };
  }

  function handleReopenNumber(id: string): void {
    const next = closedNumbers.filter((r) => r.id !== id);
    setClosedNumbers(next);
    saveClosedNumbers(next);
    notifyCrossTabSync();
  }

  function handleRecordAdminAddedAmount(input: {
    userKey: string;
    username: string;
    displayName: string;
    date: string;
    drawTime: DrawTime;
    amount: number;
    note?: string;
  }): { ok: true; record: AdminTransferRecord } | { ok: false; error: string } {
    const amt = roundMoney(input.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { ok: false, error: 'Amount must be greater than 0.' };
    }
    const agentCode = input.username.toUpperCase();
    const record: AdminTransferRecord = {
      id: generateUniqueId('ADD'),
      date: input.date || getTodayLocalDate(),
      agentKey: getAgentKey(agentCode, input.displayName),
      agentCode,
      agentName: input.displayName,
      amount: amt,
      method: 'Cash',
      transferredAt: new Date().toISOString(),
      note: input.note ? `${input.drawTime} · ${input.note}` : `Draw ${input.drawTime}`,
      recordedBy: activeSession?.username ?? (adminUser?.email || 'admin'),
      createdAt: new Date().toISOString(),
    };
    const next = [record, ...adminTransfers];
    setAdminTransfers(next);
    saveAdminTransfers(next);
    notifyCrossTabSync();
    return { ok: true, record };
  }

  function handleCloseDay(): DayCloseRecord {
    return handleCloseSpecificDate(getTodayLocalDate());
  }

  function handleVerifyOpening(agent: {
    agentKey: string;
    agentCode: string;
    agentName: string;
    openingBalance: number;
  }): { ok: true } | { ok: false; error: string } {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const today = getTodayLocalDate();
    if (!agent.agentKey) {
      return { ok: false, error: 'Invalid agent selected.' };
    }
    const existing = openingVerifications.find(
      (v) => v.date === today && v.agentKey === agent.agentKey,
    );
    if (existing) {
      return { ok: true };
    }
    const entry: AgentOpeningVerification = {
      date: today,
      agentKey: agent.agentKey,
      agentCode: agent.agentCode,
      agentName: agent.agentName,
      openingBalance: roundMoney(agent.openingBalance),
      verifiedAt: new Date().toISOString(),
    };
    const next = [entry, ...openingVerifications];
    setOpeningVerifications(next);
    saveOpeningVerifications(next);
    appendAudit(
      'OPENING_VERIFY',
      `Verified opening balance (${formatMoney(agent.openingBalance)}) for ${agent.agentName}.`,
      { targetUsername: agent.agentCode },
    );
    return { ok: true };
  }

  function handleRecordRemittance(input: {
    agentKey: string;
    agentCode: string;
    agentName: string;
    amount: number;
    note?: string;
  }): { ok: true; record: AgentRemittanceRecord } | { ok: false; error: string } {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const amt = roundMoney(input.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { ok: false, error: 'Remittance amount must be greater than 0.' };
    }
    const record: AgentRemittanceRecord = {
      id: generateUniqueId('RMT'),
      date: getTodayLocalDate(),
      agentKey: input.agentKey,
      agentCode: input.agentCode,
      agentName: input.agentName,
      amount: amt,
      ...(input.note ? { note: input.note } : {}),
      createdAt: new Date().toISOString(),
    };
    const next = [record, ...agentRemittances];
    setAgentRemittances(next);
    saveAgentRemittances(next);
    appendAudit(
      'REMITTANCE',
      `Recorded remittance of ${formatMoney(amt)} for ${input.agentName}.`,
      { targetUsername: input.agentCode },
    );
    return { ok: true, record };
  }

  function handleRecordAdminTransfer(input: {
    agentKey: string;
    agentCode: string;
    agentName: string;
    amount: number;
    method: AdminTransferMethod;
    referenceNumber?: string;
    transferredAt: string;
    date: string;
    note?: string;
  }): { ok: true; record: AdminTransferRecord } | { ok: false; error: string } {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const amt = roundMoney(input.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { ok: false, error: 'Transfer amount must be greater than 0.' };
    }
    const recordedBy = activeSession?.username ?? (adminUser?.email || 'admin');
    const record: AdminTransferRecord = {
      id: generateUniqueId('TRF'),
      date: input.date || getTodayLocalDate(),
      agentKey: input.agentKey,
      agentCode: input.agentCode,
      agentName: input.agentName,
      amount: amt,
      method: input.method,
      ...(input.referenceNumber ? { referenceNumber: input.referenceNumber } : {}),
      transferredAt: input.transferredAt || new Date().toISOString(),
      ...(input.note ? { note: input.note } : {}),
      recordedBy,
      createdAt: new Date().toISOString(),
    };
    const next = [record, ...adminTransfers];
    setAdminTransfers(next);
    saveAdminTransfers(next);
    appendAudit(
      'ADMIN_TRANSFER',
      `Admin transfer of ${formatMoney(amt)} to ${input.agentName}${input.agentCode ? ` (${input.agentCode})` : ''} via ${input.method}${input.referenceNumber ? ` · Ref: ${input.referenceNumber}` : ''}${input.note ? ` · Note: ${input.note}` : ''} · By: ${recordedBy} · Time: ${record.transferredAt}.`,
      { targetUsername: input.agentCode || undefined },
    );
    return { ok: true, record };
  }

  // Auto End of Day at 11:59 PM PHT (and catch-up if opening app on a new date after unclosed prior day)
  useEffect(() => {
    const parts = getPhilippineParts(nowMs);
    const today = getTodayLocalDate(nowMs);

    if (parts.hour === 23 && parts.minute === 59 && lastAutoCloseDate !== today) {
      archiveDayToHistory(today, true);
      return;
    }

    const unclosedPriorDates = Array.from(
      new Set(
        tickets
          .filter(
            (t) =>
              t.date < today &&
              t.date > lastAutoCloseDate &&
              t.status !== 'Voided' &&
              !agentDailyHistory.some((h) => h.date === t.date),
          )
          .map((t) => t.date),
      ),
    ).sort();

    if (unclosedPriorDates.length > 0) {
      archiveDayToHistory(unclosedPriorDates[0], true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowMs, lastAutoCloseDate, tickets.length]);

  function handleSaveLimits(
    next: LimitSettings,
  ): { ok: true } | { ok: false; error: string } {
    if (!isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    if (!Number.isFinite(next.maxBetPerNumber) || next.maxBetPerNumber <= 0) {
      return { ok: false, error: 'Max Bet Per Number must be more than 0.' };
    }
    if (!Number.isFinite(next.dailyLimit) || next.dailyLimit <= 0) {
      return { ok: false, error: 'Daily Limit must be more than 0.' };
    }
    if (next.perGameMaxBet) {
      for (const k of ['3D', '4D', '6D', 'last2'] as BetLimitGameKey[]) {
        const val = next.perGameMaxBet[k];
        if (!Number.isFinite(val) || val <= 0) {
          return {
            ok: false,
            error: `${k === 'last2' ? 'Last 2' : k} Max Bet Per Number must be more than 0.`,
          };
        }
      }
    }
    setLimits(next);
    saveLimits(next);
    void setDoc(
      doc(db, 'settings', 'bet_limits'),
      {
        maxBetPerNumber: next.maxBetPerNumber,
        dailyLimit: next.dailyLimit,
        perGameMaxBet: next.perGameMaxBet ?? {
          '3D': next.maxBetPerNumber,
          '4D': next.maxBetPerNumber,
          '6D': next.maxBetPerNumber,
          last2: next.maxBetPerNumber,
        },
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => {
      // Saved locally; ignore cloud sync error if rules restrict settings writes
    });
    appendAudit(
      'TICKET_EDIT',
      `Updated limits: max ${formatMoney(next.maxBetPerNumber)}/number, daily ${formatMoney(next.dailyLimit)}.`,
    );
    return { ok: true };
  }

  async function handleAttemptAgentLogin(input: {
    agentCode: string;
    fullName: string;
  }): Promise<{ ok: true } | { ok: false; error: string }> {
    const normalizedCode = normalizeAgentCode(input.agentCode);
    const normalizedName = normalizeAgentName(input.fullName);

    let agentList = agents;
    if (sheetsToken && spreadsheetId) {
      try {
        const fetched = await fetchAgentsFromSheet(spreadsheetId, sheetsToken);
        agentList = fetched;
        setAgents(fetched);
        saveAgents(fetched);
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          setSheetsToken(null);
        }
        console.warn('Could not read Agents tab from Sheets:', err);
        if (agentList.length === 0) {
          return {
            ok: false,
            error:
              'Could not load Agents tab from Google Sheets. Connect Google Sheets or ask Admin to check.',
          };
        }
      }
    }

    const matched = agentList.find(
      (a) =>
        normalizeAgentCode(a.agentCode) === normalizedCode &&
        normalizeAgentName(a.fullName) === normalizedName,
    );

    if (!matched) {
      return {
        ok: false,
        error: 'Mali ang Code o Name. Tanungin si Admin.',
      };
    }

    if (matched.status === 'Inactive') {
      return {
        ok: false,
        error: 'Naka-deactivate ka na. Contact Admin.',
      };
    }

    const deviceId = getOrCreateDeviceId();
    const record: AgentLoginRecord = {
      id: generateUniqueId('LOG'),
      agentCode: matched.agentCode,
      fullName: matched.fullName,
      deviceId,
      registeredAt: new Date().toISOString(),
      syncedToSheets: false,
    };

    const nextLogins = [record, ...agentLogins];
    setAgentProfile(record);
    setAgentLogins(nextLogins);
    saveAgentProfile(record);
    saveAgentLogins(nextLogins);

    if (sheetsToken && spreadsheetId) {
      void appendAgentLoginToSheet(spreadsheetId, sheetsToken, record)
        .then(() => {
          const updated = nextLogins.map((l) =>
            l.id === record.id ? { ...l, syncedToSheets: true } : l,
          );
          setAgentLogins(updated);
          saveAgentLogins(updated);
        })
        .catch((err) => {
          if (err instanceof SheetsAuthError) {
            setSheetsToken(null);
          }
          console.warn('Could not append agent login to Sheets:', err);
        });
    }

    return { ok: true };
  }

  async function handleUsernamePinLogin(input: {
    username: string;
    pin: string;
  }): Promise<{ ok: true } | { ok: false; error: string }> {
    setLoginStatusBanner('');
    const normUser = normalizeUsername(input.username);
    const rawPin = input.pin.trim();
    const now = Date.now();

    let currentUsers = appUsers;
    if (currentUsers.length === 0) {
      const seed = await createSeedAdminUser();
      currentUsers = [seed];
      setAppUsers(currentUsers);
      saveAppUsers(currentUsers);
    }

    const user = currentUsers.find((u) => u.username === normUser);
    if (!user) {
      appendAudit('LOGIN_FAILED', `Failed login attempt for unknown username "${normUser}".`, {
        username: normUser || 'unknown',
        role: 'System',
      });
      return { ok: false, error: 'Access Denied. Wrong username or PIN.' };
    }

    if (user.status === 'Blocked') {
      appendAudit('LOGIN_BLOCKED', `Blocked user "${user.username}" tried to log in.`, {
        username: user.username,
        role: user.role,
      });
      return { ok: false, error: 'Access Denied. Your account is blocked.' };
    }

    if (user.lockedUntilMs > now) {
      const remaining = formatDurationShort(user.lockedUntilMs - now);
      appendAudit('LOGIN_LOCKED', `Locked user "${user.username}" tried to log in.`, {
        username: user.username,
        role: user.role,
      });
      return {
        ok: false,
        error: `Access Denied. Account locked for 10 minutes after 5 wrong PIN tries. Try again in ${remaining}.`,
      };
    }

    const ok = await verifyUserPin(user, rawPin);
    if (!ok) {
      const nextAttempts = (user.lockedUntilMs > 0 ? 0 : user.failedAttempts) + 1;
      const shouldLock = nextAttempts >= MAX_WRONG_PIN_ATTEMPTS;
      const lockedUntilMs = shouldLock ? now + LOCKOUT_DURATION_MS : 0;

      const updatedUsers = currentUsers.map((u) =>
        u.id === user.id
          ? {
              ...u,
              failedAttempts: shouldLock ? MAX_WRONG_PIN_ATTEMPTS : nextAttempts,
              lockedUntilMs,
              updatedAt: new Date().toISOString(),
            }
          : u,
      );
      setAppUsers(updatedUsers);
      saveAppUsers(updatedUsers);

      if (shouldLock) {
        appendAudit(
          'LOGIN_LOCKED',
          `Account "${user.username}" locked for 10 minutes after 5 wrong PIN tries.`,
          { username: user.username, role: user.role },
        );
        return {
          ok: false,
          error:
            'Access Denied. Too many wrong PIN tries (5/5). Account locked for 10 minutes.',
        };
      }

      appendAudit(
        'LOGIN_FAILED',
        `Wrong PIN for "${user.username}" (${nextAttempts}/${MAX_WRONG_PIN_ATTEMPTS}).`,
        { username: user.username, role: user.role },
      );
      return {
        ok: false,
        error: `Access Denied. Wrong username or PIN. (${MAX_WRONG_PIN_ATTEMPTS - nextAttempts} tries left)`,
      };
    }

    // Successful login: reset failed attempts & lockout
    const updatedUsers = currentUsers.map((u) =>
      u.id === user.id
        ? { ...u, failedAttempts: 0, lockedUntilMs: 0, updatedAt: new Date().toISOString() }
        : u,
    );
    setAppUsers(updatedUsers);
    saveAppUsers(updatedUsers);

    // Always clear any previous Admin PIN unlock, Firebase Admin session, Sheets token,
    // and cached Admin/ticket state BEFORE entering the new session (even if logging in as Admin again).
    clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
    setSheetsToken(null);
    setGoogleUser(null);
    setTickets([]);
    setAccessDeniedBanner('');
    setActiveTab('home');
    window.history.replaceState({ tab: 'home' }, '', '#home');

    const nowIso = new Date().toISOString();
    const session: ActiveUserSession = {
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      mustChangePin: user.mustChangePin,
      loggedInAt: nowIso,
      lastActivityMs: now,
    };
    setActiveSession(session);
    saveActiveUserSession(session);

    const deviceId = getOrCreateDeviceId();
    const profileRecord: AgentLoginRecord = {
      id: generateUniqueId('LOG'),
      agentCode: user.username.toUpperCase(),
      fullName: user.name,
      deviceId,
      registeredAt: nowIso,
      syncedToSheets: false,
    };
    setAgentProfile(profileRecord);
    saveAgentProfile(profileRecord);
    const nextLogins = [profileRecord, ...agentLogins];
    setAgentLogins(nextLogins);
    saveAgentLogins(nextLogins);

    appendAudit('LOGIN', `Logged in as ${user.role} (${user.name}).`, {
      username: user.username,
      role: user.role,
    });

    return { ok: true };
  }

  async function handleCompleteForcePinChange(
    newPin: string,
    confirmPin: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!activeSession) {
      return { ok: false, error: 'No active session.' };
    }
    const trimmed = newPin.trim();
    const trimmedConfirm = confirmPin.trim();
    if (trimmed.length < 4) {
      return { ok: false, error: 'New PIN must be at least 4 characters.' };
    }
    if (trimmed === 'CHANGE_ME') {
      return {
        ok: false,
        error: 'Please choose a new PIN different from the default.',
      };
    }
    if (trimmed !== trimmedConfirm) {
      return { ok: false, error: 'PINs do not match. Please re-enter.' };
    }

    const salt = generateSaltHex(12);
    const pinHash = await hashUserPin(trimmed, salt);
    const nowIso = new Date().toISOString();

    const updatedUsers = appUsers.map((u) =>
      u.id === activeSession.userId
        ? {
            ...u,
            pinSalt: salt,
            pinHash,
            mustChangePin: false,
            failedAttempts: 0,
            lockedUntilMs: 0,
            updatedAt: nowIso,
          }
        : u,
    );
    setAppUsers(updatedUsers);
    saveAppUsers(updatedUsers);

    const updatedSession: ActiveUserSession = {
      ...activeSession,
      mustChangePin: false,
      lastActivityMs: Date.now(),
    };
    setActiveSession(updatedSession);
    saveActiveUserSession(updatedSession);

    appendAudit('PIN_CHANGE', 'Completed required first-login PIN change.', {
      username: activeSession.username,
      role: activeSession.role,
    });

    return { ok: true };
  }

  async function handleCreateAppUser(input: {
    name: string;
    username: string;
    pin: string;
    role: UserRole;
    status: AppUserStatus;
  }): Promise<{ ok: true; user: AppUser } | { ok: false; error: string }> {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const normUser = normalizeUsername(input.username);
    if (!normUser || normUser.length < 2) {
      return { ok: false, error: 'Username must be at least 2 characters.' };
    }
    if (appUsers.some((u) => u.username === normUser)) {
      return { ok: false, error: `Username "${normUser}" already exists.` };
    }
    if (input.pin.trim().length < 4) {
      return { ok: false, error: 'PIN must be at least 4 characters.' };
    }
    const salt = generateSaltHex(12);
    const pinHash = await hashUserPin(input.pin.trim(), salt);
    const nowIso = new Date().toISOString();
    const userId = generateUniqueId('USR');
    const newUser: AppUser = {
      id: userId,
      name: input.name.trim(),
      username: normUser,
      pinSalt: salt,
      pinHash,
      role: input.role,
      status: input.status,
      mustChangePin: false,
      failedAttempts: 0,
      lockedUntilMs: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    try {
      await setDoc(doc(db, 'app_users', userId), {
        name: newUser.name,
        username: newUser.username,
        pinHash: newUser.pinHash,
        pinSalt: newUser.pinSalt,
        role: newUser.role,
        status: newUser.status,
        mustChangePin: newUser.mustChangePin,
        failedAttempts: newUser.failedAttempts,
        lockedUntilMs: newUser.lockedUntilMs,
        createdAt: newUser.createdAt,
        updatedAt: newUser.updatedAt,
      });
    } catch (err) {
      console.error('Failed to save agent user to Firestore:', err);
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Firestore error: ${err.message}`
            : 'Failed to save agent user to Firestore. Check connection or Firestore rules.',
      };
    }

    const next = [...appUsers, newUser];
    setAppUsers(next);
    saveAppUsers(next);
    appendAudit(
      'USER_CREATE',
      `Created ${newUser.role} user "${newUser.username}" (${newUser.name}, ${newUser.status}).`,
      { targetUsername: newUser.username },
    );
    return { ok: true, user: newUser };
  }

  async function handleResetAppUserPin(
    userId: string,
    newPin: string,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; error: string }> {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const target = appUsers.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, error: 'User not found.' };
    }
    if (newPin.trim().length < 4) {
      return { ok: false, error: 'New PIN must be at least 4 characters.' };
    }
    const salt = generateSaltHex(12);
    const pinHash = await hashUserPin(newPin.trim(), salt);
    const updated: AppUser = {
      ...target,
      pinSalt: salt,
      pinHash,
      mustChangePin: false,
      failedAttempts: 0,
      lockedUntilMs: 0,
      updatedAt: new Date().toISOString(),
    };

    try {
      await updateDoc(doc(db, 'app_users', userId), {
        pinSalt: updated.pinSalt,
        pinHash: updated.pinHash,
        mustChangePin: updated.mustChangePin,
        failedAttempts: updated.failedAttempts,
        lockedUntilMs: updated.lockedUntilMs,
        updatedAt: updated.updatedAt,
      });
    } catch (err) {
      console.error('Failed to update PIN in Firestore:', err);
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Firestore error: ${err.message}`
            : 'Failed to update PIN in Firestore.',
      };
    }

    const next = appUsers.map((u) => (u.id === userId ? updated : u));
    setAppUsers(next);
    saveAppUsers(next);
    appendAudit('PIN_RESET', `Reset PIN and cleared lockout for "${target.username}".`, {
      targetUsername: target.username,
    });
    return { ok: true, user: updated };
  }

  async function handleSetAppUserStatus(
    userId: string,
    nextStatus: AppUserStatus,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; error: string }> {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const target = appUsers.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, error: 'User not found.' };
    }
    if (activeSession && target.id === activeSession.userId && nextStatus === 'Blocked') {
      return { ok: false, error: 'You cannot block your own currently logged-in account.' };
    }
    const updated: AppUser = {
      ...target,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };

    try {
      await updateDoc(doc(db, 'app_users', userId), {
        status: updated.status,
        updatedAt: updated.updatedAt,
      });
    } catch (err) {
      console.error('Failed to update user status in Firestore:', err);
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Firestore error: ${err.message}`
            : 'Failed to update user status in Firestore.',
      };
    }

    const next = appUsers.map((u) => (u.id === userId ? updated : u));
    setAppUsers(next);
    saveAppUsers(next);
    appendAudit(
      nextStatus === 'Blocked' ? 'USER_BLOCK' : 'USER_UNBLOCK',
      `${nextStatus === 'Blocked' ? 'Blocked' : 'Unblocked'} user "${target.username}".`,
      { targetUsername: target.username },
    );
    return { ok: true, user: updated };
  }

  function handleLogoutAgent() {
    if (activeSession) {
      appendAudit('LOGOUT', 'User logged out.', {
        username: activeSession.username,
        role: activeSession.role,
      });
    }
    clearActiveUserSession();
    clearAgentProfile();
    clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
    setActiveSession(null);
    setAgentProfile(null);
    setSheetsToken(null);
    setGoogleUser(null);
    setTickets([]);
    setActiveTab('home');
    setAccessDeniedBanner('');
    setLoginStatusBanner('');
    window.history.replaceState({ tab: 'home' }, '', '#login');
  }

  async function handleConnectSheetsFromLogin() {
    const { user, accessToken } = await signInWithGoogleForSheets();
    setGoogleUser(user);
    setSheetsToken(accessToken);

    let targetId = spreadsheetId;
    if (!targetId) {
      const created = await createLotterySpreadsheet(accessToken);
      targetId = created.spreadsheetId;
      setSpreadsheetId(targetId);
      setSpreadsheetTitle(created.title);
      saveSpreadsheetId(targetId);
    }

    const fetched = await fetchAgentsFromSheet(targetId, accessToken);
    setAgents(fetched);
    saveAgents(fetched);
  }

  async function handleAddAgent(input: {
    fullName: string;
    agentCode: string;
    pin: string;
    phone: string;
  }): Promise<
    { ok: true; agent: AgentAccount; synced: boolean } | { ok: false; error: string }
  > {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const normalizedCode = normalizeAgentCode(input.agentCode);
    if (!normalizedCode) {
      return { ok: false, error: 'Agent Code is required.' };
    }
    if (agents.some((a) => normalizeAgentCode(a.agentCode) === normalizedCode)) {
      return {
        ok: false,
        error: `Agent Code ${normalizedCode} already exists.`,
      };
    }
    if (!/^\d{4}$/.test(input.pin.trim())) {
      return { ok: false, error: 'PIN must be exactly 4 digits.' };
    }

    const nowIso = new Date().toISOString();
    const newAgent: AgentAccount = {
      agentCode: normalizedCode,
      fullName: input.fullName.trim(),
      pin: input.pin.trim(),
      phone: input.phone.trim(),
      status: 'Active',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextAgents = [...agents, newAgent];
    setAgents(nextAgents);
    saveAgents(nextAgents);

    let synced = false;
    if (sheetsToken && spreadsheetId) {
      try {
        await syncAgentsToSheet(spreadsheetId, sheetsToken, nextAgents);
        synced = true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          setSheetsToken(null);
        }
        console.warn('Could not sync new agent to Sheets:', err);
      }
    }

    return { ok: true, agent: newAgent, synced };
  }

  async function handleUpdateAgentPin(
    agentCode: string,
    newPin: string,
  ): Promise<
    { ok: true; agent: AgentAccount; synced: boolean } | { ok: false; error: string }
  > {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const normalizedCode = normalizeAgentCode(agentCode);
    const trimmedPin = newPin.trim();
    if (!/^\d{4}$/.test(trimmedPin)) {
      return { ok: false, error: 'PIN must be exactly 4 digits.' };
    }

    const existing = agents.find(
      (a) => normalizeAgentCode(a.agentCode) === normalizedCode,
    );
    if (!existing) {
      return { ok: false, error: 'Agent not found.' };
    }

    const updatedAgent: AgentAccount = {
      ...existing,
      pin: trimmedPin,
      updatedAt: new Date().toISOString(),
    };
    const nextAgents = agents.map((a) =>
      normalizeAgentCode(a.agentCode) === normalizedCode ? updatedAgent : a,
    );
    setAgents(nextAgents);
    saveAgents(nextAgents);

    let synced = false;
    if (sheetsToken && spreadsheetId) {
      try {
        await syncAgentsToSheet(spreadsheetId, sheetsToken, nextAgents);
        synced = true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          setSheetsToken(null);
        }
        console.warn('Could not sync updated PIN to Sheets:', err);
      }
    }

    return { ok: true, agent: updatedAgent, synced };
  }

  async function handleToggleAgentStatus(
    agentCode: string,
    nextStatus: AgentStatus,
  ): Promise<
    { ok: true; agent: AgentAccount; synced: boolean } | { ok: false; error: string }
  > {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const normalizedCode = normalizeAgentCode(agentCode);
    const existing = agents.find(
      (a) => normalizeAgentCode(a.agentCode) === normalizedCode,
    );
    if (!existing) {
      return { ok: false, error: 'Agent not found.' };
    }

    const updatedAgent: AgentAccount = {
      ...existing,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    const nextAgents = agents.map((a) =>
      normalizeAgentCode(a.agentCode) === normalizedCode ? updatedAgent : a,
    );
    setAgents(nextAgents);
    saveAgents(nextAgents);

    let synced = false;
    if (sheetsToken && spreadsheetId) {
      try {
        await syncAgentsToSheet(spreadsheetId, sheetsToken, nextAgents);
        synced = true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          setSheetsToken(null);
        }
        console.warn('Could not sync updated status to Sheets:', err);
      }
    }

    return { ok: true, agent: updatedAgent, synced };
  }

  async function handleRefreshAgentsFromSheets(): Promise<
    { ok: true; count: number } | { ok: false; error: string }
  > {
    if (!isUserAdmin || !salesAdminUnlocked) {
      return { ok: false, error: 'Access Denied. Unlock Admin Access first.' };
    }
    if (!sheetsToken || !spreadsheetId) {
      return { ok: false, error: 'Connect Google Sheets first.' };
    }
    try {
      const fetched = await fetchAgentsFromSheet(spreadsheetId, sheetsToken);
      setAgents(fetched);
      saveAgents(fetched);
      return { ok: true, count: fetched.length };
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setSheetsToken(null);
      }
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Could not load Agents tab from Google Sheets.',
      };
    }
  }

  async function handleSaveDailySales(input: {
    date: string;
    gross: number;
    hasWinner: boolean;
    winnerName: string;
    winnerGame: MatchTier | '';
    winnerPayout: number;
    yesterdayRemitInput: number | null;
  }): Promise<
    | { ok: true; record: DailySalesRecord; synced: boolean }
    | { ok: false; error: string }
  > {
    const previousRecord = dailySales[0] ?? null;
    if (previousRecord) {
      if (input.yesterdayRemitInput === null || !Number.isFinite(input.yesterdayRemitInput)) {
        return {
          ok: false,
          error:
            "Carry Over Validation required: enter Yesterday's Amount To Remit.",
        };
      }
      if (
        roundMoney(input.yesterdayRemitInput) !==
        roundMoney(previousRecord.amountToRemit)
      ) {
        return {
          ok: false,
          error:
            "Carry over mismatch! Yesterday's Amount To Remit is wrong. Entry blocked — please double-check and try again.",
        };
      }
    }

    const gross = roundMoney(input.gross);
    const commission = roundMoney(gross * COMMISSION_RATE);
    const net = roundMoney(gross - commission);
    const winnerPayout = input.hasWinner ? roundMoney(input.winnerPayout) : 0;
    const amountToRemit = roundMoney(net - winnerPayout);

    const record: DailySalesRecord = {
      id: generateUniqueId('SALE'),
      date: input.date,
      agentCode: agentProfile?.agentCode ?? '',
      agentName: agentProfile?.fullName ?? '',
      deviceId: getOrCreateDeviceId(),
      gross,
      commission,
      net,
      hasWinner: input.hasWinner,
      winnerName: input.hasWinner ? input.winnerName : '',
      winnerGame: input.hasWinner ? input.winnerGame : '',
      winnerPayout,
      adminDeductedPayout: 0,
      amountToRemit,
      previousRemitEntered: previousRecord ? input.yesterdayRemitInput : null,
      carryOverVerified: previousRecord !== null,
      createdAt: new Date().toISOString(),
    };

    const nextSales = [record, ...dailySales];
    setDailySales(nextSales);
    saveDailySales(nextSales);

    let synced = false;
    if (sheetsToken && spreadsheetId) {
      try {
        await appendDailySalesToSheet(spreadsheetId, sheetsToken, record);
        synced = true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          setSheetsToken(null);
        }
        console.warn('Could not append Daily Sales to Sheets:', err);
      }
    }

    return { ok: true, record, synced };
  }

  async function handleDeductSalesPayout(input: {
    dailySalesId: string;
    amount: number;
    winnerName: string;
    game: MatchTier | '';
    note: string;
  }): Promise<
    | { ok: true; updated: DailySalesRecord; synced: boolean }
    | { ok: false; error: string }
  > {
    if (!isUserAdmin || !isFirebaseAdminConnected) {
      return { ok: false, error: FIREBASE_ADMIN_REQUIRED_ERROR };
    }
    const target = dailySales.find((r) => r.id === input.dailySalesId);
    if (!target) {
      return { ok: false, error: 'Daily Sales entry not found.' };
    }
    const deductAmt = roundMoney(input.amount);
    if (!Number.isFinite(deductAmt) || deductAmt <= 0) {
      return { ok: false, error: 'Deduction amount must be greater than 0.' };
    }

    const previousRemit = roundMoney(target.amountToRemit);
    const nextAdminDeducted = roundMoney(target.adminDeductedPayout + deductAmt);
    const newRemit = roundMoney(
      target.net - target.winnerPayout - nextAdminDeducted,
    );

    const updated: DailySalesRecord = {
      ...target,
      adminDeductedPayout: nextAdminDeducted,
      amountToRemit: newRemit,
    };

    const deductionRecord: AdminDeductionRecord = {
      id: generateUniqueId('DED'),
      dailySalesId: target.id,
      date: target.date,
      amount: deductAmt,
      winnerName: input.winnerName,
      game: input.game,
      note: input.note,
      previousRemit,
      newRemit,
      createdAt: new Date().toISOString(),
      agentCode: target.agentCode || agentProfile?.agentCode || '',
      agentName: target.agentName || agentProfile?.fullName || '',
    };

    const nextSales = dailySales.map((r) => (r.id === target.id ? updated : r));
    const nextDeductions = [deductionRecord, ...adminDeductions];
    setDailySales(nextSales);
    saveDailySales(nextSales);
    setAdminDeductions(nextDeductions);
    saveAdminDeductions(nextDeductions);

    let synced = false;
    if (sheetsToken && spreadsheetId) {
      try {
        await syncNewDataToSpreadsheet(spreadsheetId, sheetsToken, {
          dailySales: nextSales,
          deductions: nextDeductions,
          logins: agentLogins,
          agents,
        });
        synced = true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          setSheetsToken(null);
        }
        console.warn('Could not sync deduction to Sheets:', err);
      }
    }

    return { ok: true, updated, synced };
  }

  async function handleConnectSheetsFromSalesAdmin() {
    if (!isUserAdmin || !salesAdminUnlocked) {
      setNewSheetsError('Access Denied. Unlock Admin Access first.');
      return;
    }
    setNewSheetsError('');
    setNewSheetsMessage('');
    try {
      const { user, accessToken } = await signInWithGoogleForSheets();
      setGoogleUser(user);
      setSheetsToken(accessToken);

      let targetId = spreadsheetId;
      if (!targetId) {
        const created = await createLotterySpreadsheet(accessToken);
        targetId = created.spreadsheetId;
        setSpreadsheetId(targetId);
        setSpreadsheetTitle(created.title);
        saveSpreadsheetId(targetId);
      }

      // Preserve any existing Agents registered in Google Sheets when connecting on a new device.
      const existingSheetAgents = await fetchAgentsFromSheet(targetId, accessToken);
      const mergedMap = new Map<string, AgentAccount>();
      for (const a of existingSheetAgents) {
        mergedMap.set(normalizeAgentCode(a.agentCode), a);
      }
      for (const a of agents) {
        mergedMap.set(normalizeAgentCode(a.agentCode), a);
      }
      const mergedAgents = Array.from(mergedMap.values());
      setAgents(mergedAgents);
      saveAgents(mergedAgents);

      await syncNewDataToSpreadsheet(targetId, accessToken, {
        dailySales,
        deductions: adminDeductions,
        logins: agentLogins,
        agents: mergedAgents,
      });
      setNewSheetsMessage(
        'Connected & synced new tabs (Agents, Daily Sales, Admin Deductions, Agent Logins). Old tabs were not changed.',
      );
    } catch (err) {
      setNewSheetsError(
        err instanceof Error ? err.message : 'Failed to connect Google Sheets.',
      );
    }
  }

  async function handleSyncNewSheetsOnly() {
    if (!isUserAdmin || !salesAdminUnlocked) {
      setNewSheetsError('Access Denied. Unlock Admin Access first.');
      return;
    }
    if (!sheetsToken || !spreadsheetId) {
      setNewSheetsError('Connect Google Sheets first.');
      return;
    }
    setIsSyncingNewSheets(true);
    setNewSheetsError('');
    setNewSheetsMessage('');
    try {
      const res = await syncNewDataToSpreadsheet(spreadsheetId, sheetsToken, {
        dailySales,
        deductions: adminDeductions,
        logins: agentLogins,
        agents,
      });
      setNewSheetsMessage(
        `Synced ${res.agentRowsWritten} agents, ${res.salesRowsWritten} sales, ${res.deductionRowsWritten} deductions, ${res.loginRowsWritten} logins. Old tabs untouched.`,
      );
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setSheetsToken(null);
      }
      setNewSheetsError(
        err instanceof Error ? err.message : 'Failed to sync new Google Sheets tabs.',
      );
    } finally {
      setIsSyncingNewSheets(false);
    }
  }

  function handleUnlockSalesAdmin() {
    if (!isUserAdmin || !activeSession) {
      clearAdminSessionState({ signOutFirebase: true, lockMessage: '' });
      setAccessDeniedBanner(
        'Access Denied: Admin access is restricted to Admin accounts.',
      );
      return;
    }
    const now = Date.now();
    setAdminLockMessage('');
    setSalesAdminUnlock({
      userId: activeSession.userId,
      username: activeSession.username,
      unlockedAtMs: now,
      lastActivityMs: now,
    });
  }

  function handleLockSalesAdmin() {
    clearAdminSessionState({ signOutFirebase: false, lockMessage: '' });
    if (activeSession) {
      appendAudit('ADMIN_LOCK', 'Admin Access locked manually.', {
        username: activeSession.username,
        role: activeSession.role,
      });
    }
  }

  // Never show an Admin button on top when already logged in as Admin (and hide from Agents too).
  const visibleNavItems = NAV_ITEMS.filter((item) => !isAdminOnlyTab(item.id));
  const activeAgentKey = activeSession
    ? getAgentKey(activeSession.username.toUpperCase(), activeSession.name)
    : '';
  const visibleTickets = isUserAdmin
    ? tickets
    : tickets.filter((t) => {
        if (!activeSession) return false;
        if (t.agentId && t.agentId === activeSession.userId) return true;
        if (t.username && normalizeUsername(t.username) === activeSession.username)
          return true;
        const ticketCode = normalizeUsername(t.agentCode ?? '');
        if (ticketCode && ticketCode === activeSession.username) return true;
        return getAgentKey(t.agentCode, t.agentName) === activeAgentKey;
      });
  const visibleDailySales = isUserAdmin
    ? dailySales
    : dailySales.filter((r) => {
        if (!activeSession) return false;
        const saleCode = normalizeUsername(r.agentCode ?? '');
        if (saleCode && saleCode === activeSession.username) return true;
        return getAgentKey(r.agentCode, r.agentName) === activeAgentKey;
      });

  if (!activeSession) {
    return (
      <AgentLoginModal
        nowMs={nowMs}
        statusBanner={loginStatusBanner}
        onAttemptLogin={handleUsernamePinLogin}
        onAdminFirebaseSignIn={handleAdminSignIn}
      />
    );
  }

  // Force Admin to change default CHANGE_ME PIN on first login before showing any app screen
  if (activeSession.mustChangePin) {
    return (
      <AgentLoginModal
        nowMs={nowMs}
        onAttemptLogin={handleUsernamePinLogin}
        forceChangePinUser={{
          username: activeSession.username,
          name: activeSession.name,
        }}
        onCompleteForcePinChange={handleCompleteForcePinChange}
        onCancelForcePinChange={handleLogoutAgent}
      />
    );
  }

  return (
    <>
      <div className="no-print min-h-dvh bg-[#f4f5f7] text-slate-900">
      {/* Top Bar: compact 48px on mobile, clean 3-zone header on desktop */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 md:h-16">
          {/* Zone 1: Single text brand wordmark */}
          <button
            type="button"
            onClick={() => handleTabChange('home')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md"
          >
            Lotto Check PH v2
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7"
          >
            {visibleNavItems.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleTabChange(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md ${
                    active
                      ? 'text-blue-700'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-blue-700"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action button (desktop) */}
          <div className="hidden md:flex items-center shrink-0">
            <button
              type="button"
              onClick={() => handleTabChange('buy')}
              className="min-h-[40px] rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            >
              New Ticket
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 md:pb-12 md:pt-8">
        {accessDeniedBanner && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
          >
            <span>{accessDeniedBanner}</span>
            <button
              type="button"
              onClick={() => setAccessDeniedBanner('')}
              className="rounded-lg px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {(activeTab === 'home' || (!isUserAdmin && isAdminOnlyTab(activeTab))) && (
          <HomeHubScreen
            isAdmin={isUserAdmin}
            agentProfile={agentProfile}
            dailySales={visibleDailySales}
            tickets={visibleTickets}
            agents={agents}
            remittances={agentRemittances}
            adminTransfers={adminTransfers}
            dailyHistory={agentDailyHistory}
            verifications={openingVerifications}
            ticketCount={visibleTickets.length}
            nowMs={nowMs}
            onNavigate={handleTabChange}
            onEditName={handleLogoutAgent}
          />
        )}

        {activeTab === 'check' && (
          <CheckQuickScreen
            draws={draws}
            tickets={visibleTickets}
            onNavigate={handleTabChange}
          />
        )}

        {activeTab === 'calculator' && (
          <CalculatorScreen prizeRates={prizeRates} />
        )}

        {activeTab === 'daily-sales' && (
          <DailySalesScreen
            agentCode={agentProfile?.agentCode ?? activeSession.username.toUpperCase()}
            agentName={agentProfile?.fullName ?? activeSession.name}
            tickets={visibleTickets}
            dailySales={visibleDailySales}
            nowMs={nowMs}
            sheetsConnected={Boolean(sheetsToken && spreadsheetId)}
            onSaveDailySales={handleSaveDailySales}
          />
        )}

        {isUserAdmin && (activeTab === 'admin' || activeTab === 'sales-admin') && (
          <AdminDashboard
            key={`${activeSession.userId}-${adminUnlocked ? 'fb-open' : 'fb-locked'}`}
            unlocked={adminUnlocked}
            adminEmail={adminUser?.email ?? ''}
            authChecking={adminAuthChecking}
            authError={adminAuthError}
            currentUsername={activeSession.username}
            onAdminSignIn={handleAdminSignIn}
            onAdminSignOut={handleAdminSignOut}
            tickets={tickets}
            draws={draws}
            prizeRates={prizeRates}
            limits={limits}
            appUsers={appUsers}
            dailyHistory={agentDailyHistory}
            adminTransfers={adminTransfers}
            dayCloses={dayCloses}
            closedNumbers={closedNumbers}
            closedDates={closedDates}
            nowMs={nowMs}
            onVoidTicket={(ticketId) => handleVoidTicket(ticketId, 'Admin')}
            onSavePrizeRates={handleSavePrizeRates}
            onSaveLimits={handleSaveLimits}
            onSaveDrawResults={(entries, ratesOverride) =>
              applyDrawSaves(entries, ratesOverride ?? prizeRates)
            }
            onDeleteDrawResult={handleDeleteDrawResult}
            onCreateAppUser={handleCreateAppUser}
            onResetAppUserPin={handleResetAppUserPin}
            onSetAppUserStatus={handleSetAppUserStatus}
            onCloseNumber={handleCloseNumber}
            onReopenNumber={handleReopenNumber}
            onRecordAdminAddedAmount={handleRecordAdminAddedAmount}
            onCloseDate={handleCloseSpecificDate}
            onReopenDate={handleReopenDate}
          />
        )}

        {activeTab === 'buy' && (
          <BuyTicketScreen
            tickets={visibleTickets}
            limits={limits}
            prizeRates={prizeRates}
            nowMs={nowMs}
            closedNumbers={closedNumbers}
            isDayClosed={closedDates.includes(getTodayLocalDate(nowMs))}
            allUsersTodayBetTotals={allUsersTodayBetTotals}
            isCutoffExempt={
              normalizeUsername(activeSession?.username ?? '') === 'test' ||
              normalizeUsername(agentProfile?.agentCode ?? '') === 'test'
            }
            onBuyTicket={handleBuyTicket}
            onVoidTicket={(ticketId) => handleVoidTicket(ticketId, 'Agent')}
            onPrintTicket={handlePrintTicket}
            onViewTickets={() => handleTabChange('tickets')}
            printerProps={{
              connection: printerConn,
              isBusy: isPrinterBusy,
              statusMessage: printerStatusMsg,
              errorMessage: printerErrorMsg,
              onConnectBluetooth: handleConnectBluetooth,
              onConnectUsb: handleConnectUsb,
              onDisconnect: handleDisconnectPrinter,
              onTestPrint: handleTestPrint,
            }}
          />
        )}

        {activeTab === 'tickets' && (
          <TicketsScreen
            tickets={visibleTickets}
            nowMs={nowMs}
            adminUnlocked={adminUnlocked}
            onVoidBet={handleVoidTicketBet}
            onVoidTicket={handleVoidTicket}
            onDeleteTicket={handleDeleteTicket}
            onPrintTicket={handlePrintTicket}
            onGoBuyTicket={() => handleTabChange('buy')}
          />
        )}

        {activeTab === 'history' && (
          <HistoryCheckerScreen draws={draws} isAdmin={isUserAdmin} />
        )}

        {activeTab === 'payouts' && (
          <PayoutsScreen
            payouts={payouts}
            onGoAdmin={() => handleTabChange('admin')}
          />
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation (4 tabs, 64px high + safe-area) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {visibleNavItems.map(({ id, label, mobileLabel, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleTabChange(id)}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-1 px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-[22px] w-[22px] shrink-0" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                <span className={`text-[11px] leading-none whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                  {mobileLabel ?? label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
      </div>
      <TicketReceiptPrint
        ticket={printJob?.ticket ?? null}
        isDuplicate={printJob?.isDuplicate ?? false}
        printedAt={printJob?.printedAt ?? ''}
      />
    </>
  );
}
