import {
  DEFAULT_LIMITS,
  DEFAULT_PRIZE_RATES,
  DRAW_TIMES,
  type ActiveUserSession,
  type AdminDeductionRecord,
  type AdminTransferRecord,
  type AgentAccount,
  type AgentDailyHistoryRecord,
  type AgentDrawStats,
  type AgentLoginRecord,
  type AgentOpeningVerification,
  type AgentRemittanceRecord,
  type AgentStatus,
  type AgentTrackerRow,
  type AppUser,
  type AuditAction,
  type AuditLogEntry,
  type BetType,
  type BuyTicketDraft,
  type ClosedNumberGame,
  type ClosedNumberRecord,
  type DailySalesRecord,
  type DayCloseRecord,
  type DrawGame,
  type DrawResult,
  type DrawTime,
  type LimitSettings,
  type MatchTier,
  type PayoutRecord,
  type PerUserDailyComputation,
  type PrizeRates,
  type Ticket,
  type TicketBet,
  type BetLimitGameKey,
  type PerGameBetLimits,
  type TicketStatus,
  type UserRole,
  type WinLabel,
} from './types';

export const DRAW_CUTOFF_MINUTES = 15;
export const AGENT_VOID_WINDOW_MS = 3 * 60 * 1000; // 3 minutes
export const ADMIN_VOID_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

export const STORAGE_KEYS = {
  tickets: 'lottery_tickets_v1',
  payouts: 'lottery_payouts_v1',
  dayCloses: 'lottery_day_closes_v1',
  draws: 'lottery_draws_v1',
  limits: 'lottery_limits_v1',
  prizeRates: 'lottery_prize_rates_v3',
  buyDraft: 'lottery_buy_draft_v1',
  historySeeded: 'lottery_history_seeded_v1',
  adminUnlocked: 'lottery_admin_unlocked_v1',
  savedTicketDocIds: 'lottery_saved_ticket_doc_ids_v1',
  dailySales: 'lottery_daily_sales_v1',
  adminDeductions: 'lottery_admin_deductions_v1',
  agentProfile: 'lottery_agent_profile_v1',
  agentLogins: 'lottery_agent_logins_v1',
  agents: 'lottery_agents_v1',
  salesAdminUnlocked: 'lottery_sales_admin_unlocked_v1',
  agentRemittances: 'lottery_agent_remittances_v1',
  agentDailyHistory: 'lottery_agent_daily_history_v1',
  openingVerifications: 'lottery_opening_verifications_v1',
  lastAutoCloseDate: 'lottery_last_auto_close_date_v1',
  appUsers: 'lottery_app_users_v1',
  activeUserSession: 'lottery_active_user_session_v1',
  auditLogs: 'lottery_audit_logs_v1',
  adminTransfers: 'lottery_admin_transfers_v1',
  closedNumbers: 'lottery_closed_numbers_v1',
  closedDates: 'lottery_closed_dates_v1',
} as const;

export const PHILIPPINE_TIME_ZONE = 'Asia/Manila'; // Fixed UTC+8, no DST
const PH_OFFSET_MS = 8 * 60 * 60 * 1000;

export function getPhilippineParts(ms: number): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
} {
  // Shifting epoch by +8h and reading UTC getters always yields exact Asia/Manila wall time.
  const shifted = new Date(ms + PH_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    weekday: shifted.getUTCDay(),
  };
}

