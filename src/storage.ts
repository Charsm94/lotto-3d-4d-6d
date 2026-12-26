import {
  DEFAULT_LIMITS,
  DEFAULT_PRIZE_RATES,
  DRAW_TIMES,
  type BuyTicketDraft,
  type DayCloseRecord,
  type DrawGame,
  type DrawResult,
  type DrawTime,
  type LimitSettings,
  type MatchTier,
  type PayoutRecord,
  type PrizeRates,
  type Ticket,
  type TicketBet,
  type TicketStatus,
} from './types';

export const DRAW_CUTOFF_MINUTES = 30;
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
} as const;

export const PHILIPPINE_TIME_ZONE = 'Asia/Manila'; // Fixed UTC+8, no DST
const PH_OFFSET_MS = 8 * 60 * 60 * 1000;

function getPhilippineParts(ms: number): {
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
  if (drawTime === '2PM') return '1:30 PM';
  if (drawTime === '5PM') return '4:30 PM';
  return '8:30 PM';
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
}

export function getVoidWindowInfo(
  ticket: Ticket,
  nowMs: number = Date.now(),
): VoidWindowInfo {
  if (ticket.status === 'Voided') {
    return { state: 'voided', agentRemainingMs: 0, adminRemainingMs: 0 };
  }
  if (ticket.status !== 'Pending' || ticket.paid) {
    return { state: 'settled', agentRemainingMs: 0, adminRemainingMs: 0 };
  }
  const createdMs = new Date(ticket.createdAt).getTime();
  if (!Number.isFinite(createdMs)) {
    return { state: 'locked', agentRemainingMs: 0, adminRemainingMs: 0 };
  }
  const ageMs = Math.max(0, nowMs - createdMs);
  const agentRemainingMs = Math.max(0, AGENT_VOID_WINDOW_MS - ageMs);
  const adminRemainingMs = Math.max(0, ADMIN_VOID_WINDOW_MS - ageMs);

  if (ageMs < AGENT_VOID_WINDOW_MS) {
    return { state: 'agent', agentRemainingMs, adminRemainingMs };
  }
  if (ageMs < ADMIN_VOID_WINDOW_MS) {
    return { state: 'admin', agentRemainingMs: 0, adminRemainingMs };
  }
  return { state: 'locked', agentRemainingMs: 0, adminRemainingMs: 0 };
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
 * Daily schedule:
 * - 3D: Every day at 2PM, 5PM, 9PM
 * - 4D: Monday, Wednesday, Friday at 9PM only
 * - 6D: Tuesday, Thursday, Saturday at 9PM only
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
 * Returns the allowed bet digit lengths for a given Date + Draw Time.
 * - Last 2 (2 digits) and 3D (3 digits) are always allowed.
 * - 4D (4 digits) is only allowed when 4D is scheduled (Mon/Wed/Fri 9PM).
 * - 6D (6 digits) is only allowed when 6D is scheduled (Tue/Thu/Sat 9PM).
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
  const labels = ['Last 2 (2d)', '3D (3d)'];
  if (games.includes('4D')) labels.push('4D (4d)');
  if (games.includes('6D')) labels.push('6D (6d)');
  return labels.join(', ');
}

export function getNumberScheduleError(
  num: string,
  dateStr: string,
  drawTime: DrawTime,
): string | null {
  if (!/^\d{2,6}$/.test(num)) {
    return 'Chosen Number must be valid digits (Last 2, 3D, or scheduled 4D/6D).';
  }
  const len = num.length;
  const scheduled = getScheduledGames(dateStr, drawTime);
  const dayName = getDayName(dateStr);

  if (len === 4 && !scheduled.includes('4D')) {
    return `4D is not scheduled for ${dayName} ${drawTime}. 4D only runs Mon, Wed, Fri at 9PM.`;
  }
  if (len === 6 && !scheduled.includes('6D')) {
    return `6D is not scheduled for ${dayName} ${drawTime}. 6D only runs Tue, Thu, Sat at 9PM.`;
  }
  if (len === 5) {
    return `5-digit bets are not scheduled. Allowed for ${dayName} ${drawTime}: ${getAllowedGamesLabel(dateStr, drawTime)}.`;
  }
  return null;
}

