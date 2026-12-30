import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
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
  AuditLogEntry,
  DailySalesRecord,
  MatchTier,
  PayoutRecord,
  TabId,
  Ticket,
  UserRole,
} from '../types';
import {
  SALES_ADMIN_PIN,
  computeAgentTrackerRows,
  computeTrackerTotals,
  formatMoney,
  formatTimeShort,
  getTodayLocalDate,
  normalizeAgentCode,
  roundMoney,
} from '../storage';
import { AdminTrackerPanel } from './AdminTrackerPanel';
import { AdminUsersPanel } from './AdminUsersPanel';

interface SalesAdminScreenProps {
  unlocked: boolean;
  firebaseAdminConnected?: boolean;
  firebaseAdminEmail?: string;
  lockMessage?: string;
  onUnlock: () => void;
  onLock: () => void;
  dailySales: DailySalesRecord[];
  deductions: AdminDeductionRecord[];
  logins: AgentLoginRecord[];
  agents: AgentAccount[];
  isFromLoginGate?: boolean;
  onBackToLogin?: () => void;
  sheetsConnected: boolean;
  sheetsUserEmail: string;
  isSyncingNewSheets: boolean;
  newSheetsMessage: string;
  newSheetsError: string;
  onConnectGoogleSheets: () => Promise<void>;
  onSyncNewSheets: () => Promise<void>;
  onAddAgent: (input: {
    fullName: string;
    agentCode: string;
    pin: string;
    phone: string;
  }) => Promise<
    { ok: true; agent: AgentAccount; synced: boolean } | { ok: false; error: string }
  >;
  onUpdateAgentPin: (
    agentCode: string,
    newPin: string,
  ) => Promise<
    { ok: true; agent: AgentAccount; synced: boolean } | { ok: false; error: string }
  >;
  onToggleAgentStatus: (
    agentCode: string,
    nextStatus: AgentStatus,
  ) => Promise<
    { ok: true; agent: AgentAccount; synced: boolean } | { ok: false; error: string }
  >;
  onRefreshAgentsFromSheets: () => Promise<
    { ok: true; count: number } | { ok: false; error: string }
  >;
  onDeductPayout: (input: {
    dailySalesId: string;
    amount: number;
    winnerName: string;
    game: MatchTier | '';
    note: string;
  }) => Promise<{ ok: true; updated: DailySalesRecord; synced: boolean } | { ok: false; error: string }>;
  onNavigate: (tab: TabId) => void;
  tickets?: Ticket[];
  remittances?: AgentRemittanceRecord[];
  adminTransfers?: AdminTransferRecord[];
  dailyHistory?: AgentDailyHistoryRecord[];
  verifications?: AgentOpeningVerification[];
  nowMs?: number;
  lastAutoCloseDate?: string;
  onVerifyOpening?: (agent: {
    agentKey: string;
    agentCode: string;
    agentName: string;
    openingBalance: number;
  }) => { ok: true } | { ok: false; error: string };
  onRecordRemittance?: (input: {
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
  onPayWinner?: (
    ticketKeyOrId: string,
  ) => { ok: true; payout: PayoutRecord } | { ok: false; error: string };
  onRunEndOfDay?: () => void;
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
}

const GAMES: MatchTier[] = ['Last 2', '3D', '4D', '6D'];

export function SalesAdminScreen({
  unlocked,
  firebaseAdminConnected = false,
  firebaseAdminEmail = '',
  lockMessage,
  onUnlock,
  onLock,
  dailySales,
  deductions,
  logins,
  agents,
  isFromLoginGate = false,
  onBackToLogin,
  sheetsConnected,
  sheetsUserEmail,
  isSyncingNewSheets,
  newSheetsMessage,
  newSheetsError,
  onConnectGoogleSheets,
  onSyncNewSheets,
  onAddAgent,
  onUpdateAgentPin,
  onToggleAgentStatus,
  onRefreshAgentsFromSheets,
  onDeductPayout,
  onNavigate,
  tickets,
  remittances,
  adminTransfers = [],
  dailyHistory,
  verifications,
  nowMs,
  lastAutoCloseDate = '',
  onVerifyOpening,
  onRecordRemittance,
  onRecordAdminTransfer,
  onPayWinner,
  onRunEndOfDay,
  appUsers,
  auditLogs,
  currentUsername = '',
  onCreateAppUser,
  onResetAppUserPin,
  onSetAppUserStatus,
}: SalesAdminScreenProps) {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const [deductAmount, setDeductAmount] = useState('');
  const [deductWinnerName, setDeductWinnerName] = useState('');
  const [deductGame, setDeductGame] = useState<MatchTier>('3D');
  const [deductNote, setDeductNote] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Manage Agents state
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentCode, setNewAgentCode] = useState('');
  const [newAgentPin, setNewAgentPin] = useState('');
  const [newAgentPhone, setNewAgentPhone] = useState('');
  const [isSavingAgent, setIsSavingAgent] = useState(false);
  const [isRefreshingAgents, setIsRefreshingAgents] = useState(false);
  const [editingPinCode, setEditingPinCode] = useState<string | null>(null);
  const [editingPinValue, setEditingPinValue] = useState('');
  const [agentFeedback, setAgentFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const activeSaleId = selectedSaleId || dailySales[0]?.id || '';

  const effectiveNowMs = nowMs ?? Date.now();
  const today = getTodayLocalDate(effectiveNowMs);
  const hasTrackerData = Boolean(tickets && remittances && dailyHistory && verifications);

  const trackerTotals = useMemo(() => {
    if (!tickets || !remittances || !dailyHistory || !verifications) return null;
    return computeTrackerTotals(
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
    );
  }, [today, tickets, agents, remittances, adminTransfers, dailyHistory, verifications]);

  const totals = useMemo(() => {
    if (trackerTotals) {
      return {
        gross: trackerTotals.grossSales,
        commission: trackerTotals.commission,
        net: trackerTotals.netRemit,
        payoutDeducted: trackerTotals.payoutsPaid,
        agentToRemit: trackerTotals.agentToRemit,
        adminToTransferPending: trackerTotals.adminToTransferPending,
        adminTransferred: trackerTotals.adminTransferred,
      };
    }
    let gross = 0;
    let commission = 0;
    let net = 0;
    let payoutDeducted = 0;
    let agentToRemit = 0;
    let adminToTransferPending = 0;
    for (const r of dailySales) {
      gross += r.gross;
      commission += r.commission;
      net += r.net;
      payoutDeducted += r.winnerPayout + r.adminDeductedPayout;
      if (r.amountToRemit > 0) agentToRemit += r.amountToRemit;
      if (r.amountToRemit < 0) adminToTransferPending += Math.abs(r.amountToRemit);
    }
    return {
      gross: roundMoney(gross),
      commission: roundMoney(commission),
      net: roundMoney(net),
      payoutDeducted: roundMoney(payoutDeducted),
      agentToRemit: roundMoney(agentToRemit),
      adminToTransferPending: roundMoney(adminToTransferPending),
      adminTransferred: 0,
    };
  }, [trackerTotals, dailySales]);

  function handlePinSubmit(e: FormEvent) {
    e.preventDefault();
    if (pinInput.trim() !== SALES_ADMIN_PIN) {
      setPinError('Incorrect PIN. Please try again.');
      return;
    }
    setPinError('');
    setPinInput('');
    onUnlock();
  }

  async function handleDeductSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (!activeSaleId) {
      setFeedback({
        type: 'error',
        message: 'No Daily Sales entry selected yet.',
      });
      return;
    }

    const amount = Number(deductAmount);
    if (!deductAmount.trim() || !Number.isFinite(amount) || amount <= 0) {
      setFeedback({
        type: 'error',
        message: 'Please enter a valid payout deduction amount greater than 0.',
      });
      return;
    }

    setIsBusy(true);
    try {
      const res = await onDeductPayout({
        dailySalesId: activeSaleId,
        amount: roundMoney(amount),
        winnerName: deductWinnerName.trim(),
        game: deductGame,
        note: deductNote.trim(),
      });
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      const remitLabel =
        res.updated.amountToRemit < 0
          ? `Admin To Transfer: ${formatMoney(Math.abs(res.updated.amountToRemit))}`
          : `Agent To Remit: ${formatMoney(res.updated.amountToRemit)}`;
      setFeedback({
        type: 'success',
        message: res.synced
          ? `Deducted ${formatMoney(amount)}. New ${remitLabel} (synced to Sheets).`
          : `Deducted ${formatMoney(amount)}. New ${remitLabel}.`,
      });
      setDeductAmount('');
      setDeductWinnerName('');
      setDeductNote('');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAddAgentSubmit(e: FormEvent) {
    e.preventDefault();
    setAgentFeedback(null);

    const fullName = newAgentName.trim();
    const agentCode = normalizeAgentCode(newAgentCode);
    const pin = newAgentPin.trim();
    const phone = newAgentPhone.trim();

    if (fullName.length < 2) {
      setAgentFeedback({ type: 'error', message: 'Please enter agent Full Name.' });
      return;
    }
    if (!agentCode) {
      setAgentFeedback({
        type: 'error',
        message: 'Please enter Agent Code (example: MARIA-001).',
      });
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setAgentFeedback({
        type: 'error',
        message: 'PIN must be exactly 4 digits.',
      });
      return;
    }

    setIsSavingAgent(true);
    try {
      const res = await onAddAgent({ fullName, agentCode, pin, phone });
      if (!res.ok) {
        setAgentFeedback({ type: 'error', message: res.error });
        return;
      }
      setAgentFeedback({
        type: 'success',
        message: res.synced
          ? `Added ${res.agent.fullName} (${res.agent.agentCode}) and saved to Google Sheets Agents tab.`
          : `Added ${res.agent.fullName} (${res.agent.agentCode}) locally. Connect Google Sheets to sync to the Agents tab.`,
      });
      setNewAgentName('');
      setNewAgentCode('');
      setNewAgentPin('');
      setNewAgentPhone('');
    } finally {
      setIsSavingAgent(false);
    }
  }

  async function handleSaveEditedPin(agentCode: string) {
    setAgentFeedback(null);
    const pin = editingPinValue.trim();
    if (!/^\d{4}$/.test(pin)) {
      setAgentFeedback({
        type: 'error',
        message: 'New PIN must be exactly 4 digits.',
      });
      return;
    }
    const res = await onUpdateAgentPin(agentCode, pin);
    if (!res.ok) {
      setAgentFeedback({ type: 'error', message: res.error });
      return;
    }
    setEditingPinCode(null);
    setEditingPinValue('');
    setAgentFeedback({
      type: 'success',
      message: res.synced
        ? `Updated PIN for ${res.agent.agentCode} and saved to Google Sheets Agents tab.`
        : `Updated PIN for ${res.agent.agentCode} locally. Sync Sheets to update the Agents tab.`,
    });
  }

  async function handleToggleStatusClick(agent: AgentAccount) {
    setAgentFeedback(null);
    const nextStatus: AgentStatus =
      agent.status === 'Active' ? 'Inactive' : 'Active';
    const res = await onToggleAgentStatus(agent.agentCode, nextStatus);
    if (!res.ok) {
      setAgentFeedback({ type: 'error', message: res.error });
      return;
    }
    setAgentFeedback({
      type: 'success',
      message: res.synced
        ? `${res.agent.agentCode} is now ${nextStatus} (synced to Google Sheets).`
        : `${res.agent.agentCode} is now ${nextStatus} (saved locally).`,
    });
  }

  async function handleRefreshAgentsClick() {
    setAgentFeedback(null);
    setIsRefreshingAgents(true);
    try {
      const res = await onRefreshAgentsFromSheets();
      if (!res.ok) {
        setAgentFeedback({ type: 'error', message: res.error });
        return;
      }
      setAgentFeedback({
        type: 'success',
        message: `Loaded ${res.count} agent${res.count === 1 ? '' : 's'} from Google Sheets Agents tab.`,
      });
    } finally {
      setIsRefreshingAgents(false);
    }
  }

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-md py-6 sm:py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-center text-2xl font-bold tracking-tight text-blue-950">
            Admin Access
          </h1>
          <p className="mt-1.5 text-center text-sm text-slate-600">
            Enter Admin PIN to manage agents, deduct payouts from Amount To Remit, and sync Daily Sales data to Google Sheets.
          </p>

          {firebaseAdminConnected ? (
            <div className="mt-4 flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                Firebase Admin Connected
                {firebaseAdminEmail ? ` (${firebaseAdminEmail})` : ''}
              </span>
            </div>
          ) : (
            <div className="mt-4 flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>Login as Firebase Admin first.</span>
            </div>
          )}

          {!pinError && lockMessage && (
            <div
              role="status"
              className="mt-5 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-semibold text-amber-900"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{lockMessage}</span>
            </div>
          )}

          {pinError && (
            <div
              role="alert"
              className="mt-5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{pinError}</span>
            </div>
          )}

          <form onSubmit={handlePinSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="sales-admin-pin"
                className="block text-sm font-semibold text-slate-800"
              >
                Admin PIN
              </label>
              <input
                id="sales-admin-pin"
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  if (pinError) setPinError('');
                }}
                placeholder="Enter PIN"
                className="mt-1.5 block min-h-[52px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-center font-mono text-2xl font-bold tracking-[0.28em] text-slate-900 placeholder:tracking-normal placeholder:text-base placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <button
              type="submit"
              className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800"
            >
              Unlock Admin
            </button>
          </form>

          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="mt-4 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Open Full Ticket Admin (Firebase Login)
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {isFromLoginGate && onBackToLogin && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Agent Login
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-blue-950">
            Admin Access
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            {firebaseAdminConnected ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Firebase Admin Connected
                {firebaseAdminEmail ? ` (${firebaseAdminEmail})` : ''}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                <AlertCircle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                Login as Firebase Admin first.
              </button>
            )}
            <span className="text-xs text-slate-500">
              Deduct payouts from Amount To Remit
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isFromLoginGate && onBackToLogin && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Agent Login
            </button>
          )}
          {!isFromLoginGate && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Ticket Admin
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onLock}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Lock
          </button>
        </div>
      </div>