export function getTodayLocalDate(nowMs: number = Date.now()): string {
  const { year, month, day } = getPhilippineParts(nowMs);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getDrawHour24(drawTime: DrawTime): number {
  if (drawTime === '2PM') return 14;
  if (drawTime === '5PM') return 17;
  return 21;
}

export function getDrawCutoffLabel(drawTime: DrawTime): string {
  if (drawTime === '2PM') return '1:45 PM';
  if (drawTime === '5PM') return '4:45 PM';
  return '8:45 PM';
}

export interface DrawCutoffInfo {
  drawAtMs: number;
  cutoffAtMs: number;
  msUntilCutoff: number;
  isClosed: boolean;
  cutoffLabel: string;
}

export function getDrawCutoffInfo(
  dateStr: string,
  drawTime: DrawTime,
  nowMs: number = Date.now(),
): DrawCutoffInfo {
  const parts = dateStr.split('-').map(Number);
  const drawAtMs =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? Date.UTC(
          parts[0],
          parts[1] - 1,
          parts[2],
          getDrawHour24(drawTime) - 8, // Convert PHT (UTC+8) to UTC epoch
          0,
          0,
          0,
        )
      : nowMs;
  const cutoffAtMs = drawAtMs - DRAW_CUTOFF_MINUTES * 60 * 1000;
  const msUntilCutoff = Math.max(0, cutoffAtMs - nowMs);
  return {
    drawAtMs,
    cutoffAtMs,
    msUntilCutoff,
    isClosed: nowMs >= cutoffAtMs,
    cutoffLabel: getDrawCutoffLabel(drawTime),
  };
}

export function getFirstOpenDrawTime(
  dateStr: string,
  nowMs: number = Date.now(),
): DrawTime {
  for (const t of DRAW_TIMES) {
    if (!getDrawCutoffInfo(dateStr, t, nowMs).isClosed) {
      return t;
    }
  }
  return '9PM';
}

export function getDefaultDrawTime(): DrawTime {
  return getFirstOpenDrawTime(getTodayLocalDate(), Date.now());
}

export function formatDurationShort(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

export type VoidWindowState = 'agent' | 'admin' | 'locked' | 'voided' | 'settled';

export interface VoidWindowInfo {
  state: VoidWindowState;
  agentRemainingMs: number;
  adminRemainingMs: number;
  cutoffAtMs: number | null;
  agentCanVoid: boolean;
  isBeforeCutoff: boolean;
  isWithinAgentWindow: boolean;
  agentDeadlineType: '3min' | 'cutoff';
}

export function getTicketCutoffMs(ticket: Ticket): number | null {
  if (ticket.cutoffAt) {
    const parsed = new Date(ticket.cutoffAt).getTime();
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  if (ticket.date && ticket.drawTime) {
    const parts = ticket.date.split('-').map(Number);
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      const info = getDrawCutoffInfo(ticket.date, ticket.drawTime, Date.now());
      if (Number.isFinite(info.cutoffAtMs)) {
        return info.cutoffAtMs;
      }
    }
  }
  return null;
}

export function getVoidWindowInfo(
  ticket: Ticket,
  nowMs: number = Date.now(),
): VoidWindowInfo {
  const cutoffAtMs = getTicketCutoffMs(ticket);
  const isBeforeCutoff =
    cutoffAtMs === null || !Number.isFinite(cutoffAtMs) ? true : nowMs < cutoffAtMs;

  if (ticket.status === 'Voided') {
    return {
      state: 'voided',
      agentRemainingMs: 0,
      adminRemainingMs: 0,
      cutoffAtMs,
      agentCanVoid: false,
      isBeforeCutoff,
      isWithinAgentWindow: false,
      agentDeadlineType: '3min',
    };
  }
  if (
    ticket.paid ||
    ticket.status === 'WINNING' ||
    ticket.status === 'Losing'
  ) {
    return {
      state: 'settled',
      agentRemainingMs: 0,
      adminRemainingMs: 0,
      cutoffAtMs,
      agentCanVoid: false,
      isBeforeCutoff,
      isWithinAgentWindow: false,
      agentDeadlineType: '3min',
    };
  }

  const createdMs = new Date(ticket.createdAt).getTime();
  if (!Number.isFinite(createdMs)) {
    return {
      state: 'locked',
      agentRemainingMs: 0,
      adminRemainingMs: 0,
      cutoffAtMs,
      agentCanVoid: false,
      isBeforeCutoff,
      isWithinAgentWindow: false,
      agentDeadlineType: '3min',
    };
  }

  const agentDeadlineMs = createdMs + AGENT_VOID_WINDOW_MS;
  const adminDeadlineMs = createdMs + ADMIN_VOID_WINDOW_MS;
  const hasValidCutoff = cutoffAtMs !== null && Number.isFinite(cutoffAtMs);
  const effectiveAgentDeadlineMs = hasValidCutoff
    ? Math.min(agentDeadlineMs, cutoffAtMs)
    : agentDeadlineMs;

  const isWithinAgentWindow = nowMs < agentDeadlineMs;
  const agentCanVoid = isWithinAgentWindow && isBeforeCutoff;
  const agentDeadlineType: '3min' | 'cutoff' =
    hasValidCutoff && cutoffAtMs < agentDeadlineMs ? 'cutoff' : '3min';

  const agentRemainingMs = Math.max(0, effectiveAgentDeadlineMs - nowMs);
  const adminRemainingMs = Math.max(0, adminDeadlineMs - nowMs);

  if (agentCanVoid) {
    return {
      state: 'agent',
      agentRemainingMs,
      adminRemainingMs,
      cutoffAtMs,
      agentCanVoid: true,
      isBeforeCutoff,
      isWithinAgentWindow,
      agentDeadlineType,
    };
  }
  if (nowMs < adminDeadlineMs) {
    return {
      state: 'admin',
      agentRemainingMs: 0,
      adminRemainingMs,
      cutoffAtMs,
      agentCanVoid: false,
      isBeforeCutoff,
      isWithinAgentWindow,
      agentDeadlineType,
    };
  }
  return {
    state: 'locked',
    agentRemainingMs: 0,
    adminRemainingMs: 0,
    cutoffAtMs,
    agentCanVoid: false,
    isBeforeCutoff,
    isWithinAgentWindow,
    agentDeadlineType,
  };
}

export const MAX_TICKET_PRINTS = 2; // 1 Original + 1 Duplicate

export interface PrintStatusInfo {
  printCount: number;
  canPrint: boolean;
  isDuplicate: boolean;
  label: string;
}

export function getPrintStatus(ticket: Ticket): PrintStatusInfo {
  const printCount =
    typeof ticket.printCount === 'number' && Number.isFinite(ticket.printCount)
      ? Math.max(0, Math.floor(ticket.printCount))
      : 0;
  if (ticket.status === 'Voided') {
    return {
      printCount,
      canPrint: false,
      isDuplicate: false,
      label: 'Voided',
    };
  }
  if (printCount >= MAX_TICKET_PRINTS) {
    return {
      printCount,
      canPrint: false,
      isDuplicate: true,
      label: 'Duplicate Used (Max 1)',
    };
  }
  if (printCount === 1) {
    return {
      printCount,
      canPrint: true,
      isDuplicate: true,
      label: 'Print Duplicate',
    };
  }
  return {
    printCount,
    canPrint: true,
    isDuplicate: false,
    label: 'Print Original',
  };
}

export function getDayOfWeekFromDateString(dateStr: string): number {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return getPhilippineParts(Date.now()).weekday;
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
}

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getDayName(dateStr: string): string {
  return DAY_NAMES[getDayOfWeekFromDateString(dateStr)] ?? '';
}

/**
 * Official schedule per Date + Draw Time (corrected override):
 * - 2PM and 5PM daily: ['3D'] (Last 2 from 3D)
 * - 9PM Mon/Wed/Fri: ['3D', '4D'] (Last 2 from 4D ONLY, NOT 3D)
 * - 9PM Tue/Thu/Sat: ['3D', '6D'] (Last 2 from 6D ONLY, NOT 3D)
 * - 9PM Sunday: ['3D'] (Last 2 from 3D)
 */
export function getScheduledGames(
  dateStr: string,
  drawTime: DrawTime,
): DrawGame[] {
  if (drawTime === '2PM' || drawTime === '5PM') {
    return ['3D'];
  }
  const day = getDayOfWeekFromDateString(dateStr);
  if (day === 1 || day === 3 || day === 5) {
    return ['3D', '4D']; // Mon, Wed, Fri at 9PM
  }
  if (day === 2 || day === 4 || day === 6) {
    return ['3D', '6D']; // Tue, Thu, Sat at 9PM
  }
  return ['3D']; // Sunday at 9PM
}

/**
 * Returns the primary (Last 2 governing) draw game for a given Date + Draw Time.
 * - 2PM / 5PM daily: '3D'
 * - 9PM Mon/Wed/Fri: '4D'
 * - 9PM Tue/Thu/Sat: '6D'
 * - 9PM Sun: '3D'
 */
export function getScheduledGameForSlot(
  dateStr: string,
  drawTime: DrawTime,
): DrawGame {
  return getLast2GoverningGame(dateStr, drawTime);
}

/**
 * Returns the allowed bet digit lengths for a given Date + Draw Time:
 * - 2PM/5PM/Sun 9PM: [2, 3] (3D Exact, Last 2)
 * - 9PM Mon/Wed/Fri: [2, 3, 4] (3D Exact, 4D Exact, Last 2)
 * - 9PM Tue/Thu/Sat: [2, 3, 6] (3D Exact, 6D Exact, Last 2)
 */
export function getAllowedDigitLengths(
  dateStr: string,
  drawTime: DrawTime,
): number[] {
  const games = getScheduledGames(dateStr, drawTime);
  const lengths = [2, 3];
  if (games.includes('4D')) lengths.push(4);
  if (games.includes('6D')) lengths.push(6);
  return lengths;
}

export function getAllowedGamesLabel(
  dateStr: string,
  drawTime: DrawTime,
): string {
  const games = getScheduledGames(dateStr, drawTime);
  if (games.includes('4D')) return '3D Exact, 4D Exact, Last 2 (from 4D)';
  if (games.includes('6D')) return '3D Exact, 6D Exact, Last 2 (from 6D)';
  return '3D Exact, Last 2 (from 3D)';
}

export function getScheduleRuleDescription(
  dateStr: string,
  drawTime: DrawTime,
): string {
  const dayName = getDayName(dateStr);
  const games = getScheduledGames(dateStr, drawTime);
  if (drawTime === '2PM' || drawTime === '5PM') {
    return `3D (${drawTime} daily) · Last 2 from 3D`;
  }
  if (games.includes('4D')) {
    return `3D + 4D (${dayName} 9PM · Mon/Wed/Fri) · Last 2 from 4D only`;
  }
  if (games.includes('6D')) {
    return `3D + 6D (${dayName} 9PM · Tue/Thu/Sat) · Last 2 from 6D only`;
  }
  return `3D (Sunday 9PM) · Last 2 from 3D`;
}

export function getNumberScheduleError(
  num: string,
  dateStr: string,
  drawTime: DrawTime,
  explicitBetType?: BetType,
): string | null {
  if (!/^\d+$/.test(num)) {
    return 'Chosen Number must contain digits only.';
  }
  const games = getScheduledGames(dateStr, drawTime);
  const allowedExactLengths = games.map((g) => getRequiredDigitsForGame(g));
  const dayName = getDayName(dateStr);
  const allowedLabel = getAllowedGamesLabel(dateStr, drawTime);

  if (explicitBetType === 'last2') {
    if (num.length !== 2) {
      return `Last 2 must be exactly 2 digits for ${dayName} ${drawTime}.`;
    }
    return null;
  }

  if (explicitBetType === 'exact') {
    if (!allowedExactLengths.includes(num.length)) {
      return `Exact bet for ${dayName} ${drawTime} must be ${allowedExactLengths.join(' or ')} digits (${games.map((g) => `${g} Exact`).join(', ')}).`;
    }
    return null;
  }

  if (num.length !== 2 && !allowedExactLengths.includes(num.length)) {
    return `Allowed for ${dayName} ${drawTime}: ${allowedLabel}.`;
  }
  return null;
}

/**
 * Which draw governs the "Last 2" auto-match for a given Date + Draw Time:
 * - 2PM / 5PM (every day): 3D
 * - 9PM Mon/Wed/Fri: 4D ONLY (NOT 3D)
 * - 9PM Tue/Thu/Sat: 6D ONLY (NOT 3D)
 * - 9PM Sun: 3D
 */
export function getLast2GoverningGame(
  dateStr: string,
  drawTime: DrawTime,
): DrawGame {
  if (drawTime !== '9PM') return '3D';
  const day = getDayOfWeekFromDateString(dateStr);
  if (day === 1 || day === 3 || day === 5) return '4D';
  if (day === 2 || day === 4 || day === 6) return '6D';
  return '3D';
}

export function isLast2GoverningDraw(
  dateStr: string,
  drawTime: DrawTime,
  drawGame: DrawGame,
): boolean {
  return getLast2GoverningGame(dateStr, drawTime) === drawGame;
}

/**
 * Returns which DrawGame is responsible for checking a specific bet on a given slot.
 * - Last 2 bets -> governing Last 2 game (3D on 2PM/5PM/Sun 9PM; 4D on MWF 9PM; 6D on TThS 9PM)
 * - Exact bets -> 3D for 3-digit, 4D for 4-digit, 6D for 6-digit
 */
export function getBetGoverningGame(
  bet: Pick<TicketBet, 'betType' | 'chosenNumber'>,
  dateStr: string,
  drawTime: DrawTime,
): DrawGame | null {
  if (getBetType(bet) === 'last2') {
    return getLast2GoverningGame(dateStr, drawTime);
  }
  if (bet.chosenNumber.length === 3) return '3D';
  if (bet.chosenNumber.length === 4) return '4D';
  if (bet.chosenNumber.length === 6) return '6D';
  return null;
}

export function getRequiredDigitsForGame(game: DrawGame): number {
  if (game === '4D') return 4;
  if (game === '6D') return 6;
  return 3;
}

export function getGameLabelForNumberLength(length: number): string {
  if (length === 2) return 'Last 2';
  if (length === 3) return '3D Exact';
  if (length === 4) return '4D Exact';
  if (length === 6) return '6D Exact';
  if (length === 5) return 'Not scheduled';
  return '';
}

export function getDayScheduleSummary(dateStr: string): string {
  const dayName = getDayName(dateStr);
  const nineGame = getLast2GoverningGame(dateStr, '9PM');
  if (nineGame === '4D') {
    return `${dayName}: 2PM/5PM 3D Exact + Last 2 (3D) · 9PM 3D Exact + 4D Exact + Last 2 (4D only)`;
  }
  if (nineGame === '6D') {
    return `${dayName}: 2PM/5PM 3D Exact + Last 2 (3D) · 9PM 3D Exact + 6D Exact + Last 2 (6D only)`;
  }
  return `${dayName}: 2PM/5PM/9PM 3D Exact + Last 2 (3D)`;
}

/**
 * Treats 'Active', 'Pending', and 'Partially Voided' (case-insensitive) as the same unchecked status.
 */
export function isUncheckedTicketStatus(status: unknown): boolean {
  if (typeof status !== 'string') return true;
  const s = status.trim().toLowerCase();
  return (
    s === '' ||
    s === 'active' ||
    s === 'pending' ||
    s === 'partially voided'
  );
}

export function normalizeTicketStatusValue(status: unknown): TicketStatus {
  if (typeof status !== 'string') return 'Pending';
  const s = status.trim().toLowerCase();
  if (
    s === 'winning' ||
    s === 'winner' ||
    s === 'winner-exact' ||
    s === 'winner-last2' ||
    s === 'won'
  ) {
    return 'WINNING';
  }
  if (s === 'losing' || s === 'lost' || s === 'lose') {
    return 'Losing';
  }
  if (s === 'voided' || s === 'void') {
    return 'Voided';
  }
  if (s === 'partially voided') {
    return 'Partially Voided';
  }
  if (s === 'pending') {
    return 'Pending';
  }
  return 'Active';
}

function isoToPhilippineDate(iso: string): string | null {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const { year, month, day } = getPhilippineParts(d.getTime());
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  } catch {
    return null;
  }
}

/**
 * Normalizes any draw date representation (YYYY-MM-DD, YYYY/MM/DD, MM/DD/YYYY,
 * ISO timestamp, Firestore Timestamp, Date) into strict YYYY-MM-DD.
 */
export function normalizeDrawDate(value: unknown, fallbackIso?: string): string {
  if (value && typeof value === 'object') {
    if ('toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
      try {
        const d = (value as { toDate: () => Date }).toDate();
        if (!Number.isNaN(d.getTime())) {
          const { year, month, day } = getPhilippineParts(d.getTime());
          return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
      } catch {
        // fall through
      }
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      const { year, month, day } = getPhilippineParts(value.getTime());
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  if (typeof value === 'string') {
    const raw = value.trim();
    if (raw) {
      // Exact YYYY-MM-DD or YYYY-MM-DDTHH:mm... / YYYY-MM-DD HH:mm...
      const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (isoMatch) {
        const y = isoMatch[1];
        const m = isoMatch[2].padStart(2, '0');
        const d = isoMatch[3].padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
      // MM/DD/YYYY or MM-DD-YYYY
      const usMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
      if (usMatch) {
        const m = usMatch[1].padStart(2, '0');
        const d = usMatch[2].padStart(2, '0');
        const y = usMatch[3];
        return `${y}-${m}-${d}`;
      }
      const parsed = isoToPhilippineDate(raw);
      if (parsed) return parsed;
    }
  }

  if (fallbackIso) {
    const parsed = isoToPhilippineDate(fallbackIso);
    if (parsed) return parsed;
  }

  return '';
}

/**
 * Normalizes draw time strings like '2PM', '2 PM', '2:00 PM', '14:00', '2pm',
 * or falls back to Philippine hour of `fallbackIso` (drawAt).
 */
export function normalizeDrawTime(
  value: unknown,
  fallbackIso?: string,
): DrawTime | undefined {
  if (typeof value === 'string') {
    const compact = value.trim().toUpperCase().replace(/\s+/g, '');
    if (
      compact === '2PM' ||
      compact === '2:00PM' ||
      compact === '02:00PM' ||
      compact === '14:00' ||
      compact === '14:00:00' ||
      compact === '2:00' ||
      compact.startsWith('2PM')
    ) {
      return '2PM';
    }
    if (
      compact === '5PM' ||
      compact === '5:00PM' ||
      compact === '05:00PM' ||
      compact === '17:00' ||
      compact === '17:00:00' ||
      compact === '5:00' ||
      compact.startsWith('5PM')
    ) {
      return '5PM';
    }
    if (
      compact === '9PM' ||
      compact === '9:00PM' ||
      compact === '09:00PM' ||
      compact === '21:00' ||
      compact === '21:00:00' ||
      compact === '9:00' ||
      compact.startsWith('9PM')
    ) {
      return '9PM';
    }
  }

  if (fallbackIso) {
    try {
      const d = new Date(fallbackIso);
      if (!Number.isNaN(d.getTime())) {
        const { hour } = getPhilippineParts(d.getTime());
        if (hour === 14) return '2PM';
        if (hour === 17) return '5PM';
        if (hour === 21) return '9PM';
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}

/**
 * Normalizes chosen number to digits-only string, preserving leading zeroes
 * and padding numeric 1-digit Last 2 bets (e.g., 3 -> '03').
 */
export function normalizeChosenNumber(value: unknown, betTypeHint?: unknown): string {
  const isNumeric = typeof value === 'number' && Number.isFinite(value);
  const digits = String(value ?? '').replace(/\D+/g, '');
  if (!digits) return '';
  const hint = typeof betTypeHint === 'string' ? betTypeHint.trim().toLowerCase() : '';
  if (
    isNumeric &&
    digits.length === 1 &&
    (hint === 'last2' || hint === 'last 2' || hint === 'last_2' || hint === 'l2')
  ) {
    return digits.padStart(2, '0');
  }
  return digits;
}

/**
 * Infers bet type cleanly:
 * - 2 digits => ALWAYS 'last2' (even if missing or mistakenly labeled 'exact' in legacy data)
 * - 3, 4, or 6 digits => 'exact'
 * - Otherwise uses betType hint if present
 */
export function getBetType(bet: Pick<TicketBet, 'betType' | 'chosenNumber'>): BetType {
  const num = normalizeChosenNumber(bet.chosenNumber, bet.betType);
  if (num.length === 2) return 'last2';
  if (num.length === 3 || num.length === 4 || num.length === 6) return 'exact';
  const raw = typeof bet.betType === 'string' ? bet.betType.trim().toLowerCase() : '';
  if (raw === 'last2' || raw === 'last 2' || raw === 'last_2' || raw === 'l2') {
    return 'last2';
  }
  return 'exact';
}

export function getBetWinLabel(
  bet: Pick<TicketBet, 'status' | 'winType' | 'matchedTier' | 'betType' | 'chosenNumber'>,
): WinLabel | undefined {
  if (bet.status !== 'WINNING') return undefined;
  if (bet.winType === 'WINNER-EXACT' || bet.winType === 'WINNER-LAST2') {
    return bet.winType;
  }
  if (bet.matchedTier === 'Last 2') return 'WINNER-LAST2';
  if (bet.matchedTier === '3D' || bet.matchedTier === '4D' || bet.matchedTier === '6D') {
    return 'WINNER-EXACT';
  }
  return getBetType(bet) === 'last2' ? 'WINNER-LAST2' : 'WINNER-EXACT';
}

export interface BetEvaluationResult {
  checked: boolean;
  won: boolean;
  matchedTier?: MatchTier;
  winType?: WinLabel;
  prize: number;
}

/**
 * Evaluates a single non-voided bet against a scheduled draw result.
 * Rules:
 * 1. Exact ticket: WINNER-EXACT iff full number === full winningNumber. Else LOST.
 * 2. Last 2 ticket: WINNER-LAST2 iff its 2 digits === winningNumber.slice(-2). Else LOST.
 *    (3D 123 -> 23, 4D 9252 -> 52, 6D 130838 -> 38)
 * 3. Voided stays VOID with 0 payout.
 */
export function evaluateBetAgainstDraw(
  bet: TicketBet,
  drawDate: string,
  drawTime: DrawTime,
  drawGame: DrawGame,
  winningNumber: string,
  rates: PrizeRates,
): BetEvaluationResult {
  if (normalizeTicketStatusValue(bet.status) === 'Voided') {
    return { checked: false, won: false, prize: 0 };
  }

  const normDate = normalizeDrawDate(drawDate);
  const normTime = normalizeDrawTime(drawTime) ?? drawTime;
  const normWinning = sanitizeLotteryNumberInput(winningNumber);
  const normChosen = normalizeChosenNumber(bet.chosenNumber, bet.betType);

  const scheduledGames = getScheduledGames(normDate, normTime);
  if (!scheduledGames.includes(drawGame)) {
    return { checked: false, won: false, prize: 0 };
  }

  const betType = getBetType({ betType: bet.betType, chosenNumber: normChosen });

  if (betType === 'last2') {
    // Last 2 ONLY matches against the governing Last 2 draw:
    // 3D on 2PM/5PM/Sun 9PM; 4D on Mon/Wed/Fri 9PM (NOT 3D); 6D on Tue/Thu/Sat 9PM (NOT 3D).
    if (!isLast2GoverningDraw(normDate, normTime, drawGame)) {
      return { checked: false, won: false, prize: 0 };
    }
    const winLast2 = normWinning.slice(-2);
    const chosenLast2 = normChosen.slice(-2);
    if (normChosen.length >= 2 && chosenLast2 === winLast2) {
      return {
        checked: true,
        won: true,
        matchedTier: 'Last 2',
        winType: 'WINNER-LAST2',
        prize: roundMoney(bet.amount * rates.last2),
      };
    }
    return { checked: true, won: false, prize: 0 };
  }

  // Exact ticket: only evaluated against its own matching game (3D->3D, 4D->4D, 6D->6D).
  const reqDigits = getRequiredDigitsForGame(drawGame);
  if (normChosen.length !== reqDigits) {
    return { checked: false, won: false, prize: 0 };
  }

  if (normChosen === normWinning) {
    return {
      checked: true,
      won: true,
      matchedTier: drawGame,
      winType: 'WINNER-EXACT',
      prize: roundMoney(bet.amount * rates[drawGame]),
    };
  }

  return { checked: true, won: false, prize: 0 };
}

export function formatMoney(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatTimeShort(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('en-PH', {
      timeZone: PHILIPPINE_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function formatPhilippineDateTime(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    const { year, month, day, hour, minute, second } = getPhilippineParts(
      date.getTime(),
    );
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')} PHT`;
  } catch {
    return iso;
  }
}

export function formatPhilippineClock(nowMs: number): string {
  try {
    return `${new Date(nowMs).toLocaleTimeString('en-PH', {
      timeZone: PHILIPPINE_TIME_ZONE,
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })} PHT`;
  } catch {
    return formatPhilippineDateTime(new Date(nowMs).toISOString());
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or privacy mode fallback: state remains live in memory.
  }
}

export function calculateRemainingAmount(bets: TicketBet[]): number {
  return bets.reduce(
    (sum, b) => (b.status === 'Voided' ? sum : sum + (Number(b.amount) || 0)),
    0,
  );
}

export function deriveTicketVoidStatus(
  bets: TicketBet[],
): 'Active' | 'Partially Voided' | 'Voided' {
  if (bets.length > 0 && bets.every((b) => b.status === 'Voided')) {
    return 'Voided';
  }
  if (bets.some((b) => b.status === 'Voided')) {
    return 'Partially Voided';
  }
  return 'Active';
}

export function deriveTicketStatus(bets: TicketBet[]): TicketStatus {
  if (bets.length > 0 && bets.every((b) => b.status === 'Voided')) {
    return 'Voided';
  }
  const activeBets = bets.filter((b) => b.status !== 'Voided');
  if (activeBets.some((b) => b.status === 'WINNING')) return 'WINNING';
  if (
    activeBets.some(
      (b) =>
        b.status === 'Pending' ||
        b.status === 'Active' ||
        b.status === 'Partially Voided',
    )
  ) {
    return bets.some((b) => b.status === 'Voided') ? 'Partially Voided' : 'Active';
  }
  return 'Losing';
}

export function getTicketBets(ticket: Ticket): TicketBet[] {
  if (Array.isArray(ticket.bets) && ticket.bets.length > 0) {
    return ticket.bets;
  }
  return [
    {
      id: `${ticket.id}-B1`,
      chosenNumber: ticket.chosenNumber,
      amount: ticket.amount,
      status: ticket.status,
      prizeWon: ticket.prizeWon,
    },
  ];
}

function normalizeTicket(raw: Ticket): Ticket {
  const rawBets = getTicketBets(raw);
  const bets =
    raw.status === 'Voided'
      ? rawBets.map((b) => ({
          ...b,
          status: 'Voided' as const,
          prizeWon: 0,
          voidedAt: b.voidedAt ?? raw.voidedAt,
          voidedBy: b.voidedBy ?? raw.voidedBy,
        }))
      : rawBets;
  const amount = calculateRemainingAmount(bets);
  const prizeWon = bets.reduce(
    (sum, b) => (b.status === 'Voided' ? sum : sum + (Number(b.prizeWon) || 0)),
    0,
  );
  const status = raw.status === 'Voided' ? 'Voided' : deriveTicketStatus(bets);
  return {
    ...raw,
    chosenNumber: bets[0]?.chosenNumber ?? raw.chosenNumber,
    amount,
    totalAmount: amount,
    prizeWon,
    status,
    bets,
  };
}

export function loadTickets(): Ticket[] {
  const data = readJson<Ticket[]>(STORAGE_KEYS.tickets, []);
  return Array.isArray(data) ? data.map(normalizeTicket) : [];
}

export function saveTickets(tickets: Ticket[]): void {
  writeJson(STORAGE_KEYS.tickets, tickets);
}

export function loadSavedTicketDocIds(): string[] {
  const data = readJson<unknown>(STORAGE_KEYS.savedTicketDocIds, []);
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of data) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        ids.push(trimmed);
      }
    }
  }
  return ids;
}

export function saveTicketDocId(docId: string): string[] {
  const trimmed = docId.trim();
  if (!trimmed) return loadSavedTicketDocIds();
  const existing = loadSavedTicketDocIds().filter((id) => id !== trimmed);
  const next = [trimmed, ...existing];
  writeJson(STORAGE_KEYS.savedTicketDocIds, next);
  return next;
}

export function removeSavedTicketDocId(docId: string): string[] {
  const trimmed = docId.trim();
  const next = loadSavedTicketDocIds().filter((id) => id !== trimmed);
  writeJson(STORAGE_KEYS.savedTicketDocIds, next);
  return next;
}

export function loadPayouts(): PayoutRecord[] {
  const data = readJson<PayoutRecord[]>(STORAGE_KEYS.payouts, []);
  return Array.isArray(data) ? data : [];
}

export function savePayouts(payouts: PayoutRecord[]): void {
  writeJson(STORAGE_KEYS.payouts, payouts);
}

export function loadDayCloses(): DayCloseRecord[] {
  const data = readJson<DayCloseRecord[]>(STORAGE_KEYS.dayCloses, []);
  return Array.isArray(data) ? data : [];
}

export function saveDayCloses(records: DayCloseRecord[]): void {
  writeJson(STORAGE_KEYS.dayCloses, records);
}

export const SEED_DRAW_HISTORY: DrawResult[] = [
  {
    id: 'HIST-6D-2026-11-21',
    drawDate: '2026-11-21',
    drawGame: '6D',
    winningNumber: '130838',
    prizeAmount: 4883976,
    winnersCount: 2,
    checkedCount: 0,
    isManualHistory: true,
    savedAt: '2026-11-21T21:00:00.000Z',
  },
  {
    id: 'HIST-6D-2026-11-19',
    drawDate: '2026-11-19',
    drawGame: '6D',
    winningNumber: '000000',
    prizeAmount: 9422122.8,
    winnersCount: 0,
    checkedCount: 0,
    isManualHistory: true,
    savedAt: '2026-11-19T21:00:00.000Z',
  },
  {
    id: 'HIST-6D-2026-12-22',
    drawDate: '2026-12-22',
    drawGame: '6D',
    winningNumber: '054054',
    prizeAmount: 1110888.52,
    winnersCount: 0,
    checkedCount: 0,
    isManualHistory: true,
    savedAt: '2026-12-22T21:00:00.000Z',
  },
  {
    id: 'HIST-4D-2026-12-23',
    drawDate: '2026-12-23',
    drawGame: '4D',
    winningNumber: '9252',
    prizeAmount: 40338,
    winnersCount: 21,
    checkedCount: 0,
    isManualHistory: true,
    savedAt: '2026-12-23T21:00:00.000Z',
  },
  {
    id: 'HIST-4D-2026-12-21',
    drawDate: '2026-12-21',
    drawGame: '4D',
    winningNumber: '8159',
    prizeAmount: 25699,
    winnersCount: 36,
    checkedCount: 0,
    isManualHistory: true,
    savedAt: '2026-12-21T21:00:00.000Z',
  },
];

export function loadDraws(): DrawResult[] {
  const data = readJson<DrawResult[]>(STORAGE_KEYS.draws, []);
  const existing = Array.isArray(data) ? data : [];

  let alreadySeeded = false;
  try {
    alreadySeeded = window.localStorage.getItem(STORAGE_KEYS.historySeeded) === 'true';
  } catch {
    alreadySeeded = false;
  }

  if (!alreadySeeded) {
    const existingIds = new Set(existing.map((d) => d.id));
    const merged = [
      ...existing,
      ...SEED_DRAW_HISTORY.filter((seed) => !existingIds.has(seed.id)),
    ];
    writeJson(STORAGE_KEYS.draws, merged);
    try {
      window.localStorage.setItem(STORAGE_KEYS.historySeeded, 'true');
    } catch {
      // Ignore storage restriction errors.
    }
    return merged;
  }

  return existing;
}

export function saveDraws(draws: DrawResult[]): void {
  writeJson(STORAGE_KEYS.draws, draws);
}

export function inferDrawGame(draw: DrawResult): DrawGame | null {
  if (draw.drawGame === '3D' || draw.drawGame === '4D' || draw.drawGame === '6D') {
    return draw.drawGame;
  }
  const len = draw.winningNumber.trim().length;
  if (len === 3) return '3D';
  if (len === 4) return '4D';
  if (len === 6) return '6D';
  return null;
}

export interface DigitFrequencyStat {
  digit: string;
  count: number;
}

export interface PositionFrequencyStat {
  position: number;
  topDigits: string[];
  count: number;
}

export interface GameDigitStats {
  game: DrawGame;
  totalDraws: number;
  totalDigitsDrawn: number;
  overall: DigitFrequencyStat[];
  maxOverallCount: number;
  hotDigits: DigitFrequencyStat[];
  coldDigits: DigitFrequencyStat[];
  byPosition: PositionFrequencyStat[];
}

export function calculateGameDigitStats(
  draws: DrawResult[],
  game: DrawGame,
): GameDigitStats {
  const requiredLen = getRequiredDigitsForGame(game);
  const gameDraws = draws.filter(
    (d) =>
      inferDrawGame(d) === game &&
      d.winningNumber.length === requiredLen &&
      /^\d+$/.test(d.winningNumber),
  );

  const overallCounts = Array.from({ length: 10 }, () => 0);
  const posCounts = Array.from({ length: requiredLen }, () =>
    Array.from({ length: 10 }, () => 0),
  );

  for (const draw of gameDraws) {
    for (let p = 0; p < requiredLen; p += 1) {
      const digit = Number(draw.winningNumber[p]);
      if (Number.isInteger(digit) && digit >= 0 && digit <= 9) {
        overallCounts[digit] += 1;
        posCounts[p][digit] += 1;
      }
    }
  }

  const overall: DigitFrequencyStat[] = overallCounts.map((count, idx) => ({
    digit: String(idx),
    count,
  }));

  const maxOverallCount = Math.max(0, ...overallCounts);
  const totalDigitsDrawn = overallCounts.reduce((sum, n) => sum + n, 0);

  const hotDigits = [...overall]
    .sort((a, b) => b.count - a.count || a.digit.localeCompare(b.digit))
    .slice(0, 3);

  const coldDigits = [...overall]
    .sort((a, b) => a.count - b.count || a.digit.localeCompare(b.digit))
    .slice(0, 3);

  const byPosition: PositionFrequencyStat[] = posCounts.map((counts, idx) => {
    const maxPos = Math.max(0, ...counts);
    const topDigits =
      maxPos > 0
        ? counts
            .map((c, d) => ({ d: String(d), c }))
            .filter((x) => x.c === maxPos)
            .map((x) => x.d)
        : [];
    return {
      position: idx + 1,
      topDigits,
      count: maxPos,
    };
  });

  return {
    game,
    totalDraws: gameDraws.length,
    totalDigitsDrawn,
    overall,
    maxOverallCount,
    hotDigits,
    coldDigits,
    byPosition,
  };
}

export function getGameBetLimitKey(
  chosenNumber: string,
  betType?: BetType,
): BetLimitGameKey {
  const digits = sanitizeLotteryNumberInput(chosenNumber);
  if (betType === 'last2' || digits.length === 2) return 'last2';
  if (digits.length === 4) return '4D';
  if (digits.length === 6) return '6D';
  return '3D';
}

export function getMaxBetForGame(
  limits: LimitSettings,
  gameKey: BetLimitGameKey,
): number {
  const perGame = limits.perGameMaxBet?.[gameKey];
  if (typeof perGame === 'number' && Number.isFinite(perGame) && perGame > 0) {
    return perGame;
  }
  return limits.maxBetPerNumber;
}

export function getNumberBetSlotKey(
  drawTime: DrawTime,
  gameKey: BetLimitGameKey,
  chosenNumber: string,
): string {
  return `${drawTime}|${gameKey}|${sanitizeLotteryNumberInput(chosenNumber)}`;
}

export function buildBetTotalsBySlot(
  tickets: Ticket[],
  dateStr: string,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const t of tickets) {
    const tDate = normalizeDrawDate(t.date || t.drawDate || '');
    if (tDate !== dateStr) continue;
    if (normalizeTicketStatusValue(t.status) === 'Voided') continue;
    const tDraw = normalizeDrawTime(t.drawTime ?? t.draw);
    if (!tDraw) continue;
    for (const b of getTicketBets(t)) {
      if (normalizeTicketStatusValue(b.status) === 'Voided') continue;
      const digits = sanitizeLotteryNumberInput(b.chosenNumber);
      if (!digits) continue;
      const amt = Number(b.amount);
      if (!Number.isFinite(amt) || amt <= 0) continue;
      const gameKey = getGameBetLimitKey(digits, b.betType);
      const slotKey = getNumberBetSlotKey(tDraw, gameKey, digits);
      totals.set(slotKey, roundMoney((totals.get(slotKey) ?? 0) + amt));
    }
  }
  return totals;
}

export interface NumberLimitStatus {
  used: number;
  limit: number;
  remaining: number;
  pct: number;
  state: 'ok' | 'warning' | 'full';
}

export function getNumberLimitStatus(
  used: number,
  maxLimit: number,
): NumberLimitStatus {
  const safeLimit = Number.isFinite(maxLimit) && maxLimit > 0 ? maxLimit : 0;
  const safeUsed = Number.isFinite(used) && used > 0 ? used : 0;
  const remaining = Math.max(0, roundMoney(safeLimit - safeUsed));
  const pct = safeLimit > 0 ? (safeUsed / safeLimit) * 100 : 100;
  const state: 'ok' | 'warning' | 'full' =
    remaining <= 0 || pct >= 100 ? 'full' : pct >= 80 ? 'warning' : 'ok';
  return {
    used: roundMoney(safeUsed),
    limit: safeLimit,
    remaining,
    pct,
    state,
  };
}

export function loadLimits(): LimitSettings {
  const data = readJson<Partial<LimitSettings>>(STORAGE_KEYS.limits, {});
  const maxBetPerNumber =
    typeof data.maxBetPerNumber === 'number' && data.maxBetPerNumber > 0
      ? data.maxBetPerNumber
      : DEFAULT_LIMITS.maxBetPerNumber;
  const dailyLimit =
    typeof data.dailyLimit === 'number' && data.dailyLimit > 0
      ? data.dailyLimit
      : DEFAULT_LIMITS.dailyLimit;
  const rawPerGame = data.perGameMaxBet;
  const pickGame = (k: BetLimitGameKey): number => {
    const val = rawPerGame?.[k];
    return typeof val === 'number' && Number.isFinite(val) && val > 0
      ? val
      : maxBetPerNumber;
  };
  const perGameMaxBet: PerGameBetLimits = {
    '3D': pickGame('3D'),
    '4D': pickGame('4D'),
    '6D': pickGame('6D'),
    last2: pickGame('last2'),
  };
  return { maxBetPerNumber, dailyLimit, perGameMaxBet };
}

export function saveLimits(limits: LimitSettings): void {
  writeJson(STORAGE_KEYS.limits, limits);
}

export function loadPrizeRates(): PrizeRates {
  const existingV3 = readJson<Partial<PrizeRates> | null>(
    STORAGE_KEYS.prizeRates,
    null,
  );
  const pick = (
    source: Partial<PrizeRates>,
    key: keyof PrizeRates,
  ): number => {
    const val = Number(source[key]);
    return Number.isFinite(val) && val >= 1 ? val : DEFAULT_PRIZE_RATES[key];
  };

  if (existingV3) {
    return {
      last2: pick(existingV3, 'last2'),
      '3D': pick(existingV3, '3D'),
      '4D': pick(existingV3, '4D'),
      '6D': pick(existingV3, '6D'),
    };
  }

  // Migrate once from v2 so existing users get the new default 3D=450 (while keeping custom 4D/6D/last2 rates).
  const legacyV2 = readJson<Partial<PrizeRates> | null>(
    'lottery_prize_rates_v2',
    null,
  );
  const migrated: PrizeRates = legacyV2
    ? {
        last2: pick(legacyV2, 'last2'),
        '3D':
          Number(legacyV2['3D']) === 500
            ? DEFAULT_PRIZE_RATES['3D']
            : pick(legacyV2, '3D'),
        '4D': pick(legacyV2, '4D'),
        '6D': pick(legacyV2, '6D'),
      }
    : { ...DEFAULT_PRIZE_RATES };

  writeJson(STORAGE_KEYS.prizeRates, migrated);
  return migrated;
}

export function savePrizeRates(rates: PrizeRates): void {
  writeJson(STORAGE_KEYS.prizeRates, rates);
}

export function loadBuyDraft(): BuyTicketDraft | null {
  const data = readJson<BuyTicketDraft | null>(STORAGE_KEYS.buyDraft, null);
  if (!data || !Array.isArray(data.betRows) || data.betRows.length === 0) {
    return null;
  }
  return data;
}

export function saveBuyDraft(draft: BuyTicketDraft): void {
  writeJson(STORAGE_KEYS.buyDraft, draft);
}

export function clearBuyDraft(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.buyDraft);
  } catch {
    // Ignore storage errors.
  }
}

export function loadAdminUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEYS.adminUnlocked) === 'true';
  } catch {
    return false;
  }
}

export function saveAdminUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      window.sessionStorage.setItem(STORAGE_KEYS.adminUnlocked, 'true');
    } else {
      window.sessionStorage.removeItem(STORAGE_KEYS.adminUnlocked);
    }
  } catch {
    // Ignore storage restriction errors.
  }
}