/**
 * Which draw governs the "Last 2" auto-match for a given Date + Draw Time:
 * - 2PM / 5PM (every day): 3D
 * - 9PM Mon/Wed/Fri: 4D
 * - 9PM Tue/Thu/Sat: 6D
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

export function getRequiredDigitsForGame(game: DrawGame): number {
  if (game === '4D') return 4;
  if (game === '6D') return 6;
  return 3;
}

export function getGameLabelForNumberLength(length: number): string {
  if (length === 2) return 'Last 2';
  if (length === 3) return '3D';
  if (length === 4) return '4D';
  if (length === 6) return '6D';
  if (length === 5) return 'Not scheduled';
  return '';
}

export function getDayScheduleSummary(dateStr: string): string {
  const dayName = getDayName(dateStr);
  const nineGame = getLast2GoverningGame(dateStr, '9PM');
  if (nineGame === '4D') {
    return `${dayName}: 3D (2PM, 5PM, 9PM) · 4D (9PM) · Last 2 matches 3D at 2PM/5PM and 4D at 9PM`;
  }
  if (nineGame === '6D') {
    return `${dayName}: 3D (2PM, 5PM, 9PM) · 6D (9PM) · Last 2 matches 3D at 2PM/5PM and 6D at 9PM`;
  }
  return `${dayName}: 3D (2PM, 5PM, 9PM) · Last 2 matches 3D on all draws`;
}

export interface BetEvaluationResult {
  checked: boolean;
  won: boolean;
  matchedTier?: MatchTier;
  prize: number;
}

/**
 * Evaluates a single pending bet against a scheduled draw.
 * Payout = bet.amount * rate[matchedTier].
 */
export function evaluateBetAgainstDraw(
  bet: TicketBet,
  drawDate: string,
  drawTime: DrawTime,
  drawGame: DrawGame,
  winningNumber: string,
  rates: PrizeRates,
): BetEvaluationResult {
  if (bet.status === 'Voided') {
    return { checked: false, won: false, prize: 0 };
  }

  const governsLast2 = isLast2GoverningDraw(drawDate, drawTime, drawGame);
  const winLast2 = winningNumber.slice(-2);
  const betLen = bet.chosenNumber.length;

  // Exact game bets: 3D, 4D, 6D
  if (drawGame === '3D' && betLen === 3) {
    if (bet.chosenNumber === winningNumber) {
      return {
        checked: true,
        won: true,
        matchedTier: '3D',
        prize: bet.amount * rates['3D'],
      };
    }
    if (governsLast2 && bet.chosenNumber.slice(-2) === winLast2) {
      return {
        checked: true,
        won: true,
        matchedTier: 'Last 2',
        prize: bet.amount * rates.last2,
      };
    }
    return { checked: true, won: false, prize: 0 };
  }

  if (drawGame === '4D' && betLen === 4) {
    if (bet.chosenNumber === winningNumber) {
      return {
        checked: true,
        won: true,
        matchedTier: '4D',
        prize: bet.amount * rates['4D'],
      };
    }
    if (governsLast2 && bet.chosenNumber.slice(-2) === winLast2) {
      return {
        checked: true,
        won: true,
        matchedTier: 'Last 2',
        prize: bet.amount * rates.last2,
      };
    }
    return { checked: true, won: false, prize: 0 };
  }

  if (drawGame === '6D' && betLen === 6) {
    if (bet.chosenNumber === winningNumber) {
      return {
        checked: true,
        won: true,
        matchedTier: '6D',
        prize: bet.amount * rates['6D'],
      };
    }
    if (governsLast2 && bet.chosenNumber.slice(-2) === winLast2) {
      return {
        checked: true,
        won: true,
        matchedTier: 'Last 2',
        prize: bet.amount * rates.last2,
      };
    }
    return { checked: true, won: false, prize: 0 };
  }

  // Last 2 (2-digit bet) & legacy 5-digit bet: only evaluated on the governing draw for this slot
  if (governsLast2 && (betLen === 2 || betLen === 5)) {
    if (bet.chosenNumber.slice(-2) === winLast2) {
      return {
        checked: true,
        won: true,
        matchedTier: 'Last 2',
        prize: bet.amount * rates.last2,
      };
    }
    return { checked: true, won: false, prize: 0 };
  }

  // Otherwise leave Pending for its own scheduled draw game
  return { checked: false, won: false, prize: 0 };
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

export function deriveTicketStatus(bets: TicketBet[]): TicketStatus {
  if (bets.length > 0 && bets.every((b) => b.status === 'Voided')) {
    return 'Voided';
  }
  if (bets.some((b) => b.status === 'WINNING')) return 'WINNING';
  if (bets.some((b) => b.status === 'Pending')) return 'Pending';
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
  const bets = getTicketBets(raw);
  const amount = bets.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const prizeWon = bets.reduce((sum, b) => sum + (Number(b.prizeWon) || 0), 0);
  const status = raw.status === 'Voided' ? 'Voided' : deriveTicketStatus(bets);
  return {
    ...raw,
    chosenNumber: bets[0]?.chosenNumber ?? raw.chosenNumber,
    amount,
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
  return { maxBetPerNumber, dailyLimit };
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

export function generateUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function sanitizeLotteryNumberInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}

export function isValidLotteryNumber(value: string): boolean {
  return /^\d{2,6}$/.test(value);
}
