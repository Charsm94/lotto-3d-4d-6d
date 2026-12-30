import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Clock,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { formatPhilippineClock, getTodayLocalDate } from '../storage';

interface AgentLoginModalProps {
  nowMs: number;
  statusBanner?: string;
  onAttemptLogin: (input: {
    username: string;
    pin: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onAdminFirebaseSignIn?: (
    email: string,
    password: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onOpenAdmin?: () => void;
  forceChangePinUser?: {
    username: string;
    name: string;
  } | null;
  onCompleteForcePinChange?: (
    newPin: string,
    confirmPin: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCancelForcePinChange?: () => void;
}

export function AgentLoginModal({
  nowMs,
  statusBanner = '',
  onAttemptLogin,
  onAdminFirebaseSignIn,
  onOpenAdmin,
  forceChangePinUser = null,
  onCompleteForcePinChange,
  onCancelForcePinChange,
}: AgentLoginModalProps) {
  const [mode, setMode] = useState<'user' | 'admin-firebase'>('user');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const today = getTodayLocalDate(nowMs);
  const phClock = formatPhilippineClock(nowMs);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const trimmedUser = username.trim();
    const trimmedPin = pin.trim();

    if (!trimmedUser || !trimmedPin) {
      setError('Access Denied. Enter your username and PIN.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onAttemptLogin({
        username: trimmedUser,
        pin: trimmedPin,
      });
      if (!res.ok) {
        setError(res.error);
        setPin('');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAdminFirebaseSubmit(e: FormEvent) {
    e.preventDefault();
    if (!onAdminFirebaseSignIn) return;
    setError('');

    const trimmedEmail = adminEmail.trim();
    if (!trimmedEmail || !adminPassword) {
      setError('Please enter your Firebase Admin email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onAdminFirebaseSignIn(trimmedEmail, adminPassword);
      if (!res.ok) {
        setError(res.error);
        setAdminPassword('');
        return;
      }
      setAdminEmail('');
      setAdminPassword('');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleForcePinSubmit(e: FormEvent) {
    e.preventDefault();
    if (!onCompleteForcePinChange) return;
    setError('');

    setIsSubmitting(true);
    try {
      const res = await onCompleteForcePinChange(newPin, confirmPin);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNewPin('');
      setConfirmPin('');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-blue-700 via-blue-800 to-blue-900 px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-yellow-400 text-blue-950 shadow-md">
            {forceChangePinUser ? (
              <KeyRound className="h-7 w-7" aria-hidden="true" />
            ) : mode === 'admin-firebase' ? (
              <ShieldCheck className="h-7 w-7" aria-hidden="true" />
            ) : (
              <UserCheck className="h-7 w-7" aria-hidden="true" />
            )}
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white">
            Lotto Check PH
          </h1>
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-blue-950/50 px-3 py-1 font-mono text-xs font-semibold text-yellow-300 tabular-nums">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Philippine Time: {phClock} ({today})
          </p>
        </div>

        <div className="rounded-2xl border-2 border-yellow-400/80 bg-white p-6 shadow-xl sm:p-8">
          {forceChangePinUser ? (
            <>
              <h2 className="text-2xl font-bold tracking-tight text-blue-950">
                Change Your PIN
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-600">
                Hi <strong>{forceChangePinUser.name}</strong> (
                <span className="font-mono">{forceChangePinUser.username}</span>). For
                security, you must set a new PIN before continuing.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-semibold text-red-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleForcePinSubmit} noValidate className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="new-user-pin"
                    className="block text-sm font-bold text-slate-800"
                  >
                    New PIN
                  </label>
                  <input
                    id="new-user-pin"
                    type="password"
                    autoComplete="new-password"
                    autoFocus
                    value={newPin}
                    onChange={(e) => {
                      setNewPin(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="At least 4 characters"
                    className="mt-1.5 block min-h-[54px] w-full rounded-xl border-2 border-slate-300 bg-slate-50 px-4 text-lg text-slate-900 placeholder:text-base placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="confirm-user-pin"
                    className="block text-sm font-bold text-slate-800"
                  >
                    Confirm New PIN
                  </label>
                  <input
                    id="confirm-user-pin"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPin}
                    onChange={(e) => {
                      setConfirmPin(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Re-enter new PIN"
                    className="mt-1.5 block min-h-[54px] w-full rounded-xl border-2 border-slate-300 bg-slate-50 px-4 text-lg text-slate-900 placeholder:text-base placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex min-h-[56px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-lg font-bold text-white shadow-sm transition-colors hover:bg-blue-800 active:scale-[0.99] disabled:bg-slate-400"
                >
                  {isSubmitting ? 'Saving PIN…' : 'Save New PIN & Enter'}
                </button>

                {onCancelForcePinChange && (
                  <button
                    type="button"
                    onClick={onCancelForcePinChange}
                    className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel &amp; Log Out
                  </button>
                )}
              </form>
            </>
          ) : mode === 'admin-firebase' ? (
            <>
              <h2 className="text-2xl font-bold tracking-tight text-blue-950">
                Admin Firebase Login
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-600">
                Sign in with your authorized Firebase Admin account. Admin PIN will be required next.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-semibold text-red-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleAdminFirebaseSubmit} noValidate className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="admin-fb-email"
                    className="block text-sm font-bold text-slate-800"
                  >
                    Admin Email
                  </label>
                  <input
                    id="admin-fb-email"
                    type="email"
                    autoComplete="username"
                    autoFocus
                    value={adminEmail}
                    onChange={(e) => {
                      setAdminEmail(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter Firebase Admin email"
                    className="mt-1.5 block min-h-[54px] w-full rounded-xl border-2 border-slate-300 bg-slate-50 px-4 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-fb-password"
                    className="block text-sm font-bold text-slate-800"
                  >
                    Password
                  </label>
                  <input
                    id="admin-fb-password"
                    type="password"
                    autoComplete="current-password"
                    value={adminPassword}
                    onChange={(e) => {
                      setAdminPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter password"
                    className="mt-1.5 block min-h-[54px] w-full rounded-xl border-2 border-slate-300 bg-slate-50 px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex min-h-[56px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-lg font-bold text-white shadow-sm transition-colors hover:bg-blue-800 active:scale-[0.99] disabled:bg-slate-400"
                >
                  {isSubmitting ? 'Signing in…' : 'Sign In'}
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setMode('user');
                    setError('');
                    setAdminPassword('');
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Back to User Login
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-bold tracking-tight text-blue-950">
                User Login
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-600">
                Enter your username and PIN given by Admin
              </p>

              {statusBanner && !error && (
                <div
                  role="status"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm font-semibold text-amber-950"
                >
                  <Lock
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>{statusBanner}</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-semibold text-red-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} noValidate className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-sm font-bold text-slate-800"
                  >
                    Username
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoFocus
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter username"
                    className="mt-1.5 block min-h-[54px] w-full rounded-xl border-2 border-slate-300 bg-slate-50 px-4 text-lg font-semibold text-slate-900 placeholder:text-base placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-pin"
                    className="block text-sm font-bold text-slate-800"
                  >
                    PIN
                  </label>
                  <input
                    id="login-pin"
                    type="password"
                    autoComplete="current-password"
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter PIN"
                    className="mt-1.5 block min-h-[54px] w-full rounded-xl border-2 border-slate-300 bg-slate-50 px-4 text-lg text-slate-900 placeholder:text-base placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex min-h-[56px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-lg font-bold text-white shadow-sm transition-colors hover:bg-blue-800 active:scale-[0.99] disabled:bg-slate-400"
                >
                  {isSubmitting ? 'Checking…' : 'Login'}
                </button>
              </form>

              <p className="mt-4 text-center text-xs text-slate-500">
                No sign-up. Contact Admin if you need an account or PIN reset.
              </p>

              {(onAdminFirebaseSignIn || onOpenAdmin) && (
                <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                  {onAdminFirebaseSignIn && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('admin-firebase');
                        setError('');
                        setPin('');
                      }}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 text-sm font-bold text-blue-950 transition-colors hover:bg-yellow-300 active:scale-[0.99]"
                    >
                      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Admin Firebase Login
                    </button>
                  )}
                  {onOpenAdmin && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 active:scale-[0.99]"
                    >
                      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Admin Access
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