export function generateTicketId(existingTickets: Ticket[]): string {
  let maxNum = 1000;
  for (const t of existingTickets) {
    const match = /^LT-(\d+)$/.exec(t.id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `LT-${maxNum + 1}`;
}

export function getTicketKey(
  ticket: Pick<Ticket, 'docId' | 'id' | 'createdAt'>,
): string {
  return ticket.docId || `${ticket.id}::${ticket.createdAt}`;
}

export function findTicketByKey(
  tickets: Ticket[],
  ticketKeyOrId: string,
): Ticket | undefined {
  return (
    tickets.find((t) => getTicketKey(t) === ticketKeyOrId) ||
    tickets.find((t) => t.docId === ticketKeyOrId) ||
    tickets.find((t) => t.id === ticketKeyOrId)
  );
}

export function generateUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function sanitizeLotteryNumberInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}

export function isValidLotteryNumber(value: string): boolean {
  return /^\d{2,6}$/.test(value);
}

export const COMMISSION_RATE = 0.1; // 10%
export const SALES_ADMIN_PIN = '1234';

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function loadDailySales(): DailySalesRecord[] {
  const data = readJson<DailySalesRecord[]>(STORAGE_KEYS.dailySales, []);
  return Array.isArray(data) ? data : [];
}

export function saveDailySales(records: DailySalesRecord[]): void {
  writeJson(STORAGE_KEYS.dailySales, records);
}

export function loadAdminDeductions(): AdminDeductionRecord[] {
  const data = readJson<AdminDeductionRecord[]>(STORAGE_KEYS.adminDeductions, []);
  return Array.isArray(data) ? data : [];
}

export function saveAdminDeductions(records: AdminDeductionRecord[]): void {
  writeJson(STORAGE_KEYS.adminDeductions, records);
}

export function normalizeAgentCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

export function normalizeAgentName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function loadAgents(): AgentAccount[] {
  const data = readJson<AgentAccount[]>(STORAGE_KEYS.agents, []);
  if (!Array.isArray(data)) return [];
  return data
    .filter(
      (a) =>
        a &&
        typeof a.agentCode === 'string' &&
        a.agentCode.trim() &&
        typeof a.fullName === 'string' &&
        a.fullName.trim() &&
        typeof a.pin === 'string',
    )
    .map((a) => ({
      ...a,
      agentCode: normalizeAgentCode(a.agentCode),
      fullName: a.fullName.trim(),
      pin: a.pin.trim(),
      phone: typeof a.phone === 'string' ? a.phone.trim() : '',
      status: a.status === 'Inactive' ? 'Inactive' : 'Active',
    }));
}

export function saveAgents(agents: AgentAccount[]): void {
  writeJson(STORAGE_KEYS.agents, agents);
}

export function loadAgentProfile(): AgentLoginRecord | null {
  const data = readJson<AgentLoginRecord | null>(STORAGE_KEYS.agentProfile, null);
  if (
    !data ||
    typeof data.fullName !== 'string' ||
    !data.fullName.trim() ||
    typeof data.agentCode !== 'string' ||
    !data.agentCode.trim()
  ) {
    return null;
  }
  return {
    ...data,
    agentCode: normalizeAgentCode(data.agentCode),
    fullName: data.fullName.trim(),
  };
}

export function saveAgentProfile(profile: AgentLoginRecord): void {
  writeJson(STORAGE_KEYS.agentProfile, profile);
}

export function clearAgentProfile(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.agentProfile);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function loadAgentLogins(): AgentLoginRecord[] {
  const data = readJson<AgentLoginRecord[]>(STORAGE_KEYS.agentLogins, []);
  return Array.isArray(data) ? data : [];
}

export function saveAgentLogins(logins: AgentLoginRecord[]): void {
  writeJson(STORAGE_KEYS.agentLogins, logins);
}

export function getOrCreateDeviceId(): string {
  try {
    const key = 'lottery_device_id_v1';
    const existing = window.localStorage.getItem(key);
    if (existing && existing.trim()) return existing;
    const generated = `DEV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `DEV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  }
}

export function loadSalesAdminUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEYS.salesAdminUnlocked) === 'true';
  } catch {
    return false;
  }
}

