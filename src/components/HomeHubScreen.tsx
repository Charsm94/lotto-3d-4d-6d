import {
  ArrowRight,
  Banknote,
  Calculator,
  Clock,
  FileSpreadsheet,
  History,
  PlusCircle,
  SearchCheck,
  ShieldCheck,
  Ticket as TicketIcon,
  UserCircle2,
} from 'lucide-react';
import {
  DRAW_TIMES,
  type AdminTransferRecord,
  type AgentAccount,
  type AgentDailyHistoryRecord,
  type AgentLoginRecord,
  type AgentOpeningVerification,
  type AgentRemittanceRecord,
  type DailySalesRecord,
  type TabId,
  type Ticket,
} from '../types';
import {
  computeAgentTrackerRows,
  formatMoney,
  formatPhilippineClock,
  getAgentKey,
  getTodayLocalDate,
} from '../storage';

interface HomeHubScreenProps {
  agentProfile: AgentLoginRecord | null;
  isAdmin: boolean;
  dailySales: DailySalesRecord[];
  tickets: Ticket[];
  agents: AgentAccount[];
  remittances: AgentRemittanceRecord[];
  adminTransfers?: AdminTransferRecord[];
  dailyHistory: AgentDailyHistoryRecord[];
  verifications: AgentOpeningVerification[];
  ticketCount: number;
  nowMs: number;
  onNavigate: (tab: TabId) => void;
  onEditName: () => void;
}

