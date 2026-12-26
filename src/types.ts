export type TabId = 'buy' | 'tickets' | 'history' | 'admin' | 'payouts';

export type TicketStatus = 'Pending' | 'WINNING' | 'Losing' | 'Voided';

export type DrawTime = '2PM' | '5PM' | '9PM';

export type DrawGame = '3D' | '4D' | '6D';

export type MatchTier = 'Last 2' | '3D' | '4D' | '6D';

export type VoidActor = 'Agent' | 'Admin';

export const DRAW_TIMES: DrawTime[] = ['2PM', '5PM', '9PM'];

export interface TicketBet {
  id: string;
  chosenNumber: string; // 2, 3, 4, or 6 digits depending on draw schedule
  amount: number;
  status: TicketStatus;
  prizeWon: number;
  matchedTier?: MatchTier;
  matchedGame?: DrawGame;
}

export interface Ticket {
  id: string;
  docId?: string; // Firestore document ID in collection "tickets"
  buyerName: string;
  buyerPhone: string;
  chosenNumber: string; // Primary (first) bet number
  amount: number; // Total amount across all bets
  bets: TicketBet[];
  date: string; // YYYY-MM-DD local date
  drawTime?: DrawTime; // '2PM' | '5PM' | '9PM'
  createdAt: string; // ISO string
  status: TicketStatus; // Rolled-up status
  prizeWon: number; // Total prize won across all winning bets
  paid: boolean;
  paidAt?: string;
  voidedAt?: string;
  voidedBy?: VoidActor;
  printCount?: number; // 1 = original printed, 2 = 1 duplicate printed (max allowed)
  lastPrintedAt?: string;
}

export interface BetDraft {
  key: string;
  chosenNumber: string;
  amount: string;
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
  checkedCount: number;
  totalEstimatedPayout?: number;
  isManualHistory?: boolean;
  savedAt: string;
}

export interface LimitSettings {
  maxBetPerNumber: number;
  dailyLimit: number;
}

export const DEFAULT_LIMITS: LimitSettings = {
  maxBetPerNumber: 5000,
  dailyLimit: 50000,
};
