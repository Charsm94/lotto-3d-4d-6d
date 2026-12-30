import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  AdminDeductionRecord,
  AgentAccount,
  AgentLoginRecord,
  DailySalesRecord,
  DrawResult,
  Ticket,
} from './types';
import { getTicketBets, normalizeAgentCode } from './storage';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const TICKETS_SHEET_TITLE = 'Tickets';
const RESULTS_SHEET_TITLE = 'Winning Results';
const SPREADSHEET_ID_KEY = 'lottery_google_sheet_id_v1';
const AUTO_SYNC_KEY = 'lottery_google_sheet_autosync_v1';

const TICKETS_HEADER = [
  'Ticket ID',
  'Date',
  'Draw Time',
  'Buyer Name',
  'Phone',
  'Chosen Number',
  'Bet Amount',
  'Status',
  'Matched Tier',
  'Matched Game',
  'Prize Won',
  'Paid',
  'Paid At',
  'Voided By',
  'Voided At',
  'Created At',
  'Agent Code',
  'Agent Name',
];

const RESULTS_HEADER = [
  'Draw ID',
  'Draw Date',
  'Draw Time',
  'Game',
  'Winning Number',
  'Governs Last 2',
  'Last 2 Rate',
  '3D Rate',
  '4D Rate',
  '6D Rate',
  'Checked Bets',
  'Winning Bets',
  'Total Payout',
  'Saved At',
];

const app = initializeApp(firebaseConfig, 'sheets-auth');
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

// Keep access token strictly in memory (never in localStorage or sessionStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleForSheets(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Sheets access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const message =
      err instanceof Error ? err.message : 'Google sign-in failed.';
    throw new Error(code && !message.includes(code) ? `${code}: ${message}` : message);
  } finally {
    isSigningIn = false;
  }
}

export function getSheetsAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleSheets(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function loadSavedSpreadsheetId(): string {
  try {
    return window.localStorage.getItem(SPREADSHEET_ID_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveSpreadsheetId(id: string): void {
  try {
    if (id.trim()) {
      window.localStorage.setItem(SPREADSHEET_ID_KEY, id.trim());
    } else {
      window.localStorage.removeItem(SPREADSHEET_ID_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function loadAutoSyncEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTO_SYNC_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function saveAutoSyncEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_SYNC_KEY, String(enabled));
  } catch {
    // Ignore storage errors.
  }
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (match?.[1]) return match[1];
  return trimmed;
}

export class SheetsAuthError extends Error {
  constructor(message = 'Google session expired. Please sign in again.') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new SheetsAuthError();
  }

  if (!res.ok) {
    let detail = `Google Sheets request failed (${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body?.error?.message) {
        detail = body.error.message;
      }
    } catch {
      // Keep default error message.
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

function buildTicketRows(tickets: Ticket[]): (string | number)[][] {
  const rows: (string | number)[][] = [];
  const ordered = [...tickets].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  for (const ticket of ordered) {
    for (const bet of getTicketBets(ticket)) {
      rows.push([
        ticket.id,
        ticket.date,
        ticket.drawTime ?? '',
        ticket.buyerName,
        ticket.buyerPhone ?? '',
        bet.chosenNumber,
        bet.amount,
        bet.status,
        bet.matchedTier ?? '',
        bet.matchedGame ?? '',
        bet.prizeWon,
        ticket.paid ? 'Yes' : 'No',
        ticket.paidAt ?? '',
        ticket.voidedBy ?? '',
        ticket.voidedAt ?? '',
        ticket.createdAt,
        ticket.agentCode ?? '',
        ticket.agentName ?? '',
      ]);
    }
  }
  return rows;
}

function buildDrawRow(draw: DrawResult): (string | number)[] {
  return [
    draw.id,
    draw.drawDate,
    draw.drawTime ?? '',
    draw.drawGame ?? '',
    draw.winningNumber,
    draw.governsLast2 ? 'Yes' : 'No',
    draw.prizeRates?.last2 ?? '',
    draw.prizeRates?.['3D'] ?? '',
    draw.prizeRates?.['4D'] ?? '',
    draw.prizeRates?.['6D'] ?? '',
    draw.checkedCount,
    draw.winnersCount,
    draw.totalEstimatedPayout ?? '',
    draw.savedAt,
  ];
}

function buildDrawRows(draws: DrawResult[]): (string | number)[][] {
  return [...draws]
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
    .map(buildDrawRow);
}

interface SpreadsheetMeta {
  spreadsheetId: string;
  properties?: { title?: string };
  sheets?: { properties?: { sheetId?: number; title?: string } }[];
}

export async function ensureLotteryTabs(
  spreadsheetId: string,
  accessToken: string,
): Promise<{ title: string }> {
  const meta = await sheetsFetch<SpreadsheetMeta>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`,
    accessToken,
  );

  const existingTitles = new Set(
    (meta.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  );

  const requests: { addSheet: { properties: { title: string } } }[] = [];
  if (!existingTitles.has(TICKETS_SHEET_TITLE)) {
    requests.push({ addSheet: { properties: { title: TICKETS_SHEET_TITLE } } });
  }
  if (!existingTitles.has(RESULTS_SHEET_TITLE)) {
    requests.push({ addSheet: { properties: { title: RESULTS_SHEET_TITLE } } });
  }

  if (requests.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      },
    );
  }

  return { title: meta.properties?.title ?? 'Google Sheet' };
}

export async function createLotterySpreadsheet(
  accessToken: string,
): Promise<{ spreadsheetId: string; title: string }> {
  const created = await sheetsFetch<SpreadsheetMeta>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: 'Serbilahat Lottery Ticket' },
        sheets: [
          { properties: { title: TICKETS_SHEET_TITLE } },
          { properties: { title: RESULTS_SHEET_TITLE } },
        ],
      }),
    },
  );

  const id = created.spreadsheetId;
  // Write header rows immediately on both tabs.
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: `'${TICKETS_SHEET_TITLE}'!A1:R1`, values: [TICKETS_HEADER] },
          { range: `'${RESULTS_SHEET_TITLE}'!A1:N1`, values: [RESULTS_HEADER] },
        ],
      }),
    },
  );

  return {
    spreadsheetId: id,
    title: created.properties?.title ?? 'Serbilahat Lottery Ticket',
  };
}

