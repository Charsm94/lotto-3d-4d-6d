export type TabId =
  | 'home'
  | 'check'
  | 'calculator'
  | 'daily-sales'
  | 'sales-admin'
  | 'buy'
  | 'tickets'
  | 'history'
  | 'admin'
  | 'payouts';

export type TicketStatus =
  | 'Pending'
  | 'Active'
  | 'Partially Voided'
  | 'WINNING'
  | 'Losing'
  | 'Voided';

export type DrawTime = '2PM' | '5PM' | '9PM';

export type DrawGame = '3D' | '4D' | '6D';

export type MatchTier = 'Last 2' | '3D' | '4D' | '6D';

export type VoidActor = 'Agent' | 'Admin';

export const DRAW_TIMES: DrawTime[] = ['2PM', '5PM', '9PM'];

export type BetType = 'exact' | 'last2';

export type WinLabel = 'WINNER-EXACT' | 'WINNER-LAST2';

export interface TicketBet {
  id: string;
  chosenNumber: string; // 2, 3, 4, or 6 digits depending on draw schedule
  betType?: BetType; // 'exact' | 'last2' (inferred from length if omitted on legacy bets)
  amount: number;
  status: TicketStatus;
  prizeWon: number;
  matchedTier?: MatchTier;
  matchedGame?: DrawGame;
  winType?: WinLabel;
  voidedAt?: string;
  voidedBy?: VoidActor;
}

export interface Ticket {
  id: string;
  docId?: string; // Firestore document ID in collection "tickets"
  buyerName: string;
  buyerPhone: string;
  chosenNumber: string; // Primary (first) bet number
  amount: number; // Total amount across remaining non-voided bets
  totalAmount?: number; // Firestore totalAmount = sum of non-voided bets
  bets: TicketBet[];
  date: string; // YYYY-MM-DD local date
  drawDate?: string;
  draw?: DrawTime;
  drawTime?: DrawTime; // '2PM' | '5PM' | '9PM'
  drawAt?: string; // ISO string converted from Firestore Timestamp
  cutoffAt?: string; // ISO string converted from Firestore Timestamp (drawAt - 15 min)
  createdAt: string; // ISO string
  createdAtIso?: string;
  status: TicketStatus; // Rolled-up status
  prizeWon: number; // Total prize won across all winning bets
  paid: boolean;
  paidAt?: string;
  voidedAt?: string;
  voidedBy?: VoidActor;
  printCount?: number; // 1 = original printed, 2 = 1 duplicate printed (max allowed)
  lastPrintedAt?: string;
  agentId?: string;
  username?: string;
  agentCode?: string;
  agentName?: string;
}

export interface BetDraft {
  key: string;
  chosenNumber: string;
  amount: string;
  betType?: BetType;
  betGame?: DrawGame;
}

export interface BuyTicketDraft {
  buyerName: string;
  buyerPhone: string;
  drawTime: DrawTime;
  betRows: BetDraft[];
  updatedAt: string;
}

export interface PayoutRecord {
  id: string;
  ticketId: string;
  winnerName: string;
  chosenNumber: string; // Winning number(s), comma-separated if multiple
  amountPaid: number;
  datePaid: string; // YYYY-MM-DD local date
  createdAt: string;
  agentCode?: string;
  agentName?: string;
}

export interface DayCloseRecord {
  id: string;
  date: string; // YYYY-MM-DD local date
  totalSales: number;
  totalPayouts: number;
  profit: number;
  ticketCount: number;
  winnerCount: number;
  closedAt: string;
  agentCode?: string;
  agentName?: string;
}

/**
 * Payout multiplier per 1 unit bet amount for each winning tier.
 * Example: last2 = 75 means bet amount 1 wins 75, bet amount 10 wins 750.
 */
export interface PrizeRates {
  last2: number; // Default 75 per 1 amount
  '3D': number; // Default 450 per 1 amount
  '4D': number; // Default 5000 per 1 amount
  '6D': number; // Default 50000 per 1 amount
}

export const DEFAULT_PRIZE_RATES: PrizeRates = {
  last2: 75,
  '3D': 450,
  '4D': 5000,
  '6D': 50000,
};

