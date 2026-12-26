import { useEffect, useState } from 'react';
import { Banknote, History, ShieldCheck, Ticket as TicketIcon, PlusCircle } from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { ADMIN_UID, auth, db } from './firebase';
import type {
  DayCloseRecord,
  DrawGame,
  DrawResult,
  DrawTime,
  LimitSettings,
  PayoutRecord,
  PrizeRates,
  TabId,
  Ticket,
  TicketBet,
  VoidActor,
} from './types';
import {
  deriveTicketStatus,
  evaluateBetAgainstDraw,
  formatMoney,
  generateTicketId,
  generateUniqueId,
  getDrawCutoffInfo,
  getNumberScheduleError,
  getRequiredDigitsForGame,
  getScheduledGames,
  getTicketBets,
  getTodayLocalDate,
  getVoidWindowInfo,
  isLast2GoverningDraw,
  loadDayCloses,
  loadDraws,
  loadLimits,
  loadPayouts,
  loadPrizeRates,
  loadSavedTicketDocIds,
  removeSavedTicketDocId,
  saveDayCloses,
  saveDraws,
  saveLimits,
  savePayouts,
  savePrizeRates,
  saveTicketDocId,
} from './storage';
import {
  SheetsAuthError,
  createLotterySpreadsheet,
  ensureLotteryTabs,
  initGoogleAuth,
  loadAutoSyncEnabled,
  loadSavedSpreadsheetId,
  saveAutoSyncEnabled,
  saveSpreadsheetId,
  signInWithGoogleForSheets,
  signOutGoogleSheets,
  syncAllToSpreadsheet,
} from './googleSheets';
import { BuyTicketScreen } from './components/BuyTicketScreen';
import { TicketsScreen } from './components/TicketsScreen';
import { AdminScreen } from './components/AdminScreen';
import { PayoutsScreen } from './components/PayoutsScreen';
import { TicketReceiptPrint } from './components/TicketReceiptPrint';
import { HistoryCheckerScreen } from './components/HistoryCheckerScreen';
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
  icon: typeof PlusCircle;
}[] = [
  { id: 'buy', label: 'Buy Ticket', mobileLabel: 'Buy', icon: PlusCircle },
  { id: 'tickets', label: 'Tickets', icon: TicketIcon },
  { id: 'history', label: 'History Checker', mobileLabel: 'History', icon: History },
  { id: 'admin', label: 'Admin', icon: ShieldCheck },
  { id: 'payouts', label: 'Payouts', icon: Banknote },
];

function cleanBetForFirestore(bet: TicketBet): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {
    id: bet.id,
    chosenNumber: bet.chosenNumber,
    amount: bet.amount,
    status: bet.status,
    prizeWon: bet.prizeWon,
  };
  if (bet.matchedTier !== undefined) cleaned.matchedTier = bet.matchedTier;
  if (bet.matchedGame !== undefined) cleaned.matchedGame = bet.matchedGame;
  return cleaned;
}