export async function syncAllToSpreadsheet(
  spreadsheetId: string,
  accessToken: string,
  tickets: Ticket[],
  draws: DrawResult[],
): Promise<{ ticketRowsWritten: number; resultRowsWritten: number }> {
  await ensureLotteryTabs(spreadsheetId, accessToken);

  const ticketRows = buildTicketRows(tickets);
  const drawRows = buildDrawRows(draws);

  // Clear existing rows first so removed/updated states stay exact.
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: [
          `'${TICKETS_SHEET_TITLE}'!A:R`,
          `'${RESULTS_SHEET_TITLE}'!A:N`,
        ],
      }),
    },
  );

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `'${TICKETS_SHEET_TITLE}'!A1`,
            values: [TICKETS_HEADER, ...ticketRows],
          },
          {
            range: `'${RESULTS_SHEET_TITLE}'!A1`,
            values: [RESULTS_HEADER, ...drawRows],
          },
        ],
      }),
    },
  );

  return {
    ticketRowsWritten: ticketRows.length,
    resultRowsWritten: drawRows.length,
  };
}

export async function appendDrawResultToSheet(
  spreadsheetId: string,
  accessToken: string,
  draw: DrawResult,
): Promise<void> {
  await ensureLotteryTabs(spreadsheetId, accessToken);

  // Ensure header exists if the sheet is brand new.
  const headerCheck = await sheetsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/'${encodeURIComponent(RESULTS_SHEET_TITLE)}'!A1:N1`,
    accessToken,
  );
  if (!headerCheck.values || headerCheck.values.length === 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/'${encodeURIComponent(RESULTS_SHEET_TITLE)}'!A1:N1?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [RESULTS_HEADER] }),
      },
    );
  }

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/'${encodeURIComponent(RESULTS_SHEET_TITLE)}'!A:N:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [buildDrawRow(draw)] }),
    },
  );
}

// ============================================================================
// NEW ADDITIVE GOOGLE SHEETS TABS (Daily Sales, Admin Deductions, Agent Logins, Agents)
// Old tabs ("Tickets" and "Winning Results") are NEVER modified by these helpers.
// ============================================================================

const DAILY_SALES_SHEET_TITLE = 'Daily Sales';
const ADMIN_DEDUCTIONS_SHEET_TITLE = 'Admin Deductions';
const AGENT_LOGINS_SHEET_TITLE = 'Agent Logins';
const AGENTS_SHEET_TITLE = 'Agents';

const DAILY_SALES_HEADER = [
  'ID',
  'Date',
  'Agent Name',
  'Device ID',
  'Gross Sales',
  'Commission (10%)',
  'Net Sales',
  'Has Winner',
  'Winner Name',
  'Game',
  'Winner Payout',
  'Admin Deducted',
  'Amount To Remit',
  'Yesterday Remit Entered',
  'Carry Over Verified',
  'Created At',
  'Agent Code',
];

const ADMIN_DEDUCTIONS_HEADER = [
  'ID',
  'Daily Sales ID',
  'Date',
  'Deducted Amount',
  'Winner Name',
  'Game',
  'Note',
  'Previous Remit',
  'New Remit',
  'Created At',
  'Agent Code',
  'Agent Name',
];

const AGENT_LOGINS_HEADER = [
  'ID',
  'Full Name',
  'Device ID',
  'Registered At',
  'Agent Code',
];

const AGENTS_HEADER = [
  'Agent Code',
  'Full Name',
  'PIN',
  'Phone',
  'Status',
  'Created At',
  'Updated At',
];

function buildDailySalesRow(r: DailySalesRecord): (string | number)[] {
  return [
    r.id,
    r.date,
    r.agentName,
    r.deviceId,
    r.gross,
    r.commission,
    r.net,
    r.hasWinner ? 'Yes' : 'No',
    r.winnerName,
    r.winnerGame,
    r.winnerPayout,
    r.adminDeductedPayout,
    r.amountToRemit,
    r.previousRemitEntered === null ? '' : r.previousRemitEntered,
    r.carryOverVerified ? 'Yes' : 'No',
    r.createdAt,
    r.agentCode ?? '',
  ];
}

function buildAdminDeductionRow(r: AdminDeductionRecord): (string | number)[] {
  return [
    r.id,
    r.dailySalesId,
    r.date,
    r.amount,
    r.winnerName,
    r.game,
    r.note,
    r.previousRemit,
    r.newRemit,
    r.createdAt,
    r.agentCode ?? '',
    r.agentName ?? '',
  ];
}

function buildAgentLoginRow(r: AgentLoginRecord): (string | number)[] {
  return [r.id, r.fullName, r.deviceId, r.registeredAt, r.agentCode ?? ''];
}

function buildAgentRow(a: AgentAccount): (string | number)[] {
  return [
    normalizeAgentCode(a.agentCode),
    a.fullName.trim(),
    a.pin.trim(),
    a.phone.trim(),
    a.status === 'Inactive' ? 'Inactive' : 'Active',
    a.createdAt,
    a.updatedAt ?? a.createdAt,
  ];
}

export async function ensureNewSalesTabs(
  spreadsheetId: string,
  accessToken: string,
): Promise<{ title: string }> {
  const meta = await sheetsFetch<SpreadsheetMeta>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`,
    accessToken,
  );

  const existingTitles = new Set(
    (meta.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  );

  const requests: { addSheet: { properties: { title: string } } }[] = [];
  if (!existingTitles.has(DAILY_SALES_SHEET_TITLE)) {
    requests.push({ addSheet: { properties: { title: DAILY_SALES_SHEET_TITLE } } });
  }
  if (!existingTitles.has(ADMIN_DEDUCTIONS_SHEET_TITLE)) {
    requests.push({ addSheet: { properties: { title: ADMIN_DEDUCTIONS_SHEET_TITLE } } });
  }
  if (!existingTitles.has(AGENT_LOGINS_SHEET_TITLE)) {
    requests.push({ addSheet: { properties: { title: AGENT_LOGINS_SHEET_TITLE } } });
  }
  if (!existingTitles.has(AGENTS_SHEET_TITLE)) {
    requests.push({ addSheet: { properties: { title: AGENTS_SHEET_TITLE } } });
  }

  if (requests.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      },
    );
  }

  return { title: meta.properties?.title ?? 'Google Sheet' };
}