export interface DrawResult {
  id: string;
  drawDate: string; // YYYY-MM-DD
  drawTime?: DrawTime;
  drawGame?: DrawGame;
  winningNumber: string;
  prizeAmount: number;
  prizeRates?: PrizeRates;
  governsLast2?: boolean;
  winnersCount: number;
  exactWinnersCount?: number;
  last2WinnersCount?: number;
  checkedCount: number;
  totalEstimatedPayout?: number;
  isManualHistory?: boolean;
  savedAt: string;
  updatedAt?: string;
}

export type BetLimitGameKey = '3D' | '4D' | '6D' | 'last2';

export type PerGameBetLimits = Record<BetLimitGameKey, number>;

export const DEFAULT_PER_GAME_MAX_BET: PerGameBetLimits = {
  '3D': 5000,
  '4D': 5000,
  '6D': 5000,
  last2: 5000,
};

export interface LimitSettings {
  maxBetPerNumber: number;
  dailyLimit: number;
  perGameMaxBet?: PerGameBetLimits;
}

export const DEFAULT_LIMITS: LimitSettings = {
  maxBetPerNumber: 5000,
  dailyLimit: 50000,
  perGameMaxBet: { ...DEFAULT_PER_GAME_MAX_BET },
};

export interface DailySalesRecord {
  id: string;
  date: string; // YYYY-MM-DD (Philippine Time)
  agentCode?: string;
  agentName: string;
  deviceId: string;
  gross: number;
  commission: number; // 10% of gross
  net: number; // gross - commission
  hasWinner: boolean;
  winnerName: string;
  winnerGame: MatchTier | '';
  winnerPayout: number;
  adminDeductedPayout: number;
  amountToRemit: number; // net - winnerPayout - adminDeductedPayout
  previousRemitEntered: number | null;
  carryOverVerified: boolean;
  createdAt: string;
}

export interface AdminDeductionRecord {
  id: string;
  dailySalesId: string;
  date: string;
  amount: number;
  winnerName: string;
  game: MatchTier | '';
  note: string;
  previousRemit: number;
  newRemit: number;
  createdAt: string;
  agentCode?: string;
  agentName?: string;
}

export type AgentStatus = 'Active' | 'Inactive';