function mapFirestoreTicket(
  docId: string,
  data: Record<string, unknown>,
): Ticket {
  const rawCreated = data.createdAt as
    | { toDate?: () => Date }
    | string
    | null
    | undefined;
  const createdAt =
    rawCreated && typeof rawCreated === 'object' && typeof rawCreated.toDate === 'function'
      ? rawCreated.toDate().toISOString()
      : typeof rawCreated === 'string'
        ? rawCreated
        : typeof data.createdAtIso === 'string'
          ? data.createdAtIso
          : new Date().toISOString();

  const rawTicket = {
    ...(data as Partial<Ticket>),
    id: typeof data.id === 'string' ? data.id : docId,
    docId,
    buyerName: typeof data.buyerName === 'string' ? data.buyerName : '',
    buyerPhone: typeof data.buyerPhone === 'string' ? data.buyerPhone : '',
    chosenNumber: typeof data.chosenNumber === 'string' ? data.chosenNumber : '',
    amount: Number(data.amount) || 0,
    date: typeof data.date === 'string' ? data.date : getTodayLocalDate(),
    createdAt,
    status:
      data.status === 'Pending' ||
      data.status === 'WINNING' ||
      data.status === 'Losing' ||
      data.status === 'Voided'
        ? data.status
        : 'Pending',
    prizeWon: Number(data.prizeWon) || 0,
    paid: Boolean(data.paid),
    printCount:
      typeof data.printCount === 'number' && Number.isFinite(data.printCount)
        ? Math.max(0, Math.floor(data.printCount))
        : 0,
  } as Ticket;

  const bets = getTicketBets(rawTicket);
  const amount = bets.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const prizeWon = bets.reduce((sum, b) => sum + (Number(b.prizeWon) || 0), 0);
  const status = rawTicket.status === 'Voided' ? 'Voided' : deriveTicketStatus(bets);

  return {
    ...rawTicket,
    docId,
    chosenNumber: bets[0]?.chosenNumber ?? rawTicket.chosenNumber,
    amount,
    prizeWon,
    status,
    bets,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('buy');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>(() => loadPayouts());
  const [dayCloses, setDayCloses] = useState<DayCloseRecord[]>(() =>
    loadDayCloses(),
  );
  const [draws, setDraws] = useState<DrawResult[]>(() => loadDraws());
  const [limits, setLimits] = useState<LimitSettings>(() => loadLimits());
  const [prizeRates, setPrizeRates] = useState<PrizeRates>(() =>
    loadPrizeRates(),
  );
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [adminAuthChecking, setAdminAuthChecking] = useState(true);
  const [adminAuthError, setAdminAuthError] = useState('');
  const adminUnlocked = adminUser?.uid === ADMIN_UID;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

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

  // Firebase Auth listener for Admin panel only (bettors never need to log in)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setAdminUser(null);
        setAdminAuthChecking(false);
        return;
      }
      if (user.uid !== ADMIN_UID) {
        setAdminUser(null);
        setAdminAuthError('Not authorized');
        setAdminAuthChecking(false);
        void signOut(auth);
        return;
      }
      setAdminUser(user);
      setAdminAuthError('');
      setAdminAuthChecking(false);
    });
    return unsubscribe;
  }, []);

  // Admin (authorized UID): listen to all tickets in real-time with onSnapshot.
  // Bettors (not logged in): NEVER run a collection query or onSnapshot; wait for
  // auth check and load only saved localStorage document IDs via getDoc.
  useEffect(() => {
    if (adminAuthChecking) return;

    if (!adminUnlocked) {
      // Immediately clear any tickets left in state if Admin just logged out.
      setTickets((prev) => {
        const savedSet = new Set(loadSavedTicketDocIds());
        if (savedSet.size === 0) return [];
        return prev.filter((t) => (t.docId ? savedSet.has(t.docId) : true));
      });
      return;
    }

    const ticketsQuery = query(
      collection(db, 'tickets'),
      orderBy('createdAt', 'desc'),
    );
    const unsubscribe = onSnapshot(
      ticketsQuery,
      (snapshot) => {
        const nextTickets = snapshot.docs.map((snap) =>
          mapFirestoreTicket(
            snap.id,
            snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>,
          ),
        );
        setTickets(nextTickets);
      },
      (err) => {
        console.error('Firestore tickets subscription error:', err);
      },
    );
    return unsubscribe;
  }, [adminAuthChecking, adminUnlocked]);

  // Bettor loader: fetch ONLY saved Firestore document IDs with getDoc (on load, logout, and Tickets tab visit)
  useEffect(() => {
    if (adminAuthChecking || adminUnlocked) return;
    if (activeTab !== 'tickets' && activeTab !== 'buy') return;

    const savedIds = loadSavedTicketDocIds();
    if (savedIds.length === 0) {
      setTickets((prev) => prev.filter((t) => !t.docId));
      return;
    }

    let cancelled = false;
    void (async () => {
      const results = await Promise.allSettled(
        savedIds.map((docId) => getDoc(doc(db, 'tickets', docId))),
      );
      if (cancelled) return;

      const loaded: Ticket[] = [];
      const loadedDocIds = new Set<string>();
      const deletedDocIds = new Set<string>();
      const failedDocIds = new Set<string>();

      results.forEach((res, idx) => {
        const docId = savedIds[idx];
        if (res.status !== 'fulfilled') {
          console.error(`Failed to load ticket ${docId}:`, res.reason);
          failedDocIds.add(docId);
          return;
        }
        const snap = res.value;
        if (!snap.exists()) {
          removeSavedTicketDocId(docId);
          deletedDocIds.add(docId);
          return;
        }
        loadedDocIds.add(snap.id);
        loaded.push(
          mapFirestoreTicket(
            snap.id,
            snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>,
          ),
        );
      });

      const currentSavedSet = new Set(loadSavedTicketDocIds());
      const queriedSet = new Set(savedIds);

      setTickets((prev) => {
        const keepFromPrev = prev.filter((t) => {
          if (!t.docId) return true; // Optimistic ticket awaiting addDoc
          if (deletedDocIds.has(t.docId)) return false;
          if (loadedDocIds.has(t.docId)) return false; // Replaced with fresh snapshot
          if (failedDocIds.has(t.docId)) return true; // Keep previous copy on transient error
          return currentSavedSet.has(t.docId) && !queriedSet.has(t.docId); // Added during fetch
        });

        const combined = [...keepFromPrev, ...loaded];
        return combined.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [adminAuthChecking, adminUnlocked, activeTab]);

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
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  async function handleAdminSignIn(
    email: string,
    password: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    setAdminAuthError('');
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      if (credential.user.uid !== ADMIN_UID) {
        await signOut(auth);
        setAdminUser(null);
        setAdminAuthError('Not authorized');
        return { ok: false, error: 'Not authorized' };
      }
      setAdminUser(credential.user);
      return { ok: true };
    } catch {
      const message = 'Invalid email or password.';
      setAdminAuthError(message);
      return { ok: false, error: message };
    }
  }

  async function handleAdminSignOut(): Promise<void> {
    await signOut(auth);
    setAdminUser(null);
    setAdminAuthError('');
  }

  function handleBuyTicket(input: {
    buyerName: string;
    buyerPhone: string;
    drawTime: DrawTime;
    bets: { chosenNumber: string; amount: number }[];
  }):
    | { ok: true; ticket: Ticket; printed?: boolean; printWarning?: string }
    | { ok: false; error: string } {
    if (!input.bets || input.bets.length === 0) {
      return { ok: false, error: 'Please add at least one bet.' };
    }

    const today = getTodayLocalDate();
    const currentNow = Date.now();

    // Enforce 30-minute draw cutoff
    const cutoff = getDrawCutoffInfo(today, input.drawTime, currentNow);
    if (cutoff.isClosed) {
      return {
        ok: false,
        error: `Cut-off reached: ticket sales for ${input.drawTime} closed at ${cutoff.cutoffLabel} (30 minutes before draw).`,
      };
    }

    // Active (non-voided) tickets for today
    const activeTodayTickets = tickets.filter(
      (t) => t.date === today && t.status !== 'Voided',
    );

    const existingByNumber = new Map<string, number>();
    let existingDailyTotal = 0;
    for (const t of activeTodayTickets) {
      for (const b of getTicketBets(t)) {
        if (b.status === 'Voided') continue;
        existingByNumber.set(
          b.chosenNumber,
          (existingByNumber.get(b.chosenNumber) ?? 0) + b.amount,
        );
        existingDailyTotal += b.amount;
      }
    }

    const addedByNumber = new Map<string, number>();
    let totalNewAmount = 0;

    for (let i = 0; i < input.bets.length; i += 1) {
      const bet = input.bets[i];
      const prefix = input.bets.length > 1 ? `Bet #${i + 1}: ` : '';

      // Block unscheduled 4D / 6D / 5D numbers
      const schedErr = getNumberScheduleError(
        bet.chosenNumber,
        today,
        input.drawTime,
      );
      if (schedErr) {
        return { ok: false, error: `${prefix}${schedErr}` };
      }

      if (!Number.isFinite(bet.amount) || bet.amount <= 0) {
        return {
          ok: false,
          error: `${prefix}Amount must be more than 0.`,
        };
      }

      addedByNumber.set(
        bet.chosenNumber,
        (addedByNumber.get(bet.chosenNumber) ?? 0) + bet.amount,
      );
      totalNewAmount += bet.amount;
    }

    // Enforce Max Bet Per Number
    for (const [num, addedAmount] of addedByNumber.entries()) {
      const already = existingByNumber.get(num) ?? 0;
      if (already + addedAmount > limits.maxBetPerNumber) {
        const remaining = Math.max(0, limits.maxBetPerNumber - already);
        return {
          ok: false,
          error: `Max bet limit exceeded for number ${num}. Remaining allowed today: ${formatMoney(remaining)} (limit: ${formatMoney(limits.maxBetPerNumber)}).`,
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
      amount: b.amount,
      status: 'Pending' as const,
      prizeWon: 0,
    }));

    const createdAt = new Date(currentNow).toISOString();
    const newTicket: Ticket = {
      id: ticketId,
      buyerName: input.buyerName,
      buyerPhone: input.buyerPhone,
      chosenNumber: ticketBets[0].chosenNumber,
      amount: totalNewAmount,
      bets: ticketBets,
      date: today,
      drawTime: input.drawTime,
      createdAt,
      status: 'Pending',
      prizeWon: 0,
      paid: false,
      printCount: 0,
    };

    if (!adminUnlocked) {
      setTickets((prev) => [newTicket, ...prev]);
    }

    const addDocPromise = addDoc(collection(db, 'tickets'), {
      id: newTicket.id,
      buyerName: newTicket.buyerName,
      buyerPhone: newTicket.buyerPhone,
      chosenNumber: newTicket.chosenNumber,
      amount: newTicket.amount,
      bets: newTicket.bets.map(cleanBetForFirestore),
      date: newTicket.date,
      drawTime: newTicket.drawTime,
      createdAt: serverTimestamp(),
      createdAtIso: createdAt,
      status: newTicket.status,
      prizeWon: newTicket.prizeWon,
      paid: newTicket.paid,
      printCount: 0,
    })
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
      cashierName: 'Agent',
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
    const target = tickets.find((t) => t.id === ticketId);
    if (!target) {
      return { ok: false, error: 'Ticket not found.' };
    }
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
        cashierName: 'Agent',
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
            t.id === ticketId
              ? { ...t, printCount: nextCount, lastPrintedAt: printedAt }
              : t,
          ),
        );
      }
      setPrinterStatusMsg(
        isReprint
          ? `Re-printed ${ticketId} (* RE-PRINT COPY *).`
          : `Printed ticket ${ticketId}.`,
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

  function handleVoidTicket(
    ticketId: string,
    actor: VoidActor,
  ): { ok: true; ticket: Ticket } | { ok: false; error: string } {
    const target = tickets.find((t) => t.id === ticketId);
    if (!target) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (target.status === 'Voided') {
      return { ok: false, error: 'This ticket is already voided.' };
    }
    if (target.status !== 'Pending' || target.paid) {
      return { ok: false, error: 'Settled or paid tickets cannot be voided.' };
    }

    const windowInfo = getVoidWindowInfo(target, Date.now());
    if (windowInfo.state === 'locked') {
      return {
        ok: false,
        error: 'Ticket is locked (30-minute void window has expired).',
      };
    }
    if (actor === 'Agent' && windowInfo.state === 'admin') {
      return {
        ok: false,
        error: 'Agent 3-minute void window expired. Only Admin can void within 30 minutes.',
      };
    }
    if (actor === 'Admin' && !adminUnlocked) {
      return { ok: false, error: 'Unlock Admin Panel first to void this ticket.' };
    }

    const voidedAt = new Date().toISOString();
    const nextBets: TicketBet[] = getTicketBets(target).map((b) => ({
      id: b.id,
      chosenNumber: b.chosenNumber,
      amount: b.amount,
      status: 'Voided' as const,
      prizeWon: 0,
    }));
    const updatedTicket: Ticket = {
      ...target,
      bets: nextBets,
      status: 'Voided',
      prizeWon: 0,
      voidedAt,
      voidedBy: actor,
    };

    if (target.docId) {
      void updateDoc(doc(db, 'tickets', target.docId), {
        bets: nextBets.map(cleanBetForFirestore),
        status: 'Voided',
        prizeWon: 0,
        voidedAt,
        voidedBy: actor,
      })
        .then(() => {
          if (!adminUnlocked) {
            setTickets((prev) =>
              prev.map((t) => (t.id === ticketId ? updatedTicket : t)),
            );
          }
        })
        .catch((err) => {
          console.error('Failed to void ticket in Firestore:', err);
        });
    }

    return { ok: true, ticket: updatedTicket };
  }

  async function handleDeleteTicket(
    ticketId: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!adminUnlocked) {
      return { ok: false, error: 'Admin sign-in required to delete tickets.' };
    }
    const target = tickets.find((t) => t.id === ticketId);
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

  function handleSaveDrawResult(input: {
    drawDate: string;
    drawTime: DrawTime;
    drawGame: DrawGame;
    winningNumber: string;
    prizeRates: PrizeRates;
  }): {
    ok: true;
    draw: DrawResult;
    checkedCount: number;
    winnersCount: number;
    totalEstimatedPayout: number;
  } | { ok: false; error: string } {
    if (!input.drawDate) {
      return { ok: false, error: 'Please select a Draw Date.' };
    }

    const scheduledGames = getScheduledGames(input.drawDate, input.drawTime);
    if (!scheduledGames.includes(input.drawGame)) {
      return {
        ok: false,
        error: `${input.drawGame} is not scheduled for ${input.drawDate} at ${input.drawTime}.`,
      };
    }

    const requiredLen = getRequiredDigitsForGame(input.drawGame);
    if (
      input.winningNumber.length !== requiredLen ||
      !/^\d+$/.test(input.winningNumber)
    ) {
      return {
        ok: false,
        error: `Winning Number for ${input.drawGame} must be exactly ${requiredLen} digits.`,
      };
    }

    const rateEntries: [keyof PrizeRates, string][] = [
      ['last2', 'Last 2'],
      ['3D', '3D'],
      ['4D', '4D'],
      ['6D', '6D'],
    ];
    for (const [key, label] of rateEntries) {
      const val = input.prizeRates[key];
      if (!Number.isFinite(val) || val < 1) {
        return {
          ok: false,
          error: `Prize rate for ${label} must start from 1 or higher.`,
        };
      }
    }

    const governsLast2 = isLast2GoverningDraw(
      input.drawDate,
      input.drawTime,
      input.drawGame,
    );
    let checkedCount = 0;
    let winnersCount = 0;
    let totalEstimatedPayout = 0;

    const ticketsToUpdate: {
      docId: string;
      bets: TicketBet[];
      status: Ticket['status'];
      prizeWon: number;
    }[] = [];

    tickets.forEach((ticket) => {
      if (ticket.status === 'Voided') return;
      if (ticket.date !== input.drawDate) return;
      if (ticket.drawTime && ticket.drawTime !== input.drawTime) return;

      const bets = getTicketBets(ticket);
      let anyChecked = false;
      const nextBets: TicketBet[] = bets.map((bet) => {
        if (bet.status !== 'Pending') return bet;

        const evaluation = evaluateBetAgainstDraw(
          bet,
          input.drawDate,
          input.drawTime,
          input.drawGame,
          input.winningNumber,
          input.prizeRates,
        );
        if (!evaluation.checked) {
          return bet;
        }

        anyChecked = true;
        checkedCount += 1;

        if (evaluation.won) {
          winnersCount += 1;
          totalEstimatedPayout += evaluation.prize;
          return {
            ...bet,
            status: 'WINNING' as const,
            prizeWon: evaluation.prize,
            matchedTier: evaluation.matchedTier,
            matchedGame: input.drawGame,
          };
        }

        return {
          id: bet.id,
          chosenNumber: bet.chosenNumber,
          amount: bet.amount,
          status: 'Losing' as const,
          prizeWon: 0,
        };
      });

      if (!anyChecked) {
        return;
      }

      if (ticket.docId) {
        const totalPrize = nextBets.reduce((sum, b) => sum + b.prizeWon, 0);
        ticketsToUpdate.push({
          docId: ticket.docId,
          bets: nextBets,
          status: deriveTicketStatus(nextBets),
          prizeWon: totalPrize,
        });
      }
    });

    for (const upd of ticketsToUpdate) {
      void updateDoc(doc(db, 'tickets', upd.docId), {
        bets: upd.bets.map(cleanBetForFirestore),
        status: upd.status,
        prizeWon: upd.prizeWon,
      }).catch((err) => {
        console.error('Failed to update draw result in Firestore:', err);
      });
    }

    const newDraw: DrawResult = {
      id: generateUniqueId('DRW'),
      drawDate: input.drawDate,
      drawTime: input.drawTime,
      drawGame: input.drawGame,
      winningNumber: input.winningNumber,
      prizeAmount: input.prizeRates[input.drawGame],
      prizeRates: { ...input.prizeRates },
      governsLast2,
      winnersCount,
      checkedCount,
      totalEstimatedPayout,
      savedAt: new Date().toISOString(),
    };

    const nextDraws = [newDraw, ...draws];
    setPrizeRates({ ...input.prizeRates });
    savePrizeRates(input.prizeRates);
    setDraws(nextDraws);
    saveDraws(nextDraws);

    return {
      ok: true,
      draw: newDraw,
      checkedCount,
      winnersCount,
      totalEstimatedPayout,
    };
  }

  function handleAddPastDrawResult(input: {
    drawGame: DrawGame;
    drawDate: string;
    winningNumber: string;
    prizeAmount: number;
    winnersCount: number;
  }): { ok: true; draw: DrawResult } | { ok: false; error: string } {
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
    const target = tickets.find((t) => t.id === ticketId);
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
      createdAt: new Date().toISOString(),
    };

    if (target.docId) {
      void updateDoc(doc(db, 'tickets', target.docId), {
        paid: true,
        paidAt: today,
      }).catch((err) => {
        console.error('Failed to update payout in Firestore:', err);
      });
    }

    const nextPayouts = [newPayout, ...payouts];
    setPayouts(nextPayouts);
    savePayouts(nextPayouts);

    return { ok: true, payout: newPayout };
  }

  function handleCloseDay(): DayCloseRecord {
    const today = getTodayLocalDate();
    const activeTodayTickets = tickets.filter(
      (t) => t.date === today && t.status !== 'Voided',
    );
    const totalSales = activeTodayTickets.reduce((sum, t) => sum + t.amount, 0);
    const totalPayouts = payouts
      .filter((p) => p.datePaid === today)
      .reduce((sum, p) => sum + p.amountPaid, 0);
    const winnerCount = activeTodayTickets.filter(
      (t) => t.status === 'WINNING',
    ).length;

    const record: DayCloseRecord = {
      id: generateUniqueId('CLS'),
      date: today,
      totalSales,
      totalPayouts,
      profit: totalSales - totalPayouts,
      ticketCount: activeTodayTickets.length,
      winnerCount,
      closedAt: new Date().toISOString(),
    };

    const nextCloses = [record, ...dayCloses];
    setDayCloses(nextCloses);
    saveDayCloses(nextCloses);
    return record;
  }

  function handleSaveLimits(
    next: LimitSettings,
  ): { ok: true } | { ok: false; error: string } {
    if (!Number.isFinite(next.maxBetPerNumber) || next.maxBetPerNumber <= 0) {
      return { ok: false, error: 'Max Bet Per Number must be more than 0.' };
    }
    if (!Number.isFinite(next.dailyLimit) || next.dailyLimit <= 0) {
      return { ok: false, error: 'Daily Limit must be more than 0.' };
    }
    setLimits(next);
    saveLimits(next);
    return { ok: true };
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
            onClick={() => handleTabChange('buy')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md"
          >
            Lottery Ticket
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map(({ id, label }) => {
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
        {activeTab === 'buy' && (
          <BuyTicketScreen
            tickets={tickets}
            limits={limits}
            prizeRates={prizeRates}
            nowMs={nowMs}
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
            tickets={tickets}
            nowMs={nowMs}
            adminUnlocked={adminUnlocked}
            onVoidTicket={handleVoidTicket}
            onDeleteTicket={handleDeleteTicket}
            onPrintTicket={handlePrintTicket}
            onGoBuyTicket={() => handleTabChange('buy')}
          />
        )}

        {activeTab === 'history' && <HistoryCheckerScreen draws={draws} />}

        {activeTab === 'admin' && (
          <AdminScreen
            unlocked={adminUnlocked}
            adminEmail={adminUser?.email ?? ''}
            authChecking={adminAuthChecking}
            authError={adminAuthError}
            onAdminSignIn={handleAdminSignIn}
            onAdminSignOut={handleAdminSignOut}
            tickets={tickets}
            payouts={payouts}
            dayCloses={dayCloses}
            draws={draws}
            limits={limits}
            prizeRates={prizeRates}
            nowMs={nowMs}
            onSaveDrawResult={handleSaveDrawResult}
            onAddPastDrawResult={handleAddPastDrawResult}
            onSavePrizeRates={handleSavePrizeRates}
            onVoidTicket={(ticketId) => handleVoidTicket(ticketId, 'Admin')}
            onPayWinner={handlePayWinner}
            onCloseDay={handleCloseDay}
            onSaveLimits={handleSaveLimits}
            sheetsProps={{
              user: googleUser,
              accessToken: sheetsToken,
              isCheckingAuth,
              spreadsheetId,
              spreadsheetTitle,
              autoSync,
              isSyncing: isSyncingSheets,
              lastSyncMessage,
              syncError,
              onSignIn: handleGoogleSignIn,
              onSignOut: handleGoogleSignOut,
              onCreateSheet: handleCreateSheet,
              onConnectSheet: handleConnectSheet,
              onDisconnectSheet: handleDisconnectSheet,
              onToggleAutoSync: handleToggleAutoSync,
              onSyncAll: handleManualSyncAll,
            }}
          />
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
        <div className="grid h-16 grid-cols-5 items-center">
          {NAV_ITEMS.map(({ id, label, mobileLabel, icon: Icon }) => {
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