      {/* Summary Stats (matched to Admin Tracker for same date/data) */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7 tabular-nums">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {hasTrackerData ? `Gross Today (${today})` : 'Total Gross'}
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {formatMoney(totals.gross)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Commission (10%)</p>
          <p className="mt-1 font-mono text-xl font-bold text-amber-800">
            {formatMoney(totals.commission)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Net Sales</p>
          <p className="mt-1 font-mono text-xl font-bold text-blue-900">
            {formatMoney(totals.net)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Payouts Paid</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {formatMoney(totals.payoutDeducted)}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <p className="text-xs font-semibold text-emerald-800">Agent To Remit</p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-900">
            {formatMoney(totals.agentToRemit)}
          </p>
        </div>
        <div className="rounded-2xl border border-orange-300 bg-orange-50 p-4">
          <p className="text-xs font-semibold text-orange-800">
            Admin To Transfer Pending
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-red-700">
            {formatMoney(totals.adminToTransferPending)}
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:col-span-1">
          <p className="text-xs font-semibold text-blue-800">Admin Transferred</p>
          <p className="mt-1 font-mono text-xl font-bold text-blue-950">
            {formatMoney(totals.adminTransferred)}
          </p>
        </div>
      </section>

      {tickets &&
        remittances &&
        dailyHistory &&
        verifications &&
        onVerifyOpening &&
        onRecordRemittance &&
        onPayWinner && (
          <AdminTrackerPanel
            tickets={tickets}
            agents={agents}
            remittances={remittances}
            adminTransfers={adminTransfers}
            dailyHistory={dailyHistory}
            verifications={verifications}
            nowMs={effectiveNowMs}
            lastAutoCloseDate={lastAutoCloseDate}
            onVerifyOpening={onVerifyOpening}
            onRecordRemittance={onRecordRemittance}
            onRecordAdminTransfer={onRecordAdminTransfer}
            onPayWinner={onPayWinner}
            onRunEndOfDay={onRunEndOfDay}
          />
        )}

      {appUsers &&
        auditLogs &&
        onCreateAppUser &&
        onResetAppUserPin &&
        onSetAppUserStatus && (
          <AdminUsersPanel
            users={appUsers}
            auditLogs={auditLogs}
            currentUsername={currentUsername}
            nowMs={nowMs ?? Date.now()}
            onCreateUser={onCreateAppUser}
            onResetUserPin={onResetAppUserPin}
            onSetUserStatus={onSetAppUserStatus}
          />
        )}

      {/* Manage Agents Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Manage Agents ({agents.length})
              </h2>
              <p className="text-xs text-slate-600">
                Add agents, edit 4-digit PINs, and toggle Active / Inactive status. Saved to Google Sheets <strong>Agents</strong> tab.
              </p>
            </div>
          </div>

          {sheetsConnected && (
            <button
              type="button"
              disabled={isRefreshingAgents}
              onClick={() => void handleRefreshAgentsClick()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:text-slate-400 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshingAgents ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isRefreshingAgents ? 'Loading…' : 'Load from Sheets'}
            </button>
          )}
        </div>

        {agentFeedback && (
          <div
            role={agentFeedback.type === 'error' ? 'alert' : 'status'}
            className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium ${
              agentFeedback.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {agentFeedback.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{agentFeedback.message}</span>
          </div>
        )}

        {/* Add Agent Form */}
        <form
          onSubmit={handleAddAgentSubmit}
          noValidate
          className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
        >
          <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Agent
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <label
                htmlFor="add-agent-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Full Name
              </label>
              <input
                id="add-agent-name"
                type="text"
                value={newAgentName}
                onChange={(e) => setNewAgentName(e.target.value)}
                placeholder="e.g., Maria Santos"
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="add-agent-code"
                className="block text-xs font-semibold text-slate-700"
              >
                Agent Code
              </label>
              <input
                id="add-agent-code"
                type="text"
                value={newAgentCode}
                onChange={(e) => setNewAgentCode(e.target.value.toUpperCase())}
                placeholder="MARIA-001"
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-semibold uppercase text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="add-agent-pin"
                className="block text-xs font-semibold text-slate-700"
              >
                PIN (4 digits)
              </label>
              <input
                id="add-agent-pin"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={newAgentPin}
                onChange={(e) =>
                  setNewAgentPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="0000"
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-bold tracking-widest text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="add-agent-phone"
                className="block text-xs font-semibold text-slate-700"
              >
                Phone
              </label>
              <input
                id="add-agent-phone"
                type="tel"
                value={newAgentPhone}
                onChange={(e) => setNewAgentPhone(e.target.value)}
                placeholder="09171234567"
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={isSavingAgent}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-400"
            >
              <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isSavingAgent ? 'Saving…' : 'Add Agent'}
            </button>
          </div>
        </form>

        {/* Agent List */}
        {agents.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No agents registered yet. Add an agent above so they can log in.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {agents.map((agent) => {
              const isActive = agent.status === 'Active';
              const isEditingPin = editingPinCode === agent.agentCode;
              return (
                <li
                  key={agent.agentCode}
                  className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-slate-900">
                        {agent.fullName}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                        {agent.agentCode}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-red-50 text-red-800 border border-red-200'
                        }`}
                      >
                        {agent.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                      PIN: <span className="font-mono font-semibold">{agent.pin}</span>
                      {agent.phone ? ` · Phone: ${agent.phone}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isEditingPin ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={editingPinValue}
                          onChange={(e) =>
                            setEditingPinValue(
                              e.target.value.replace(/\D/g, '').slice(0, 4),
                            )
                          }
                          placeholder="4 digits"
                          className="h-9 w-20 rounded-lg border border-slate-300 bg-white px-2 text-center font-mono text-xs font-bold tracking-widest text-slate-900 focus:border-blue-700 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveEditedPin(agent.agentCode)}
                          className="min-h-[36px] rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPinCode(null);
                            setEditingPinValue('');
                          }}
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPinCode(agent.agentCode);
                          setEditingPinValue(agent.pin);
                          setAgentFeedback(null);
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit PIN
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleToggleStatusClick(agent)}
                      className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                        isActive
                          ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      {isActive ? 'Set Inactive' : 'Set Active'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Deduct Payout Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7">
          <h2 className="text-lg font-bold text-slate-900">
            Deduct Payout from Amount To Remit
          </h2>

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

          {dailySales.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              No Daily Sales entries yet. Save a Daily Sales entry first before deducting a payout.
            </p>
          ) : (
            <form onSubmit={handleDeductSubmit} noValidate className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="deduct-sale-select"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Select Daily Sales Entry
                </label>
                <select
                  id="deduct-sale-select"
                  value={activeSaleId}
                  onChange={(e) => setSelectedSaleId(e.target.value)}
                  className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                >
                  {dailySales.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.date} · {r.agentName || 'Agent'} ·{' '}
                      {r.amountToRemit < 0
                        ? `Admin To Transfer: ${formatMoney(Math.abs(r.amountToRemit))}`
                        : `Agent To Remit: ${formatMoney(r.amountToRemit)}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="deduct-amount"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Payout Amount to Deduct
                  </label>
                  <input
                    id="deduct-amount"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={deductAmount}
                    onChange={(e) => setDeductAmount(e.target.value)}
                    placeholder="0"
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 font-mono text-lg font-bold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="deduct-winner-name"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Winner Name (optional)
                  </label>
                  <input
                    id="deduct-winner-name"
                    type="text"
                    value={deductWinnerName}
                    onChange={(e) => setDeductWinnerName(e.target.value)}
                    placeholder="Enter winner name"
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className="block text-sm font-semibold text-slate-800">
                    Game
                  </span>
                  <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
                    {GAMES.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setDeductGame(g)}
                        className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                          deductGame === g
                            ? 'bg-white text-blue-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="deduct-note"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Note (optional)
                  </label>
                  <input
                    id="deduct-note"
                    type="text"
                    value={deductNote}
                    onChange={(e) => setDeductNote(e.target.value)}
                    placeholder="e.g., Paid cash"
                    className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-red-700 px-6 text-base font-semibold text-white transition-colors hover:bg-red-800 disabled:bg-slate-400"
              >
                {isBusy ? 'Deducting…' : 'Deduct Payout from Amount To Remit'}
              </button>
            </form>
          )}

          {deductions.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-500">
                Recent Admin Deductions ({deductions.length})
              </h3>
              <ul className="mt-2 divide-y divide-slate-100 text-xs tabular-nums">
                {deductions.slice(0, 10).map((d) => (
                  <li
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {d.date} · −{formatMoney(d.amount)}{' '}
                        {d.game ? `(${d.game})` : ''}
                      </p>
                      <p className="text-slate-500">
                        {d.winnerName || 'Payout deduction'}
                        {d.note ? ` · ${d.note}` : ''} ·{' '}
                        {formatTimeShort(d.createdAt)}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-slate-700">
                      {formatMoney(d.previousRemit)} → {formatMoney(d.newRemit)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Right Column: New Google Sheets Tabs Sync + Agent Logins */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                Google Sheets (New Data Only)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Syncs only the new tabs: <strong>Agents</strong>,{' '}
              <strong>Daily Sales</strong>, <strong>Admin Deductions</strong>, and{' '}
              <strong>Agent Logins</strong>. Old <strong>Tickets</strong> and{' '}
              <strong>Winning Results</strong> tabs are never changed.
            </p>

            {newSheetsError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{newSheetsError}</span>
              </div>
            )}

            {newSheetsMessage && (
              <div
                role="status"
                className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{newSheetsMessage}</span>
              </div>
            )}

            {sheetsConnected ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-slate-600">
                  Connected{sheetsUserEmail ? ` as ${sheetsUserEmail}` : ''}.
                </p>
                <button
                  type="button"
                  disabled={isSyncingNewSheets}
                  onClick={() => void onSyncNewSheets()}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400"
                >
                  <RefreshCw
                    className={`h-4 w-4 shrink-0 ${isSyncingNewSheets ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {isSyncingNewSheets
                    ? 'Syncing New Tabs…'
                    : 'Sync New Data to Google Sheets'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void onConnectGoogleSheets()}
                className="mt-4 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Connect Google Sheets
              </button>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900">
              Agent Logins ({logins.length})
            </h2>
            {logins.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No agent logins recorded yet.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 text-xs tabular-nums">
                {logins.map((l) => (
                  <li key={l.id} className="py-2.5 first:pt-1 last:pb-0">
                    <p className="font-semibold text-slate-900">
                      {l.fullName}
                      {l.agentCode ? (
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                          {l.agentCode}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-slate-500 font-mono">
                      {l.deviceId} · {l.registeredAt.slice(0, 10)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