export async function fetchAgentsFromSheet(
  spreadsheetId: string,
  accessToken: string,
): Promise<AgentAccount[]> {
  await ensureNewSalesTabs(spreadsheetId, accessToken);
  const res = await sheetsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/'${encodeURIComponent(AGENTS_SHEET_TITLE)}'!A2:G`,
    accessToken,
  );
  const rows = res.values ?? [];
  const agents: AgentAccount[] = [];
  for (const row of rows) {
    const rawCode = String(row[0] ?? '').trim();
    const rawName = String(row[1] ?? '').trim();
    const rawPin = String(row[2] ?? '').trim();
    if (!rawCode || !rawName) continue;
    const rawPhone = String(row[3] ?? '').trim();
    const rawStatus = String(row[4] ?? '').trim().toLowerCase();
    const createdAt = String(row[5] ?? '').trim() || new Date().toISOString();
    const updatedAt = String(row[6] ?? '').trim() || createdAt;
    agents.push({
      agentCode: normalizeAgentCode(rawCode),
      fullName: rawName,
      pin: rawPin,
      phone: rawPhone,
      status: rawStatus === 'inactive' ? 'Inactive' : 'Active',
      createdAt,
      updatedAt,
    });
  }
  return agents;
}

export async function syncAgentsToSheet(
  spreadsheetId: string,
  accessToken: string,
  agents: AgentAccount[],
): Promise<number> {
  await ensureNewSalesTabs(spreadsheetId, accessToken);
  const rows = [...agents]
    .sort((a, b) => a.agentCode.localeCompare(b.agentCode))
    .map(buildAgentRow);

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: [`'${AGENTS_SHEET_TITLE}'!A:G`],
      }),
    },
  );

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `'${AGENTS_SHEET_TITLE}'!A1`,
            values: [AGENTS_HEADER, ...rows],
          },
        ],
      }),
    },
  );

  return rows.length;
}

export async function syncNewDataToSpreadsheet(
  spreadsheetId: string,
  accessToken: string,
  payload: {
    dailySales: DailySalesRecord[];
    deductions: AdminDeductionRecord[];
    logins: AgentLoginRecord[];
    agents?: AgentAccount[];
  },
): Promise<{
  salesRowsWritten: number;
  deductionRowsWritten: number;
  loginRowsWritten: number;
  agentRowsWritten: number;
}> {
  await ensureNewSalesTabs(spreadsheetId, accessToken);

  const salesRows = [...payload.dailySales]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(buildDailySalesRow);
  const deductionRows = [...payload.deductions]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(buildAdminDeductionRow);
  const loginRows = [...payload.logins]
    .sort((a, b) => a.registeredAt.localeCompare(b.registeredAt))
    .map(buildAgentLoginRow);
  const includeAgents = Array.isArray(payload.agents);
  const agentRows = includeAgents
    ? [...(payload.agents ?? [])]
        .sort((a, b) => a.agentCode.localeCompare(b.agentCode))
        .map(buildAgentRow)
    : [];

  const clearRanges = [
    `'${DAILY_SALES_SHEET_TITLE}'!A:Q`,
    `'${ADMIN_DEDUCTIONS_SHEET_TITLE}'!A:L`,
    `'${AGENT_LOGINS_SHEET_TITLE}'!A:E`,
  ];
  if (includeAgents) {
    clearRanges.push(`'${AGENTS_SHEET_TITLE}'!A:G`);
  }

  // Only clears and updates the NEW tabs — never touches Tickets or Winning Results.
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ ranges: clearRanges }),
    },
  );

  const data: { range: string; values: (string | number)[][] }[] = [
    {
      range: `'${DAILY_SALES_SHEET_TITLE}'!A1`,
      values: [DAILY_SALES_HEADER, ...salesRows],
    },
    {
      range: `'${ADMIN_DEDUCTIONS_SHEET_TITLE}'!A1`,
      values: [ADMIN_DEDUCTIONS_HEADER, ...deductionRows],
    },
    {
      range: `'${AGENT_LOGINS_SHEET_TITLE}'!A1`,
      values: [AGENT_LOGINS_HEADER, ...loginRows],
    },
  ];
  if (includeAgents) {
    data.push({
      range: `'${AGENTS_SHEET_TITLE}'!A1`,
      values: [AGENTS_HEADER, ...agentRows],
    });
  }

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data,
      }),
    },
  );

  return {
    salesRowsWritten: salesRows.length,
    deductionRowsWritten: deductionRows.length,
    loginRowsWritten: loginRows.length,
    agentRowsWritten: agentRows.length,
  };
}

async function ensureHeaderAndAppend(
  spreadsheetId: string,
  accessToken: string,
  sheetTitle: string,
  endCol: string,
  header: string[],
  row: (string | number)[],
): Promise<void> {
  await ensureNewSalesTabs(spreadsheetId, accessToken);
  const headerCheck = await sheetsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/'${encodeURIComponent(sheetTitle)}'!A1:${endCol}1`,
    accessToken,
  );
  if (!headerCheck.values || headerCheck.values.length === 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/'${encodeURIComponent(sheetTitle)}'!A1:${endCol}1?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [header] }),
      },
    );
  }
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/'${encodeURIComponent(sheetTitle)}'!A:${endCol}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    },
  );
}

export async function appendDailySalesToSheet(
  spreadsheetId: string,
  accessToken: string,
  record: DailySalesRecord,
): Promise<void> {
  await ensureHeaderAndAppend(
    spreadsheetId,
    accessToken,
    DAILY_SALES_SHEET_TITLE,
    'Q',
    DAILY_SALES_HEADER,
    buildDailySalesRow(record),
  );
}

export async function appendAdminDeductionToSheet(
  spreadsheetId: string,
  accessToken: string,
  record: AdminDeductionRecord,
): Promise<void> {
  await ensureHeaderAndAppend(
    spreadsheetId,
    accessToken,
    ADMIN_DEDUCTIONS_SHEET_TITLE,
    'L',
    ADMIN_DEDUCTIONS_HEADER,
    buildAdminDeductionRow(record),
  );
}

export async function appendAgentLoginToSheet(
  spreadsheetId: string,
  accessToken: string,
  record: AgentLoginRecord,
): Promise<void> {
  await ensureHeaderAndAppend(
    spreadsheetId,
    accessToken,
    AGENT_LOGINS_SHEET_TITLE,
    'E',
    AGENT_LOGINS_HEADER,
    buildAgentLoginRow(record),
  );
}
