import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { extractSpreadsheetId } from '../googleSheets';

interface GoogleSheetsCardProps {
  user: User | null;
  accessToken: string | null;
  isCheckingAuth: boolean;
  spreadsheetId: string;
  spreadsheetTitle: string;
  autoSync: boolean;
  isSyncing: boolean;
  lastSyncMessage: string;
  syncError: string;
  ticketCount: number;
  drawCount: number;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCreateSheet: () => Promise<void>;
  onConnectSheet: (spreadsheetId: string) => Promise<void>;
  onDisconnectSheet: () => void;
  onToggleAutoSync: (next: boolean) => void;
  onSyncAll: () => Promise<void>;
}

export function GoogleSheetsCard({
  user,
  accessToken,
  isCheckingAuth,
  spreadsheetId,
  spreadsheetTitle,
  autoSync,
  isSyncing,
  lastSyncMessage,
  syncError,
  ticketCount,
  drawCount,
  onSignIn,
  onSignOut,
  onCreateSheet,
  onConnectSheet,
  onDisconnectSheet,
  onToggleAutoSync,
  onSyncAll,
}: GoogleSheetsCardProps) {
  const [sheetInput, setSheetInput] = useState('');
  const [localError, setLocalError] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [showSyncConfirm, setShowSyncConfirm] = useState(false);

  const isSignedIn = Boolean(user && accessToken);

  async function handleSignInClick() {
    setLocalError('');
    setIsSigningIn(true);
    try {
      await onSignIn();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Google sign-in failed.';
      setLocalError(code && !message.includes(code) ? `${code}: ${message}` : message);
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleCreateClick() {
    setLocalError('');
    setIsConnecting(true);
    try {
      await onCreateSheet();
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Failed to create Google Sheet.',
      );
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleConnectSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError('');
    const extracted = extractSpreadsheetId(sheetInput);
    if (!extracted) {
      setLocalError('Paste a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }
    setIsConnecting(true);
    try {
      await onConnectSheet(extracted);
      setSheetInput('');
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Could not connect to that spreadsheet.',
      );
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleConfirmedSync() {
    setShowSyncConfirm(false);
    setLocalError('');
    await onSyncAll();
  }

  const combinedError = localError || syncError;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            Google Sheets (Admin Only)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Save tickets and winning draw results to Google Sheets. Agents buying tickets never need to sign in.
          </p>
        </div>
      </div>

      {combinedError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{combinedError}</span>
        </div>
      )}

      {lastSyncMessage && !combinedError && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{lastSyncMessage}</span>
        </div>
      )}

      {isCheckingAuth ? (
        <div className="mt-4 h-12 animate-pulse rounded-xl bg-slate-100" />
      ) : !isSignedIn ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-slate-600">
            Sign in with Google to create or connect a spreadsheet for automatic Admin backups.
          </p>
          <button
            type="button"
            onClick={handleSignInClick}
            disabled={isSigningIn}
            className="flex min-h-[46px] w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-60"
          >
            <svg
              className="h-5 w-5 shrink-0"
              viewBox="0 0 48 48"
              aria-hidden="true"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs">
            <span className="truncate text-slate-700">
              Signed in as <strong className="font-semibold text-slate-900">{user?.email}</strong>
            </span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="font-semibold text-slate-600 underline underline-offset-2 hover:text-slate-900 whitespace-nowrap"
            >
              Sign out
            </button>
          </div>

          {!spreadsheetId ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleCreateClick}
                disabled={isConnecting}
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {isConnecting ? 'Creating...' : 'Create New Google Sheet'}
              </button>

              <form onSubmit={handleConnectSubmit} className="space-y-2.5 border-t border-slate-100 pt-3">
                <label
                  htmlFor="google-sheet-url"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Or connect an existing spreadsheet URL / ID
                </label>
                <div className="flex gap-2">
                  <input
                    id="google-sheet-url"
                    type="text"
                    value={sheetInput}
                    onChange={(e) => setSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                  <button
                    type="submit"
                    disabled={isConnecting}
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    Connect
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {spreadsheetTitle || 'Connected Google Sheet'}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {spreadsheetId}
                    </p>
                  </div>
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Open
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                <span className="font-medium text-slate-800">
                  Auto-save on Admin actions
                </span>
                <input
                  type="checkbox"
                  checked={autoSync}
                  onChange={(e) => onToggleAutoSync(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                />
              </label>

              {showSyncConfirm ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                  <p className="font-semibold">
                    Replace spreadsheet tabs with current data?
                  </p>
                  <p className="mt-1">
                    This will update the <strong>Tickets</strong> tab ({ticketCount} tickets) and <strong>Winning Results</strong> tab ({drawCount} draws) in your connected Google Sheet.
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmedSync}
                      disabled={isSyncing}
                      className="min-h-[38px] rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      Confirm Sync
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSyncConfirm(false)}
                      className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSyncConfirm(true)}
                    disabled={isSyncing}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`h-4 w-4 shrink-0 ${isSyncing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {isSyncing ? 'Syncing...' : 'Sync Tickets & Results'}
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnectSheet}
                    className="min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Disconnect
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