export function HomeHubScreen({
  agentProfile,
  isAdmin,
  dailySales,
  tickets,
  agents,
  remittances,
  adminTransfers = [],
  dailyHistory,
  verifications,
  ticketCount,
  nowMs,
  onNavigate,
  onEditName,
}: HomeHubScreenProps) {
  const today = getTodayLocalDate(nowMs);
  const phClock = formatPhilippineClock(nowMs);
  const latestSale = dailySales[0] ?? null;

  const agentKey = getAgentKey(agentProfile?.agentCode, agentProfile?.fullName);
  const agentRow =
    computeAgentTrackerRows({
      dateStr: today,
      drawFilter: 'ALL',
      tickets,
      agents,
      remittances,
      adminTransfers,
      dailyHistory,
      verifications,
      includeAgentKey: agentKey,
    })[0] ?? null;

  const primaryActions: {
    tab: TabId;
    title: string;
    subtitle: string;
    icon: typeof PlusCircle;
    accent: string;
  }[] = [
    {
      tab: 'buy',
      title: 'Buy Ticket',
      subtitle: 'Issue 2D / 3D / 4D / 6D tickets & print',
      icon: PlusCircle,
      accent: 'bg-blue-50 text-blue-700',
    },
    {
      tab: 'tickets',
      title: 'Tickets',
      subtitle: `View saved tickets (${ticketCount}) & per-line void`,
      icon: TicketIcon,
      accent: 'bg-indigo-50 text-indigo-700',
    },
    {
      tab: 'check',
      title: 'Check',
      subtitle: 'Quick check numbers against history & tickets',
      icon: SearchCheck,
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      tab: 'calculator',
      title: 'Calculator',
      subtitle: 'Prize payout & 10% commission calculator',
      icon: Calculator,
      accent: 'bg-amber-50 text-amber-700',
    },
    {
      tab: 'daily-sales',
      title: 'Daily Sales',
      subtitle: 'Gross − 10% = Net − Payout = Remit',
      icon: FileSpreadsheet,
      accent: 'bg-cyan-50 text-cyan-700',
    },
    ...(isAdmin
      ? [
          {
            tab: 'sales-admin' as TabId,
            title: 'Admin Access',
            subtitle: 'Manage agents & deduct payout from remit',
            icon: ShieldCheck,
            accent: 'bg-yellow-100 text-blue-900',
          },
        ]
      : []),
  ];

  const existingTools: {
    tab: TabId;
    title: string;
    subtitle: string;
    icon: typeof History;
  }[] = [
    {
      tab: 'history',
      title: 'History Checker',
      subtitle: 'Full draw history, hot & cold digit charts',
      icon: History,
    },
    {
      tab: 'payouts',
      title: 'Payouts',
      subtitle: 'Recorded ticket prize payouts',
      icon: Banknote,
    },
    ...(isAdmin
      ? [
          {
            tab: 'admin' as TabId,
            title: 'Ticket Admin (Firebase)',
            subtitle: 'Draw results, limits, prize rates & Sheets',
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* Header Greeting */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {agentProfile ? `Hello, ${agentProfile.fullName}` : 'Lotto Check PH'}
              </h1>
              {agentProfile?.agentCode && (
                <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-blue-800 border border-blue-200">
                  {agentProfile.agentCode}
                </span>
              )}
            </div>
            <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-blue-700 tabular-nums">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Philippine Time: {phClock} ({today})
            </p>
          </div>
          <button
            type="button"
            onClick={onEditName}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <UserCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {agentProfile ? 'Log Out' : 'Login'}
          </button>
        </div>

        {latestSale && (
          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 text-sm tabular-nums sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">
                Latest Gross ({latestSale.date})
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-slate-900">
                {formatMoney(latestSale.gross)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">Net (after 10%)</p>
              <p className="mt-0.5 font-mono text-base font-bold text-slate-900">
                {formatMoney(latestSale.net)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">Winner Payout</p>
              <p className="mt-0.5 font-mono text-base font-bold text-red-700">
                {formatMoney(latestSale.winnerPayout + latestSale.adminDeductedPayout)}
              </p>
            </div>
            <div
              className={`rounded-xl px-3.5 py-2.5 ${
                latestSale.amountToRemit < 0
                  ? 'border border-orange-300 bg-orange-50'
                  : 'bg-emerald-50'
              }`}
            >
              <p
                className={`text-[11px] font-medium ${
                  latestSale.amountToRemit < 0 ? 'text-orange-800' : 'text-emerald-800'
                }`}
              >
                {latestSale.amountToRemit < 0 ? 'Admin To Transfer' : 'Agent To Remit'}
              </p>
              <p
                className={`mt-0.5 font-mono text-base font-bold ${
                  latestSale.amountToRemit < 0 ? 'text-red-700' : 'text-emerald-900'
                }`}
              >
                {formatMoney(Math.abs(latestSale.amountToRemit))}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Version 10: Agent Sales Today (per draw + TOTAL TODAY + 10% Commission + Carryover) */}
      {agentRow && (
        <section
          aria-label="My sales today"
          className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-blue-950">
                My Sales Today ({today})
              </h2>
              <p className="text-xs text-slate-600">
                Gross Sales − 10% Commission = Net Remit (voids excluded)
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                agentRow.openingVerified
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : agentRow.previousBalance > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Opening:{' '}
              {agentRow.openingVerified
                ? 'Verified'
                : agentRow.previousBalance > 0
                  ? 'Not Verified'
                  : 'Ready'}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4 tabular-nums">
            {DRAW_TIMES.map((slot) => {
              const s = agentRow.byDraw[slot];
              return (
                <div
                  key={slot}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <p className="text-[11px] font-bold text-slate-700">
                    {slot} · {s.ticketCount} tix
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                    Gross {formatMoney(s.grossSales)}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Comm {formatMoney(s.commission)} · Net{' '}
                    <strong className="text-emerald-800">
                      {formatMoney(s.netRemit)}
                    </strong>
                  </p>
                </div>
              );
            })}
            <div className="rounded-xl border border-blue-300 bg-blue-50 p-3">
              <p className="text-[11px] font-bold text-blue-900">
                TOTAL TODAY · {agentRow.totalToday.ticketCount} tix
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-blue-950">
                Gross {formatMoney(agentRow.totalToday.grossSales)}
              </p>
              <p className="text-[11px] text-blue-900">
                Comm {formatMoney(agentRow.totalToday.commission)} · Net{' '}
                <strong>{formatMoney(agentRow.totalToday.netRemit)}</strong>
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 tabular-nums text-xs">
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">Previous Balance</p>
              <p className="font-mono text-sm font-bold text-slate-900">
                {agentRow.previousBalance < 0 ? (
                  <span className="text-orange-700">
                    Admin owed {formatMoney(Math.abs(agentRow.previousBalance))}
                  </span>
                ) : (
                  formatMoney(agentRow.previousBalance)
                )}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">Payouts Paid</p>
              <p className="font-mono text-sm font-bold text-slate-900">
                {formatMoney(agentRow.payoutsPaid)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2">
              <p className="text-[11px] font-medium text-emerald-800">Agent To Remit</p>
              <p className="font-mono text-sm font-bold text-emerald-900">
                {formatMoney(agentRow.agentToRemit)}
              </p>
            </div>
            <div className="rounded-xl border border-orange-300 bg-orange-50 px-3 py-2">
              <p className="text-[11px] font-medium text-orange-800">
                Admin To Transfer Pending
              </p>
              <p className="font-mono text-sm font-bold text-red-700">
                {formatMoney(agentRow.adminToTransferPending)}
              </p>
            </div>
            <div className="rounded-xl bg-blue-50 px-3 py-2">
              <p className="text-[11px] text-blue-800">Admin Transferred</p>
              <p className="font-mono text-sm font-bold text-blue-950">
                {formatMoney(agentRow.adminTransferred)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">Remitted</p>
              <p className="font-mono text-sm font-bold text-slate-900">
                {formatMoney(agentRow.remitted)}
              </p>
            </div>
          </div>
          <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">Remaining Balance</span>
            <span
              className={`font-mono text-sm font-bold ${
                agentRow.remainingBalance < 0
                  ? 'text-orange-700'
                  : agentRow.remainingBalance > 0
                    ? 'text-emerald-800'
                    : 'text-slate-600'
              }`}
            >
              {agentRow.remainingBalance < 0
                ? `Admin To Transfer ${formatMoney(Math.abs(agentRow.remainingBalance))}`
                : agentRow.remainingBalance > 0
                  ? `Agent To Remit ${formatMoney(agentRow.remainingBalance)}`
                  : `Settled ${formatMoney(0)}`}
            </span>
          </div>
        </section>
      )}

      {/* Main Pages Grid */}
      <section aria-label="Quick navigation">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {primaryActions.map(({ tab, title, subtitle, icon: Icon, accent }) => (
            <button
              key={tab}
              type="button"
              onClick={() => onNavigate(tab)}
              className="group flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/20 sm:p-5"
            >
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${accent}`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {title}
                  </h2>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Existing Pages Shortcut Strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-slate-900">More Tools</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {existingTools.map(({ tab, title, subtitle, icon: Icon }) => (
            <button
              key={tab}
              type="button"
              onClick={() => onNavigate(tab)}
              className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors first:pt-1 last:pb-0 hover:text-blue-700"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {title}
                  </p>
                  <p className="truncate text-xs text-slate-500">{subtitle}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