export interface AgentAccount {
  agentCode: string; // e.g., MARIA-001
  fullName: string;
  pin: string; // 4 digits
  phone: string;
  status: AgentStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface AgentLoginRecord {
  id: string;
  agentCode?: string;
  fullName: string;
  deviceId: string;
  registeredAt: string;
  syncedToSheets?: boolean;
}

export interface AgentRemittanceRecord {
  id: string;
  date: string; // YYYY-MM-DD (PHT)
  agentKey: string; // normalized agentCode or fallback key
  agentCode: string;
  agentName: string;
  amount: number;
  note?: string;
  createdAt: string; // ISO string
}

export interface AgentOpeningVerification {
  date: string; // YYYY-MM-DD (PHT)
  agentKey: string;
  agentCode: string;
  agentName: string;
  openingBalance: number;
  verifiedAt: string; // ISO string
}

export interface AgentDrawStats {
  grossSales: number;
  commission: number;
  netRemit: number;
  ticketCount: number;
}

export interface AgentDailyHistoryRecord {
  id: string;
  date: string; // YYYY-MM-DD (PHT)
  agentKey: string;
  agentCode: string;
  agentName: string;
  grossSales: number;
  commission: number;
  netRemit: number;
  payoutsPaid: number;
  unpaidPayouts: number;
  previousBalance: number;
  balanceAfterPayout?: number;
  adminTransferred?: number;
  agentToRemit?: number;
  adminToTransferPending?: number;
  remitted: number;
  remainingBalance: number;
  openingVerified: boolean;
  ticketCount: number;
  byDraw: Record<DrawTime, AgentDrawStats>;
  closedAt: string; // ISO string
  isAutoClosed: boolean;
  previousCarryover?: number;
  totalPool?: number;
  totalPayout?: number;
  adminAddedAmount?: number;
  shortfall?: number;
  carryoverToNextDay?: number;
}

export type ClosedNumberGame = '3D' | '4D' | '6D' | 'Last 2';

export interface ClosedNumberRecord {
  id: string;
  game: ClosedNumberGame;
  number: string;
  drawTime: 'ALL' | DrawTime;
  closedAt: string;
}

export interface PerUserDailyComputation {
  userKey: string;
  userId?: string;
  username: string;
  displayName: string;
  role: UserRole;
  status: AppUserStatus;
  date: string;
  previousCarryover: number;
  grossSales: number;
  commission: number;
  netSales: number;
  totalPool: number;
  totalPayout: number;
  winningTicketCount: number;
  ticketCount: number;
  adminAddedAmount: number;
  shortfall: number;
  carryoverToNextDay: number;
  tickets: Ticket[];
  history: AgentDailyHistoryRecord[];
  addedRecords: AdminTransferRecord[];
}

export interface AgentTrackerRow {
  agentKey: string;
  agentCode: string;
  agentName: string;
  status: AgentStatus;
  grossSales: number;
  commission: number;
  netRemit: number; // Net Sales = Gross - 10% Commission
  ticketCount: number;
  payoutsPaid: number;
  unpaidPayouts: number;
  winningCount: number;
  unpaidWinningCount: number;
  balanceAfterPayout: number; // Net Sales - Payouts Paid By Agent
  adminTransferred: number; // Sum of Admin transfers for this agent on date (NOT sales, NO commission)
  agentToRemit: number; // Positive balance owed by Agent (0 when negative)
  adminToTransferPending: number; // Absolute value of negative balance owed by Admin (0 when positive)
  previousBalance: number;
  remitted: number;
  remainingBalance: number; // Signed balance carried to next day (positive = Agent owes, negative = Admin owes)
  openingVerified: boolean;
  openingVerifiedAt?: string;
  byDraw: Record<DrawTime, AgentDrawStats>;
  totalToday: AgentDrawStats;
}

export type AdminTransferMethod = 'GCash' | 'Bank' | 'Cash';

export interface AdminTransferRecord {
  id: string;
  date: string; // YYYY-MM-DD (PHT)
  agentKey: string;
  agentCode: string;
  agentName: string;
  amount: number; // Positive transfer amount (NOT sales, NO commission)
  method: AdminTransferMethod;
  referenceNumber?: string;
  transferredAt: string; // ISO string
  note?: string;
  recordedBy: string;
  createdAt: string; // ISO string
}

export type UserRole = 'Admin' | 'Agent';

export type AppUserStatus = 'Active' | 'Blocked';

export interface AppUser {
  id: string;
  name: string;
  username: string; // normalized lowercase for lookup
  pinHash: string; // salted hash (never stores raw PIN)
  pinSalt: string;
  role: UserRole;
  status: AppUserStatus;
  mustChangePin: boolean;
  failedAttempts: number;
  lockedUntilMs: number; // epoch ms (0 when not locked)
  createdAt: string;
  updatedAt?: string;
}

export interface ActiveUserSession {
  userId: string;
  username: string;
  name: string;
  role: UserRole;
  mustChangePin: boolean;
  loggedInAt: string;
  lastActivityMs: number;
}

export type AuditAction =
  | 'LOGIN'
  | 'LOGIN_FAILED'
  | 'LOGIN_LOCKED'
  | 'LOGIN_BLOCKED'
  | 'LOGOUT'
  | 'AUTO_LOGOUT'
  | 'FORCE_LOGOUT_BLOCKED'
  | 'USER_CREATE'
  | 'PIN_RESET'
  | 'PIN_CHANGE'
  | 'USER_BLOCK'
  | 'USER_UNBLOCK'
  | 'TICKET_VOID'
  | 'BET_VOID'
  | 'TICKET_EDIT'
  | 'DRAW_SAVE'
  | 'DRAW_DELETE'
  | 'PAYOUT'
  | 'ADMIN_TRANSFER'
  | 'ADMIN_LOCK'
  | 'ACCESS_DENIED'
  | 'REMITTANCE'
  | 'OPENING_VERIFY';

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  username: string;
  role: UserRole | 'System';
  targetUsername?: string;
  details: string;
  timestamp: string; // ISO string
}


