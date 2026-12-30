import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AppUser, AppUserStatus, AuditLogEntry, UserRole } from '../types';
import {
  formatDurationShort,
  formatPhilippineDateTime,
  normalizeUsername,
} from '../storage';

interface AdminUsersPanelProps {
  users: AppUser[];
  auditLogs: AuditLogEntry[];
  currentUsername: string;
  nowMs: number;
  onCreateUser: (input: {
    name: string;
    username: string;
    pin: string;
    role: UserRole;
    status: AppUserStatus;
  }) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
  onResetUserPin: (
    userId: string,
    newPin: string,
  ) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
  onSetUserStatus: (
    userId: string,
    nextStatus: AppUserStatus,
  ) => Promise<{ ok: true; user: AppUser } | { ok: false; error: string }>;
}

type LogFilter = 'ALL' | 'AUTH' | 'VOID' | 'PAYOUT' | 'USERS';

export function AdminUsersPanel({
  users,
  auditLogs,
  currentUsername,
  nowMs,
  onCreateUser,
  onResetUserPin,
  onSetUserStatus,
}: AdminUsersPanelProps) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<UserRole>('Agent');
  const [status, setStatus] = useState<AppUserStatus>('Active');
  const [isCreating, setIsCreating] = useState(false);

  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const [logSearch, setLogSearch] = useState('');
  const [logFilter, setLogFilter] = useState<LogFilter>('ALL');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const sortedUsers = useMemo(
    () =>
      [...users].sort((a, b) => {
        if (a.role !== b.role) return a.role === 'Admin' ? -1 : 1;
        return a.username.localeCompare(b.username);
      }),
    [users],
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (logFilter === 'AUTH') {
        if (
          entry.action !== 'LOGIN' &&
          entry.action !== 'LOGIN_FAILED' &&
          entry.action !== 'LOGIN_LOCKED' &&
          entry.action !== 'LOGIN_BLOCKED' &&
          entry.action !== 'LOGOUT' &&
          entry.action !== 'AUTO_LOGOUT' &&
          entry.action !== 'FORCE_LOGOUT_BLOCKED'
        ) {
          return false;
        }
      } else if (logFilter === 'VOID') {
        if (entry.action !== 'TICKET_VOID' && entry.action !== 'BET_VOID') {
          return false;
        }
      } else if (logFilter === 'PAYOUT') {
        if (
          entry.action !== 'PAYOUT' &&
          entry.action !== 'ADMIN_TRANSFER' &&
          entry.action !== 'REMITTANCE' &&
          entry.action !== 'OPENING_VERIFY'
        ) {
          return false;
        }
      } else if (logFilter === 'USERS') {
        if (
          entry.action !== 'USER_CREATE' &&
          entry.action !== 'PIN_RESET' &&
          entry.action !== 'PIN_CHANGE' &&
          entry.action !== 'USER_BLOCK' &&
          entry.action !== 'USER_UNBLOCK'
        ) {
          return false;
        }
      }

      if (!q) return true;
      return (
        entry.username.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q) ||
        (entry.targetUsername ?? '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, logFilter, logSearch]);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const trimmedName = name.trim();
    const normUser = normalizeUsername(username);
    const trimmedPin = pin.trim();

    if (trimmedName.length < 2) {
      setFeedback({ type: 'error', message: 'Please enter the user Name.' });
      return;
    }
    if (!normUser || normUser.length < 2) {
      setFeedback({
        type: 'error',
        message: 'Username must be at least 2 characters.',
      });
      return;
    }
    if (trimmedPin.length < 4) {
      setFeedback({
        type: 'error',
        message: 'PIN must be at least 4 characters.',
      });
      return;
    }

    setIsCreating(true);
    try {
      const res = await onCreateUser({
        name: trimmedName,
        username: normUser,
        pin: trimmedPin,
        role,
        status,
      });
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Created ${res.user.role} user "${res.user.username}" (${res.user.status}).`,
      });
      setName('');
      setUsername('');
      setPin('');
      setRole('Agent');
      setStatus('Active');
    } finally {
      setIsCreating(false);
    }
  }

  async function handleResetSubmit(user: AppUser) {
    setFeedback(null);
    const trimmed = resetPinValue.trim();
    if (trimmed.length < 4) {
      setFeedback({
        type: 'error',
        message: 'New PIN must be at least 4 characters.',
      });
      return;
    }
    setIsResetting(true);
    try {
      const res = await onResetUserPin(user.id, trimmed);
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setResetUserId(null);
      setResetPinValue('');
      setFeedback({
        type: 'success',
        message: `PIN reset for "${user.username}". Lockout cleared.`,
      });
    } finally {
      setIsResetting(false);
    }
  }

  async function handleToggleBlock(user: AppUser) {
    setFeedback(null);
    const nextStatus: AppUserStatus =
      user.status === 'Blocked' ? 'Active' : 'Blocked';
    const res = await onSetUserStatus(user.id, nextStatus);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      message:
        nextStatus === 'Blocked'
          ? `User "${user.username}" is now Blocked and logged out immediately.`
          : `User "${user.username}" is now Active and can log in.`,
    });
  }

  return (
    <div className="space-y-6">
      {/* Admin > Users */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Users ({users.length})
              </h2>
              <p className="text-xs text-slate-600">
                Only Admin can create users. Username + PIN only (no email, no public sign-up).
              </p>
            </div>
          </div>
        </div>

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

        {/* Create User Form */}
        <form
          onSubmit={handleCreateSubmit}
          noValidate
          className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
        >
          <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Create User
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor="user-create-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Name
              </label>
              <input
                id="user-create-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Maria Santos"
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="user-create-username"
                className="block text-xs font-semibold text-slate-700"
              >
                Username
              </label>
              <input
                id="user-create-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g., maria"
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="user-create-pin"
                className="block text-xs font-semibold text-slate-700"
              >
                PIN
              </label>
              <input
                id="user-create-pin"
                type="password"
                autoComplete="new-password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Min 4 chars"
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="user-create-role"
                className="block text-xs font-semibold text-slate-700"
              >
                Role
              </label>
              <select
                id="user-create-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="Agent">Agent</option>
                <option value="Admin">Admin</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="user-create-status"
                className="block text-xs font-semibold text-slate-700"
              >
                Status
              </label>
              <select
                id="user-create-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AppUserStatus)}
                className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Blocked">Blocked</option>
              </select>
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400"
            >
              <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isCreating ? 'Creating…' : 'Create User'}
            </button>
          </div>
        </form>

        {/* User List */}
        <ul className="mt-4 divide-y divide-slate-100">
          {sortedUsers.map((u) => {
            const isBlocked = u.status === 'Blocked';
            const isLocked = u.lockedUntilMs > nowMs;
            const isCurrent = u.username === currentUsername;
            const isEditingPin = resetUserId === u.id;

            return (
              <li
                key={u.id}
                className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-900">
                      {u.name}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                      {u.username}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                        u.role === 'Admin'
                          ? 'bg-blue-50 text-blue-800 border border-blue-200'
                          : 'bg-slate-50 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {u.role === 'Admin' && (
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      )}
                      {u.role}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        isBlocked
                          ? 'bg-red-50 text-red-800 border border-red-200'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {u.status}
                    </span>
                    {isLocked && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 border border-amber-300">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Locked {formatDurationShort(u.lockedUntilMs - nowMs)}
                      </span>
                    )}
                    {u.mustChangePin && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                        PIN change required
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isEditingPin ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={resetPinValue}
                        onChange={(e) => setResetPinValue(e.target.value)}
                        placeholder="New PIN"
                        className="h-9 w-28 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isResetting}
                        onClick={() => void handleResetSubmit(u)}
                        className="min-h-[36px] rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetUserId(null);
                          setResetPinValue('');
                        }}
                        className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setResetUserId(u.id);
                        setResetPinValue('');
                        setFeedback(null);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      Reset PIN
                    </button>
                  )}

                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleToggleBlock(u)}
                      className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap ${
                        isBlocked
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                      }`}
                    >
                      {isBlocked ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                          Unblock
                        </>
                      ) : (
                        <>
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          Block
                        </>
                      )}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Audit Log */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              Audit Log ({filteredLogs.length})
            </h2>
          </div>

          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Search user or action…"
              className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'AUTH', label: 'Logins' },
              { id: 'VOID', label: 'Voids' },
              { id: 'PAYOUT', label: 'Payouts & Transfers' },
              { id: 'USERS', label: 'Users & PINs' },
            ] as { id: LogFilter; label: string }[]
          ).map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setLogFilter(id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                logFilter === id
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredLogs.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No audit entries match yet.</p>
        ) : (
          <div className="mt-4 max-h-80 overflow-y-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs tabular-nums">
              <thead className="sticky top-0 bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Time (PHT)</th>
                  <th className="px-3 py-2">Username</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredLogs.slice(0, 150).map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-600">
                      {formatPhilippineDateTime(log.timestamp)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-slate-900">
                      {log.username}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