export function saveSalesAdminUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      window.sessionStorage.setItem(STORAGE_KEYS.salesAdminUnlocked, 'true');
    } else {
      window.sessionStorage.removeItem(STORAGE_KEYS.salesAdminUnlocked);
    }
  } catch {
    // Ignore storage restriction errors.
  }
}

export interface SalesAdminUnlockSession {
  userId: string;
  username: string;
  unlockedAtMs: number;
  lastActivityMs: number;
}

const TEST_MODE_KEYS = [
  'testMode',
  'test_mode',
  'lottery_test_mode',
  'lottery_test_mode_v1',
];

export function clearAllAdminSessions(): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(STORAGE_KEYS.adminUnlocked);
      window.sessionStorage.removeItem(STORAGE_KEYS.salesAdminUnlocked);
      window.localStorage.removeItem(STORAGE_KEYS.adminUnlocked);
      window.localStorage.removeItem(STORAGE_KEYS.salesAdminUnlocked);
      for (const k of TEST_MODE_KEYS) {
        window.sessionStorage.removeItem(k);
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage restriction errors.
  }
}

// ============================================================================
// VERSION 10 HELPERS: Draw Settling, 10% Commission, Paid Date/Time,
// Carryover Balances, Opening Verification, and Admin Agent Tracker
// ============================================================================

export function formatPaidDateTime(paidAt?: string): string {
  if (!paidAt) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(paidAt.trim())) {
    return paidAt.trim();
  }
  const parsed = new Date(paidAt);
  if (Number.isNaN(parsed.getTime())) {
    return paidAt;
  }
  const { year, month, day, hour, minute } = getPhilippineParts(parsed.getTime());
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} ${hour12}:${String(minute).padStart(2, '0')} ${ampm} PHT`;
}

export function loadAgentRemittances(): AgentRemittanceRecord[] {
  const data = readJson<AgentRemittanceRecord[]>(STORAGE_KEYS.agentRemittances, []);
  return Array.isArray(data) ? data : [];
}

export function saveAgentRemittances(records: AgentRemittanceRecord[]): void {
  writeJson(STORAGE_KEYS.agentRemittances, records);
}

export function loadAdminTransfers(): AdminTransferRecord[] {
  const data = readJson<AdminTransferRecord[]>(STORAGE_KEYS.adminTransfers, []);
  return Array.isArray(data) ? data : [];
}

export function saveAdminTransfers(records: AdminTransferRecord[]): void {
  writeJson(STORAGE_KEYS.adminTransfers, records);
}

export function getPhilippineDateTimeLocalInput(ms: number = Date.now()): string {
  const { year, month, day, hour, minute } = getPhilippineParts(ms);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function parsePhilippineDateTimeLocalToIso(value: string): {
  iso: string;
  date: string;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value.trim());
  if (match) {
    const [, y, m, d, hh, mm] = match;
    const utcMs = Date.UTC(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh) - 8,
      Number(mm),
      0,
      0,
    );
    if (Number.isFinite(utcMs)) {
      return {
        iso: new Date(utcMs).toISOString(),
        date: `${y}-${m}-${d}`,
      };
    }
  }
  const now = Date.now();
  return {
    iso: new Date(now).toISOString(),
    date: getTodayLocalDate(now),
  };
}

export function loadAgentDailyHistory(): AgentDailyHistoryRecord[] {
  const data = readJson<AgentDailyHistoryRecord[]>(STORAGE_KEYS.agentDailyHistory, []);
  return Array.isArray(data) ? data : [];
}

export function saveAgentDailyHistory(records: AgentDailyHistoryRecord[]): void {
  writeJson(STORAGE_KEYS.agentDailyHistory, records);
}

export function loadOpeningVerifications(): AgentOpeningVerification[] {
  const data = readJson<AgentOpeningVerification[]>(STORAGE_KEYS.openingVerifications, []);
  return Array.isArray(data) ? data : [];
}

export function saveOpeningVerifications(records: AgentOpeningVerification[]): void {
  writeJson(STORAGE_KEYS.openingVerifications, records);
}

export function loadLastAutoCloseDate(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.lastAutoCloseDate) ?? '';
  } catch {
    return '';
  }
}

export function saveLastAutoCloseDate(dateStr: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.lastAutoCloseDate, dateStr);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function getAgentKey(agentCode?: string, agentName?: string): string {
  const code = normalizeAgentCode(agentCode ?? '');
  if (code) return code;
  const name = (agentName ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (name) return `NAME:${name}`;
  return 'UNASSIGNED';
}

export function getAgentPreviousBalance(
  agentKey: string,
  dateStr: string,
  dailyHistory: AgentDailyHistoryRecord[],
): number {
  const prior = dailyHistory
    .filter((h) => h.agentKey === agentKey && h.date < dateStr)
    .sort((a, b) => b.date.localeCompare(a.date) || b.closedAt.localeCompare(a.closedAt));
  if (prior.length === 0) return 0;
  return roundMoney(prior[0].remainingBalance);
}

export function findOpeningVerification(
  dateStr: string,
  agentKey: string,
  verifications: AgentOpeningVerification[],
): AgentOpeningVerification | undefined {
  return verifications.find((v) => v.date === dateStr && v.agentKey === agentKey);
}

export function isAgentOpeningVerified(
  dateStr: string,
  agentKey: string,
  verifications: AgentOpeningVerification[],
): boolean {
  return Boolean(findOpeningVerification(dateStr, agentKey, verifications));
}

function emptyDrawStats(): AgentDrawStats {
  return { grossSales: 0, commission: 0, netRemit: 0, ticketCount: 0 };
}

function finalizeDrawStats(rawGross: number, ticketCount: number): AgentDrawStats {
  const grossSales = roundMoney(rawGross);
  const commission = roundMoney(grossSales * COMMISSION_RATE);
  const netRemit = roundMoney(grossSales - commission);
  return { grossSales, commission, netRemit, ticketCount };
}

export function computeDrawSlotTotals(
  tickets: Ticket[],
  dateStr: string,
): Record<DrawTime, AgentDrawStats> & { total: AgentDrawStats } {
  const grossByDraw: Record<DrawTime, number> = { '2PM': 0, '5PM': 0, '9PM': 0 };
  const countByDraw: Record<DrawTime, number> = { '2PM': 0, '5PM': 0, '9PM': 0 };
  let totalGross = 0;
  let totalCount = 0;

  for (const t of tickets) {
    if (t.date !== dateStr || t.status === 'Voided') continue;
    const betSum = calculateRemainingAmount(getTicketBets(t));
    if (betSum <= 0) continue;
    const slot: DrawTime = t.drawTime ?? '2PM';
    grossByDraw[slot] += betSum;
    countByDraw[slot] += 1;
    totalGross += betSum;
    totalCount += 1;
  }

  return {
    '2PM': finalizeDrawStats(grossByDraw['2PM'], countByDraw['2PM']),
    '5PM': finalizeDrawStats(grossByDraw['5PM'], countByDraw['5PM']),
    '9PM': finalizeDrawStats(grossByDraw['9PM'], countByDraw['9PM']),
    total: finalizeDrawStats(totalGross, totalCount),
  };
}

export function computeAgentTrackerRows(params: {
  dateStr: string;
  drawFilter: 'ALL' | DrawTime;
  tickets: Ticket[];
  agents: AgentAccount[];
  remittances: AgentRemittanceRecord[];
  adminTransfers?: AdminTransferRecord[];
  dailyHistory: AgentDailyHistoryRecord[];
  verifications: AgentOpeningVerification[];
  includeAgentKey?: string;
}): AgentTrackerRow[] {
  const {
    dateStr,
    drawFilter,
    tickets,
    agents,
    remittances,
    adminTransfers = [],
    dailyHistory,
    verifications,
    includeAgentKey,
  } = params;

  const metaMap = new Map<
    string,
    { agentKey: string; agentCode: string; agentName: string; status: AgentStatus }
  >();

  for (const a of agents) {
    const key = getAgentKey(a.agentCode, a.fullName);
    metaMap.set(key, {
      agentKey: key,
      agentCode: normalizeAgentCode(a.agentCode),
      agentName: a.fullName.trim(),
      status: a.status,
    });
  }

  for (const t of tickets) {
    if (t.date !== dateStr) continue;
    const key = getAgentKey(t.agentCode, t.agentName);
    if (!metaMap.has(key)) {
      metaMap.set(key, {
        agentKey: key,
        agentCode: normalizeAgentCode(t.agentCode ?? ''),
        agentName:
          t.agentName?.trim() ||
          (t.agentCode ? normalizeAgentCode(t.agentCode) : 'Unassigned Agent'),
        status: 'Active',
      });
    }
  }

  for (const h of dailyHistory) {
    if (!metaMap.has(h.agentKey)) {
      metaMap.set(h.agentKey, {
        agentKey: h.agentKey,
        agentCode: h.agentCode,
        agentName: h.agentName || h.agentCode || 'Agent',
        status: 'Active',
      });
    }
  }

  for (const r of remittances) {
    if (r.date !== dateStr) continue;
    if (!metaMap.has(r.agentKey)) {
      metaMap.set(r.agentKey, {
        agentKey: r.agentKey,
        agentCode: r.agentCode,
        agentName: r.agentName || r.agentCode || 'Agent',
        status: 'Active',
      });
    }
  }

  for (const tr of adminTransfers) {
    if (tr.date !== dateStr) continue;
    if (!metaMap.has(tr.agentKey)) {
      metaMap.set(tr.agentKey, {
        agentKey: tr.agentKey,
        agentCode: tr.agentCode,
        agentName: tr.agentName || tr.agentCode || 'Agent',
        status: 'Active',
      });
    }
  }

  const rows: AgentTrackerRow[] = [];

  for (const meta of metaMap.values()) {
    if (includeAgentKey && meta.agentKey !== includeAgentKey) continue;

    const agentTicketsToday = tickets.filter(
      (t) =>
        t.date === dateStr &&
        getAgentKey(t.agentCode, t.agentName) === meta.agentKey,
    );

    const grossByDraw: Record<DrawTime, number> = { '2PM': 0, '5PM': 0, '9PM': 0 };
    const countByDraw: Record<DrawTime, number> = { '2PM': 0, '5PM': 0, '9PM': 0 };
    let totalGross = 0;
    let totalCount = 0;

    let payoutsPaid = 0;
    let unpaidPayouts = 0;
    let payoutsPaidAllToday = 0;
    let winningCount = 0;
    let unpaidWinningCount = 0;

    for (const t of agentTicketsToday) {
      if (t.status === 'Voided') continue;
      const betSum = calculateRemainingAmount(getTicketBets(t));
      const slot: DrawTime = t.drawTime ?? '2PM';

      if (betSum > 0) {
        grossByDraw[slot] += betSum;
        countByDraw[slot] += 1;
        totalGross += betSum;
        totalCount += 1;
      }

      if (t.status === 'WINNING' && t.prizeWon > 0 && t.paid) {
        payoutsPaidAllToday += t.prizeWon;
      }

      const matchesFilter = drawFilter === 'ALL' || slot === drawFilter;
      if (matchesFilter && t.status === 'WINNING' && t.prizeWon > 0) {
        winningCount += 1;
        if (t.paid) {
          payoutsPaid += t.prizeWon;
        } else {
          unpaidPayouts += t.prizeWon;
          unpaidWinningCount += 1;
        }
      }
    }

    const byDraw: Record<DrawTime, AgentDrawStats> = {
      '2PM': finalizeDrawStats(grossByDraw['2PM'], countByDraw['2PM']),
      '5PM': finalizeDrawStats(grossByDraw['5PM'], countByDraw['5PM']),
      '9PM': finalizeDrawStats(grossByDraw['9PM'], countByDraw['9PM']),
    };
    const totalToday = finalizeDrawStats(totalGross, totalCount);
    const activeStats =
      drawFilter === 'ALL' ? totalToday : byDraw[drawFilter] ?? emptyDrawStats();

    const previousBalance = getAgentPreviousBalance(
      meta.agentKey,
      dateStr,
      dailyHistory,
    );
    const adminTransferred = roundMoney(
      adminTransfers
        .filter((tr) => tr.date === dateStr && tr.agentKey === meta.agentKey)
        .reduce((sum, tr) => sum + (Number(tr.amount) || 0), 0),
    );
    const remitted = roundMoney(
      remittances
        .filter((r) => r.date === dateStr && r.agentKey === meta.agentKey)
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    );

    // Formula:
    // Net Sales = Gross Sales - 10% Commission
    // Balance After Payout = Net Sales - Payouts Paid By Agent
    // Remaining Balance = Previous Balance + Balance After Payout + Admin Transferred - Remitted
    // If Remaining > 0 -> Agent To Remit = Remaining, Admin To Transfer Pending = 0
    // If Remaining < 0 -> Agent To Remit = 0, Admin To Transfer Pending = |Remaining|
    const roundedPayoutsPaidAll = roundMoney(payoutsPaidAllToday);
    const balanceAfterPayout = roundMoney(totalToday.netRemit - roundedPayoutsPaidAll);
    const remainingBalance = roundMoney(
      previousBalance + balanceAfterPayout + adminTransferred - remitted,
    );
    const agentToRemit = remainingBalance > 0 ? remainingBalance : 0;
    const adminToTransferPending =
      remainingBalance < 0 ? roundMoney(Math.abs(remainingBalance)) : 0;

    const verification = findOpeningVerification(
      dateStr,
      meta.agentKey,
      verifications,
    );

    rows.push({
      agentKey: meta.agentKey,
      agentCode: meta.agentCode,
      agentName: meta.agentName,
      status: meta.status,
      grossSales: activeStats.grossSales,
      commission: activeStats.commission,
      netRemit: activeStats.netRemit,
      ticketCount: activeStats.ticketCount,
      payoutsPaid: roundMoney(payoutsPaid),
      unpaidPayouts: roundMoney(unpaidPayouts),
      winningCount,
      unpaidWinningCount,
      balanceAfterPayout,
      adminTransferred,
      agentToRemit,
      adminToTransferPending,
      previousBalance,
      remitted,
      remainingBalance,
      openingVerified: Boolean(verification),
      openingVerifiedAt: verification?.verifiedAt,
      byDraw,
      totalToday,
    });
  }

  return rows.sort(
    (a, b) =>
      b.totalToday.grossSales - a.totalToday.grossSales ||
      Math.abs(b.remainingBalance) - Math.abs(a.remainingBalance) ||
      a.agentName.localeCompare(b.agentName),
  );
}

export interface TrackerTotals {
  grossSales: number;
  commission: number;
  netRemit: number;
  ticketCount: number;
  payoutsPaid: number;
  unpaidPayouts: number;
  balanceAfterPayout: number;
  adminTransferred: number;
  agentToRemit: number;
  adminToTransferPending: number;
  previousBalance: number;
  remitted: number;
  remainingBalance: number;
}

export function computeTrackerTotals(rows: AgentTrackerRow[]): TrackerTotals {
  let grossSales = 0;
  let commission = 0;
  let netRemit = 0;
  let ticketCount = 0;
  let payoutsPaid = 0;
  let unpaidPayouts = 0;
  let balanceAfterPayout = 0;
  let adminTransferred = 0;
  let agentToRemit = 0;
  let adminToTransferPending = 0;
  let previousBalance = 0;
  let remitted = 0;
  let remainingBalance = 0;

  for (const r of rows) {
    grossSales += r.grossSales;
    commission += r.commission;
    netRemit += r.netRemit;
    ticketCount += r.ticketCount;
    payoutsPaid += r.payoutsPaid;
    unpaidPayouts += r.unpaidPayouts;
    balanceAfterPayout += r.balanceAfterPayout;
    adminTransferred += r.adminTransferred;
    agentToRemit += r.agentToRemit;
    adminToTransferPending += r.adminToTransferPending;
    previousBalance += r.previousBalance;
    remitted += r.remitted;
    remainingBalance += r.remainingBalance;
  }

  return {
    grossSales: roundMoney(grossSales),
    commission: roundMoney(commission),
    netRemit: roundMoney(netRemit),
    ticketCount,
    payoutsPaid: roundMoney(payoutsPaid),
    unpaidPayouts: roundMoney(unpaidPayouts),
    balanceAfterPayout: roundMoney(balanceAfterPayout),
    adminTransferred: roundMoney(adminTransferred),
    agentToRemit: roundMoney(agentToRemit),
    adminToTransferPending: roundMoney(adminToTransferPending),
    previousBalance: roundMoney(previousBalance),
    remitted: roundMoney(remitted),
    remainingBalance: roundMoney(remainingBalance),
  };
}

/**
 * Evaluates all non-voided tickets for a draw slot against the newly saved draw result.
 * Once all scheduled games for (drawDate, drawTime) have saved results in `allDrawsAfterSave`,
 * any remaining Pending/Active non-voided bet in that finished draw slot is marked `Losing` (LOST)
 * so ZERO tickets for a finished draw stay PENDING.
 * Draws without saved results yet remain Pending/Active.
 */
export function evaluateTicketsForDrawResult(params: {
  tickets: Ticket[];
  drawDate: string;
  drawTime: DrawTime;
  drawGame: DrawGame;
  winningNumber: string;
  prizeRates: PrizeRates;
  allDrawsAfterSave: DrawResult[];
  recheckSettled?: boolean;
}): {
  updatedTickets: Ticket[];
  changedTickets: Ticket[];
  matchedTicketsCount: number;
  checkedCount: number;
  winnersCount: number;
  lostCount: number;
  exactWinnersCount: number;
  last2WinnersCount: number;
  stillPendingCount: number;
  totalEstimatedPayout: number;
} {
  const {
    tickets,
    drawDate,
    drawTime,
    drawGame,
    winningNumber,
    prizeRates,
    allDrawsAfterSave,
    recheckSettled = true,
  } = params;

  const targetDate = normalizeDrawDate(drawDate);
  const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
  const normWinning = sanitizeLotteryNumberInput(winningNumber);

  const scheduledGames = getScheduledGames(targetDate, targetTime);
  if (!scheduledGames.includes(drawGame)) {
    return {
      updatedTickets: tickets,
      changedTickets: [],
      matchedTicketsCount: 0,
      checkedCount: 0,
      winnersCount: 0,
      lostCount: 0,
      exactWinnersCount: 0,
      last2WinnersCount: 0,
      stillPendingCount: 0,
      totalEstimatedPayout: 0,
    };
  }

  const completedGames = new Set<DrawGame>();
  for (const d of allDrawsAfterSave) {
    if (
      !d.isManualHistory &&
      normalizeDrawDate(d.drawDate) === targetDate &&
      normalizeDrawTime(d.drawTime) === targetTime &&
      d.drawGame
    ) {
      completedGames.add(d.drawGame);
    }
  }
  completedGames.add(drawGame);
  const isSlotComplete = scheduledGames.every((g) => completedGames.has(g));

  let matchedTicketsCount = 0;
  let checkedCount = 0;
  let winnersCount = 0;
  let lostCount = 0;
  let exactWinnersCount = 0;
  let last2WinnersCount = 0;
  let stillPendingCount = 0;
  let totalEstimatedPayout = 0;
  const changedTickets: Ticket[] = [];

  const updatedTickets = tickets.map((ticket) => {
    if (normalizeTicketStatusValue(ticket.status) === 'Voided') return ticket;
    const ticketDate = normalizeDrawDate(
      ticket.date,
      ticket.drawAt ?? ticket.createdAt,
    );
    if (ticketDate !== targetDate) return ticket;
    const ticketTime = normalizeDrawTime(ticket.drawTime, ticket.drawAt);
    if (ticketTime && ticketTime !== targetTime) return ticket;

    matchedTicketsCount += 1;
    const bets = getTicketBets(ticket);
    let anyChanged = false;
    if (!Array.isArray(ticket.bets) || ticket.bets.length === 0) {
      anyChanged = true;
    }

    const nextBets: TicketBet[] = bets.map((bet) => {
      const betStatus = normalizeTicketStatusValue(bet.status);
      if (betStatus === 'Voided') return { ...bet, status: 'Voided' as const };
      const normChosen = normalizeChosenNumber(bet.chosenNumber, bet.betType);
      const isPending = isUncheckedTicketStatus(betStatus);
      if (!isPending && !recheckSettled) {
        return bet;
      }

      const evaluation = evaluateBetAgainstDraw(
        { ...bet, chosenNumber: normChosen, status: betStatus },
        targetDate,
        targetTime,
        drawGame,
        normWinning,
        prizeRates,
      );

      if (evaluation.checked) {
        checkedCount += 1;
        const resolvedBetType = getBetType({
          betType: bet.betType,
          chosenNumber: normChosen,
        });
        if (evaluation.won && evaluation.winType) {
          winnersCount += 1;
          if (evaluation.winType === 'WINNER-EXACT') {
            exactWinnersCount += 1;
          } else {
            last2WinnersCount += 1;
          }
          totalEstimatedPayout += evaluation.prize;
          const nextBet: TicketBet = {
            id: bet.id,
            chosenNumber: normChosen,
            betType: resolvedBetType,
            amount: bet.amount,
            status: 'WINNING',
            prizeWon: evaluation.prize,
            matchedTier: evaluation.matchedTier,
            matchedGame: drawGame,
            winType: evaluation.winType,
          };
          if (
            bet.status !== nextBet.status ||
            bet.chosenNumber !== nextBet.chosenNumber ||
            bet.betType !== nextBet.betType ||
            bet.prizeWon !== nextBet.prizeWon ||
            bet.matchedTier !== nextBet.matchedTier ||
            bet.winType !== nextBet.winType ||
            bet.matchedGame !== nextBet.matchedGame
          ) {
            anyChanged = true;
          }
          return nextBet;
        }

        lostCount += 1;
        const lostBet: TicketBet = {
          id: bet.id,
          chosenNumber: normChosen,
          betType: resolvedBetType,
          amount: bet.amount,
          status: 'Losing',
          prizeWon: 0,
        };
        if (
          bet.status !== 'Losing' ||
          bet.chosenNumber !== lostBet.chosenNumber ||
          bet.betType !== lostBet.betType ||
          bet.prizeWon !== 0 ||
          bet.matchedTier !== undefined ||
          bet.winType !== undefined ||
          bet.matchedGame !== undefined
        ) {
          anyChanged = true;
        }
        return lostBet;
      }

      // If this bet belongs to another required game that isn't entered yet, keep it PENDING.
      // Once ALL required games for this (drawDate, drawTime) have saved results, settle any
      // remaining Active/Pending bet as LOST so zero tickets for a finished slot stay Active/Pending.
      if (isSlotComplete && isPending) {
        anyChanged = true;
        checkedCount += 1;
        lostCount += 1;
        return {
          id: bet.id,
          chosenNumber: normChosen,
          betType: getBetType({ betType: bet.betType, chosenNumber: normChosen }),
          amount: bet.amount,
          status: 'Losing' as const,
          prizeWon: 0,
        };
      }

      if (isPending) {
        stillPendingCount += 1;
      }
      return bet;
    });

    const totalPrize = roundMoney(
      nextBets.reduce(
        (sum, b) => (b.status === 'Voided' ? sum : sum + (Number(b.prizeWon) || 0)),
        0,
      ),
    );
    const remainingAmount = calculateRemainingAmount(nextBets);
    const nextTicketStatus = deriveTicketStatus(nextBets);

    // Crucial: detect top-level status/prize mismatch (e.g. legacy ticket with status='Active'
    // even when bets were already checked) so Firestore is always updated.
    if (
      ticket.status !== nextTicketStatus ||
      roundMoney(Number(ticket.prizeWon) || 0) !== totalPrize ||
      ticket.date !== targetDate ||
      (ticketTime && ticket.drawTime !== targetTime)
    ) {
      anyChanged = true;
    }

    if (!anyChanged) return ticket;

    const nextTicket: Ticket = {
      ...ticket,
      date: targetDate,
      ...(ticketTime ? { drawTime: targetTime } : {}),
      bets: nextBets,
      status: nextTicketStatus,
      amount: remainingAmount,
      totalAmount: remainingAmount,
      prizeWon: totalPrize,
    };
    changedTickets.push(nextTicket);
    return nextTicket;
  });

  return {
    updatedTickets,
    changedTickets,
    matchedTicketsCount,
    checkedCount,
    winnersCount,
    lostCount,
    exactWinnersCount,
    last2WinnersCount,
    stillPendingCount,
    totalEstimatedPayout: roundMoney(totalEstimatedPayout),
  };
}

/**
 * Generates a clear diagnostic explanation when 0 tickets/bets matched a draw check.
 */
export function diagnoseSlotNoMatch(
  tickets: Ticket[],
  drawDate: string,
  drawTime: DrawTime,
): string {
  const targetDate = normalizeDrawDate(drawDate);
  const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
  if (tickets.length === 0) {
    return `0 tickets loaded in app for ${targetDate} ${targetTime}. Check Admin sign-in and Firestore connection.`;
  }

  let sameDateOtherTime = 0;
  let otherDate = 0;
  let voidedSameSlot = 0;
  const sameDateTimes = new Set<string>();
  const sampleDates = new Set<string>();

  for (const t of tickets) {
    const tDate = normalizeDrawDate(t.date, t.drawAt ?? t.createdAt);
    const tTime = normalizeDrawTime(t.drawTime, t.drawAt);
    if (tDate !== targetDate) {
      otherDate += 1;
      if (sampleDates.size < 3 && tDate) sampleDates.add(tDate);
      continue;
    }
    if (tTime && tTime !== targetTime) {
      sameDateOtherTime += 1;
      sameDateTimes.add(tTime);
      continue;
    }
    if (normalizeTicketStatusValue(t.status) === 'Voided') {
      voidedSameSlot += 1;
    }
  }

  const reasons: string[] = [];
  if (voidedSameSlot > 0) reasons.push(`${voidedSameSlot} voided in this slot`);
  if (sameDateOtherTime > 0) {
    reasons.push(
      `${sameDateOtherTime} on ${targetDate} at other draw time(s): ${Array.from(sameDateTimes).join(', ')}`,
    );
  }
  if (otherDate > 0) {
    reasons.push(
      `${otherDate} on other date(s)${sampleDates.size > 0 ? ` (e.g. ${Array.from(sampleDates).join(', ')})` : ''}`,
    );
  }

  return `No tickets matched ${targetDate} ${targetTime} (${tickets.length} total loaded${reasons.length > 0 ? `: ${reasons.join('; ')}` : ''}).`;
}

/**
 * Resets non-voided bets governed by `drawGame` (or all if omitted) on tickets for
 * (drawDate, drawTime) back to Pending when a saved draw result is deleted.
 * - Deleting 3D on Mon/Wed/Fri 9PM resets ONLY 3D Exact bets (leaves 4D Exact & Last 2 alone).
 * - Deleting 4D on Mon/Wed/Fri 9PM resets 4D Exact & Last 2 bets (leaves 3D Exact alone).
 * - Deleting 6D on Tue/Thu/Sat 9PM resets 6D Exact & Last 2 bets (leaves 3D Exact alone).
 * Voided bets remain Voided. Other dates and draw times remain untouched.
 */
export function resetTicketsForDeletedDraw(
  tickets: Ticket[],
  drawDate: string,
  drawTime: DrawTime,
  drawGame?: DrawGame,
): {
  updatedTickets: Ticket[];
  changedTickets: Ticket[];
  resetBetCount: number;
} {
  const targetDate = normalizeDrawDate(drawDate);
  const targetTime = normalizeDrawTime(drawTime) ?? drawTime;
  let resetBetCount = 0;
  const changedTickets: Ticket[] = [];

  const updatedTickets = tickets.map((ticket) => {
    if (normalizeTicketStatusValue(ticket.status) === 'Voided') return ticket;
    const ticketDate = normalizeDrawDate(
      ticket.date,
      ticket.drawAt ?? ticket.createdAt,
    );
    if (ticketDate !== targetDate) return ticket;
    const ticketTime = normalizeDrawTime(ticket.drawTime, ticket.drawAt);
    if (ticketTime && ticketTime !== targetTime) return ticket;

    const bets = getTicketBets(ticket);
    let anyChanged = false;

    const nextBets: TicketBet[] = bets.map((bet) => {
      if (normalizeTicketStatusValue(bet.status) === 'Voided') return bet;
      const normChosen = normalizeChosenNumber(bet.chosenNumber, bet.betType);
      if (drawGame) {
        const governing = getBetGoverningGame(
          { betType: bet.betType, chosenNumber: normChosen },
          targetDate,
          targetTime,
        );
        if (governing !== drawGame && bet.matchedGame !== drawGame) {
          return bet;
        }
      }
      const needsReset =
        bet.status !== 'Pending' ||
        bet.prizeWon !== 0 ||
        bet.matchedTier !== undefined ||
        bet.matchedGame !== undefined ||
        bet.winType !== undefined;
      if (!needsReset) return bet;
      anyChanged = true;
      resetBetCount += 1;
      return {
        id: bet.id,
        chosenNumber: normChosen,
        betType: getBetType({ betType: bet.betType, chosenNumber: normChosen }),
        amount: bet.amount,
        status: 'Pending' as const,
        prizeWon: 0,
      };
    });

    if (!anyChanged) return ticket;

    const remainingAmount = calculateRemainingAmount(nextBets);
    const totalPrize = nextBets.reduce(
      (sum, b) => (b.status === 'Voided' ? sum : sum + (Number(b.prizeWon) || 0)),
      0,
    );
    const nextTicket: Ticket = {
      ...ticket,
      bets: nextBets,
      status: deriveTicketStatus(nextBets),
      amount: remainingAmount,
      totalAmount: remainingAmount,
      prizeWon: roundMoney(totalPrize),
    };
    changedTickets.push(nextTicket);
    return nextTicket;
  });

  return {
    updatedTickets,
    changedTickets,
    resetBetCount,
  };
}

// ============================================================================
// USERNAME + PIN AUTH, LOCKOUT (5 tries -> 10m), 30m AUTO-LOGOUT & AUDIT LOG
// ============================================================================

export const MAX_WRONG_PIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 10 * 60 * 1000; // 10 minutes
export const ADMIN_AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutes on Admin page inactivity
export const INACTIVITY_LOGOUT_MS = 30 * 60 * 1000; // 30 minutes
export const FIRST_ADMIN_USERNAME = 'admin';
const FIRST_ADMIN_INITIAL_PIN = 'CHANGE_ME';

const ADMIN_ONLY_TABS: ReadonlySet<string> = new Set(['sales-admin', 'admin']);

export function isAdminOnlyTab(tab: string): boolean {
  return ADMIN_ONLY_TABS.has(tab);
}

export function isValidSalesAdminUnlock(
  unlock: SalesAdminUnlockSession | null,
  session: ActiveUserSession | null,
  nowMs: number,
): boolean {
  if (!unlock || !session) return false;
  if (session.role !== 'Admin') return false;
  if (unlock.userId !== session.userId) return false;
  if (normalizeUsername(unlock.username) !== normalizeUsername(session.username)) {
    return false;
  }
  if (nowMs - unlock.lastActivityMs >= ADMIN_AUTO_LOCK_MS) return false;
  return true;
}

export function resolveAuthorizedTab<T extends string>(
  requestedTab: T,
  session: ActiveUserSession | null,
  fallbackTab: T,
): { tab: T; denied: boolean } {
  if (!session) {
    return { tab: fallbackTab, denied: isAdminOnlyTab(requestedTab) };
  }
  if (session.role !== 'Admin' && isAdminOnlyTab(requestedTab)) {
    return { tab: fallbackTab, denied: true };
  }
  return { tab: requestedTab, denied: false };
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase().replace(/\s+/g, '');
}

export function generateSaltHex(bytes = 12): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint8Array(bytes);
      crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
}

// Pure JS fallback digest used only if SubtleCrypto is unavailable (e.g., plain HTTP)
function fallbackDigestHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashUserPin(pin: string, salt: string): Promise<string> {
  const payload = `${salt}:${pin}`;
  try {
    if (
      typeof crypto !== 'undefined' &&
      crypto.subtle &&
      typeof TextEncoder !== 'undefined'
    ) {
      const buf = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(payload),
      );
      return Array.from(new Uint8Array(buf), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');
    }
  } catch {
    // Use fallback digest below
  }
  return fallbackDigestHex(payload);
}

export async function verifyUserPin(user: AppUser, rawPin: string): Promise<boolean> {
  const candidate = await hashUserPin(rawPin, user.pinSalt);
  return candidate === user.pinHash;
}

export async function createSeedAdminUser(): Promise<AppUser> {
  const salt = generateSaltHex(12);
  const pinHash = await hashUserPin(FIRST_ADMIN_INITIAL_PIN, salt);
  const nowIso = new Date().toISOString();
  return {
    id: generateUniqueId('USR'),
    name: 'Administrator',
    username: FIRST_ADMIN_USERNAME,
    pinHash,
    pinSalt: salt,
    role: 'Admin',
    status: 'Active',
    mustChangePin: true,
    failedAttempts: 0,
    lockedUntilMs: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function loadAppUsers(): AppUser[] {
  const data = readJson<AppUser[]>(STORAGE_KEYS.appUsers, []);
  if (!Array.isArray(data)) return [];
  return data
    .filter(
      (u) =>
        u &&
        typeof u.id === 'string' &&
        typeof u.username === 'string' &&
        typeof u.pinHash === 'string' &&
        typeof u.pinSalt === 'string',
    )
    .map((u) => ({
      ...u,
      username: normalizeUsername(u.username),
      name: (u.name || u.username).trim(),
      role: u.role === 'Admin' ? 'Admin' : 'Agent',
      status: u.status === 'Blocked' ? 'Blocked' : 'Active',
      mustChangePin: Boolean(u.mustChangePin),
      failedAttempts: Number.isFinite(u.failedAttempts) ? Math.max(0, u.failedAttempts) : 0,
      lockedUntilMs: Number.isFinite(u.lockedUntilMs) ? Math.max(0, u.lockedUntilMs) : 0,
    }));
}

export function saveAppUsers(users: AppUser[]): void {
  writeJson(STORAGE_KEYS.appUsers, users);
}

export function loadActiveUserSession(): ActiveUserSession | null {
  const data = readJson<ActiveUserSession | null>(
    STORAGE_KEYS.activeUserSession,
    null,
  );
  if (
    !data ||
    typeof data.userId !== 'string' ||
    typeof data.username !== 'string' ||
    typeof data.lastActivityMs !== 'number'
  ) {
    return null;
  }
  return {
    ...data,
    username: normalizeUsername(data.username),
    role: data.role === 'Admin' ? 'Admin' : 'Agent',
    mustChangePin: Boolean(data.mustChangePin),
  };
}

export function saveActiveUserSession(session: ActiveUserSession): void {
  writeJson(STORAGE_KEYS.activeUserSession, session);
}

export function clearActiveUserSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.activeUserSession);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function loadAuditLogs(): AuditLogEntry[] {
  const data = readJson<AuditLogEntry[]>(STORAGE_KEYS.auditLogs, []);
  return Array.isArray(data) ? data : [];
}

export function saveAuditLogs(logs: AuditLogEntry[]): void {
  writeJson(STORAGE_KEYS.auditLogs, logs.slice(0, 500));
}

export function createAuditEntry(input: {
  action: AuditAction;
  username: string;
  role: UserRole | 'System';
  targetUsername?: string;
  details: string;
}): AuditLogEntry {
  return {
    id: generateUniqueId('AUD'),
    action: input.action,
    username: input.username,
    role: input.role,
    ...(input.targetUsername ? { targetUsername: input.targetUsername } : {}),
    details: input.details,
    timestamp: new Date().toISOString(),
  };
}

// ---------- Closed Hot Numbers (per game & draw) ----------

export function loadClosedNumbers(): ClosedNumberRecord[] {
  const data = readJson<unknown>(STORAGE_KEYS.closedNumbers, []);
  if (!Array.isArray(data)) return [];
  return data
    .filter(
      (r): r is ClosedNumberRecord =>
        Boolean(r) &&
        typeof r === 'object' &&
        typeof (r as ClosedNumberRecord).id === 'string' &&
        typeof (r as ClosedNumberRecord).number === 'string',
    )
    .map((r) => ({
      id: r.id,
      game: r.game,
      number: sanitizeLotteryNumberInput(r.number),
      drawTime: r.drawTime === '2PM' || r.drawTime === '5PM' || r.drawTime === '9PM' ? r.drawTime : 'ALL',
      closedAt: r.closedAt || new Date().toISOString(),
    }));
}

export function saveClosedNumbers(records: ClosedNumberRecord[]): void {
  writeJson(STORAGE_KEYS.closedNumbers, records);
}

export function getClosedGameForBet(chosenNumber: string, betType?: BetType): ClosedNumberGame | null {
  const digits = sanitizeLotteryNumberInput(chosenNumber);
  if (betType === 'last2' || digits.length === 2) return 'Last 2';
  if (digits.length === 3) return '3D';
  if (digits.length === 4) return '4D';
  if (digits.length === 6) return '6D';
  return null;
}

export function findClosedNumberMatch(
  closedNumbers: ClosedNumberRecord[],
  chosenNumber: string,
  drawTime: DrawTime,
  betType?: BetType,
): ClosedNumberRecord | null {
  const digits = sanitizeLotteryNumberInput(chosenNumber);
  const betGame = getClosedGameForBet(digits, betType);
  if (!digits || !betGame) return null;
  for (const rec of closedNumbers) {
    const recDigits = sanitizeLotteryNumberInput(rec.number);
    const drawMatches = rec.drawTime === 'ALL' || rec.drawTime === drawTime;
    if (!drawMatches) continue;
    if (rec.game === betGame && recDigits === digits) {
      return rec;
    }
  }
  return null;
}

// ---------- Closed / Locked Dates ----------

export function loadClosedDates(): string[] {
  const data = readJson<unknown>(STORAGE_KEYS.closedDates, []);
  if (!Array.isArray(data)) return [];
  return Array.from(
    new Set(
      data.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)),
    ),
  ).sort((a, b) => b.localeCompare(a));
}

export function saveClosedDates(dates: string[]): void {
  writeJson(STORAGE_KEYS.closedDates, Array.from(new Set(dates)).sort((a, b) => b.localeCompare(a)));
}

// ---------- Ticket 30-Minute Admin Void Window ----------

export function getTicketAdminVoidRemainingMs(ticket: Ticket, nowMs: number = Date.now()): number {
  const createdMs = new Date(ticket.createdAtIso ?? ticket.createdAt).getTime();
  if (!Number.isFinite(createdMs)) return 0;
  return Math.max(0, createdMs + ADMIN_VOID_WINDOW_MS - nowMs);
}

export function isTicketAdminVoidAllowed(
  ticket: Ticket,
  closedDates: string[],
  nowMs: number = Date.now(),
): { allowed: boolean; remainingMs: number; reason: string } {
  if (ticket.status === 'Voided') {
    return { allowed: false, remainingMs: 0, reason: 'Already Void' };
  }
  if (closedDates.includes(ticket.date)) {
    return { allowed: false, remainingMs: 0, reason: 'Day Closed' };
  }
  const remainingMs = getTicketAdminVoidRemainingMs(ticket, nowMs);
  if (remainingMs <= 0) {
    return { allowed: false, remainingMs: 0, reason: 'Over 30 min' };
  }
  return { allowed: true, remainingMs, reason: '' };
}

// ---------- Hot Numbers Tracker (Admin only: 3D, 4D, 6D, Last 2) ----------

export interface HotNumberTrackerResult {
  game: ClosedNumberGame;
  topNumbers: { number: string; count: number }[];
  topDigits: { digit: string; count: number }[];
  last10Results: {
    id: string;
    drawDate: string;
    drawTime?: DrawTime;
    winningNumber: string;
  }[];
  totalResults: number;
}

export function getHotNumberStatsForGame(
  draws: DrawResult[],
  game: ClosedNumberGame,
): HotNumberTrackerResult {
  const sorted = [...draws]
    .filter((d) => /^\d+$/.test(sanitizeLotteryNumberInput(d.winningNumber)))
    .sort((a, b) => {
      const byDate = b.drawDate.localeCompare(a.drawDate);
      if (byDate !== 0) return byDate;
      return b.savedAt.localeCompare(a.savedAt);
    });

  const matching: {
    id: string;
    drawDate: string;
    drawTime?: DrawTime;
    winningNumber: string;
  }[] = [];

  for (const d of sorted) {
    const cleanNum = sanitizeLotteryNumberInput(d.winningNumber);
    if (game === 'Last 2') {
      const isLast2Source = d.governsLast2 || (!d.isManualHistory && cleanNum.length >= 2);
      if (isLast2Source && cleanNum.length >= 2) {
        matching.push({
          id: d.id,
          drawDate: d.drawDate,
          drawTime: d.drawTime,
          winningNumber: cleanNum.slice(-2),
        });
      }
    } else {
      const inferred = inferDrawGame(d);
      const reqLen = getRequiredDigitsForGame(game);
      if (inferred === game && cleanNum.length === reqLen) {
        matching.push({
          id: d.id,
          drawDate: d.drawDate,
          drawTime: d.drawTime,
          winningNumber: cleanNum,
        });
      }
    }
  }

  const numCounts = new Map<string, number>();
  const digitCounts = new Map<string, number>();
  for (let i = 0; i <= 9; i += 1) digitCounts.set(String(i), 0);

  for (const item of matching) {
    numCounts.set(item.winningNumber, (numCounts.get(item.winningNumber) ?? 0) + 1);
    for (const ch of item.winningNumber) {
      if (digitCounts.has(ch)) {
        digitCounts.set(ch, (digitCounts.get(ch) ?? 0) + 1);
      }
    }
  }

  const topNumbers = Array.from(numCounts.entries())
    .map(([number, count]) => ({ number, count }))
    .sort((a, b) => b.count - a.count || a.number.localeCompare(b.number))
    .slice(0, 5);

  const topDigits = Array.from(digitCounts.entries())
    .map(([digit, count]) => ({ digit, count }))
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count || a.digit.localeCompare(b.digit))
    .slice(0, 5);

  return {
    game,
    topNumbers,
    topDigits,
    last10Results: matching.slice(0, 10),
    totalResults: matching.length,
  };
}

// ---------- Strict Per-User Daily Computation ----------

function getTicketCanonicalUsername(ticket: Ticket): string {
  const fromUsername = normalizeUsername(ticket.username ?? '');
  if (fromUsername) return fromUsername;
  const fromCode = normalizeUsername(ticket.agentCode ?? '');
  if (fromCode) return fromCode;
  const fromName = normalizeUsername(ticket.agentName ?? '');
  if (fromName) return fromName;
  return 'unassigned';
}

function getHistoryCanonicalUsername(h: AgentDailyHistoryRecord): string {
  const fromCode = normalizeUsername(h.agentCode ?? '');
  if (fromCode) return fromCode;
  const fromName = normalizeUsername(h.agentName ?? '');
  if (fromName) return fromName;
  return normalizeUsername(h.agentKey.replace(/^NAME:/i, '')) || 'unassigned';
}

function getTransferCanonicalUsername(tr: AdminTransferRecord): string {
  const fromCode = normalizeUsername(tr.agentCode ?? '');
  if (fromCode) return fromCode;
  const fromName = normalizeUsername(tr.agentName ?? '');
  if (fromName) return fromName;
  return normalizeUsername(tr.agentKey.replace(/^NAME:/i, '')) || 'unassigned';
}

/**
 * Computes completely separate daily finances for each user/agent.
 * Never merges two users together. Preserves Lea's existing history, tickets, and carryover.
 */
export function computePerUserDailyList(params: {
  dateStr: string;
  appUsers: AppUser[];
  tickets: Ticket[];
  dailyHistory: AgentDailyHistoryRecord[];
  adminTransfers: AdminTransferRecord[];
}): PerUserDailyComputation[] {
  const { dateStr, appUsers, tickets, dailyHistory, adminTransfers } = params;

  const userBuckets = new Map<
    string,
    {
      userKey: string;
      userId?: string;
      username: string;
      displayName: string;
      role: UserRole;
      status: AppUser['status'];
    }
  >();

  // Helper to match existing records belonging to an app user (handles legacy Lea entries)
  const resolveBucketKey = (
    rawUsername: string,
    rawId?: string,
    rawName?: string,
  ): string => {
    const normU = normalizeUsername(rawUsername);
    const normN = normalizeUsername(rawName ?? '');
    if (rawId) {
      const byId = appUsers.find((u) => u.id === rawId);
      if (byId) return byId.username;
    }
    if (normU) {
      const byUsername = appUsers.find((u) => u.username === normU);
      if (byUsername) return byUsername.username;
      const byNameMatch = appUsers.find((u) => normalizeUsername(u.name) === normU);
      if (byNameMatch) return byNameMatch.username;
    }
    if (normN) {
      const byName = appUsers.find((u) => normalizeUsername(u.name) === normN);
      if (byName) return byName.username;
      const byUser = appUsers.find((u) => u.username === normN);
      if (byUser) return byUser.username;
    }
    return normU || normN || 'unassigned';
  };

  // 1. Seed ONLY Agent users from the single app_users list (keep Admin out of sales unless they sold tickets)
  for (const u of appUsers) {
    if (u.role === 'Agent') {
      userBuckets.set(u.username, {
        userKey: u.username,
        userId: u.id,
        username: u.username,
        displayName: u.name.trim() || u.username,
        role: u.role,
        status: u.status,
      });
    }
  }

  // 2. Include any user who has tickets (even legacy users not yet listed in app_users, preserving Lea!)
  for (const t of tickets) {
    const rawU = getTicketCanonicalUsername(t);
    const key = resolveBucketKey(rawU, t.agentId, t.agentName);
    if (!userBuckets.has(key)) {
      const matched = appUsers.find((u) => u.username === key);
      // Skip unassigned if no amount, otherwise show so no ticket is hidden
      const label =
        matched?.name?.trim() ||
        t.agentName?.trim() ||
        t.agentCode?.trim() ||
        (key === 'unassigned' ? 'Unassigned' : key);
      userBuckets.set(key, {
        userKey: key,
        userId: matched?.id ?? t.agentId,
        username: matched?.username ?? key,
        displayName: label,
        role: matched?.role ?? 'Agent',
        status: matched?.status ?? 'Active',
      });
    }
  }

  // 3. Include any user who has saved carryover history
  for (const h of dailyHistory) {
    const rawU = getHistoryCanonicalUsername(h);
    const key = resolveBucketKey(rawU, undefined, h.agentName);
    if (!userBuckets.has(key)) {
      const matched = appUsers.find((u) => u.username === key);
      userBuckets.set(key, {
        userKey: key,
        userId: matched?.id,
        username: matched?.username ?? key,
        displayName: matched?.name?.trim() || h.agentName?.trim() || key,
        role: matched?.role ?? 'Agent',
        status: matched?.status ?? 'Active',
      });
    }
  }

  const results: PerUserDailyComputation[] = [];

  for (const meta of userBuckets.values()) {
    const userTickets = tickets
      .filter((t) => {
        const tDate = normalizeDrawDate(t.date, t.drawAt ?? t.createdAt);
        if (tDate !== dateStr) return false;
        const tKey = resolveBucketKey(
          getTicketCanonicalUsername(t),
          t.agentId,
          t.agentName,
        );
        return tKey === meta.userKey;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const userHistory = dailyHistory
      .filter((h) => {
        const hKey = resolveBucketKey(
          getHistoryCanonicalUsername(h),
          undefined,
          h.agentName,
        );
        return hKey === meta.userKey;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.closedAt.localeCompare(a.closedAt));

    // Previous Carryover (strictly THIS user only, latest history date < selected date)
    const priorHistory = userHistory.filter((h) => h.date < dateStr);
    const latestPrior = priorHistory[0];
    const previousCarryover = latestPrior
      ? Math.max(
          0,
          roundMoney(
            latestPrior.carryoverToNextDay !== undefined
              ? latestPrior.carryoverToNextDay
              : latestPrior.remainingBalance,
          ),
        )
      : 0;

    // Today Gross & Payout (strictly THIS user's non-voided tickets on dateStr)
    let grossRaw = 0;
    let ticketCount = 0;
    let totalPayoutRaw = 0;
    let winningTicketCount = 0;

    for (const t of userTickets) {
      const tStatus = normalizeTicketStatusValue(t.status);
      if (tStatus === 'Voided') continue;
      const amt = calculateRemainingAmount(getTicketBets(t));
      if (amt > 0) {
        grossRaw += amt;
        ticketCount += 1;
      }
      if (tStatus === 'WINNING') {
        const prize = Number(t.prizeWon) || 0;
        if (prize > 0) {
          totalPayoutRaw += prize;
          winningTicketCount += 1;
        }
      }
    }

    const grossSales = roundMoney(grossRaw);
    const commission = roundMoney(grossSales * COMMISSION_RATE);
    const netSales = roundMoney(grossSales - commission);
    const totalPool = roundMoney(previousCarryover + netSales);
    const totalPayout = roundMoney(totalPayoutRaw);

    const addedRecords = adminTransfers
      .filter((tr) => {
        if (tr.date !== dateStr) return false;
        const trKey = resolveBucketKey(
          getTransferCanonicalUsername(tr),
          undefined,
          tr.agentName,
        );
        return trKey === meta.userKey;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const adminAddedAmount = roundMoney(
      addedRecords.reduce((sum, tr) => sum + (Number(tr.amount) || 0), 0),
    );

    const poolPlusAdded = roundMoney(totalPool + adminAddedAmount);
    const shortfall = Math.max(0, roundMoney(totalPayout - poolPlusAdded));
    const carryoverToNextDay = Math.max(0, roundMoney(poolPlusAdded - totalPayout));

    results.push({
      userKey: meta.userKey,
      userId: meta.userId,
      username: meta.username,
      displayName: meta.displayName,
      role: meta.role,
      status: meta.status,
      date: dateStr,
      previousCarryover,
      grossSales,
      commission,
      netSales,
      totalPool,
      totalPayout,
      winningTicketCount,
      ticketCount,
      adminAddedAmount,
      shortfall,
      carryoverToNextDay,
      tickets: userTickets,
      history: userHistory,
      addedRecords,
    });
  }

  // Sort: Lea first if present, then users with activity, then alphabetically
  return results.sort((a, b) => {
    const aIsLea = a.username === 'lea' || a.displayName.toLowerCase() === 'lea';
    const bIsLea = b.username === 'lea' || b.displayName.toLowerCase() === 'lea';
    if (aIsLea && !bIsLea) return -1;
    if (!aIsLea && bIsLea) return 1;
    return a.displayName.localeCompare(b.displayName);
  });
}



