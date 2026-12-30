import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  History,
  Search,
  Ticket as TicketIcon,
  Trophy,
} from 'lucide-react';
import type { DrawGame, DrawResult, TabId, Ticket } from '../types';
import {
  formatMoney,
  getRequiredDigitsForGame,
  getTicketBets,
  getTicketKey,
  inferDrawGame,
  sanitizeLotteryNumberInput,
} from '../storage';
import { StatusBadge } from './StatusBadge';

interface CheckQuickScreenProps {
  draws: DrawResult[];
  tickets: Ticket[];
  onNavigate: (tab: TabId) => void;
}

const GAME_OPTIONS: DrawGame[] = ['3D', '4D', '6D'];

export function CheckQuickScreen({
  draws,
  tickets,
  onNavigate,
}: CheckQuickScreenProps) {
  const [game, setGame] = useState<DrawGame>('3D');
  const [numberInput, setNumberInput] = useState('');
  const [error, setError] = useState('');
  const [checked, setChecked] = useState<{ game: DrawGame; number: string } | null>(
    null,
  );

  const requiredDigits = getRequiredDigitsForGame(game);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const trimmed = numberInput.trim();
    if (!/^\d+$/.test(trimmed) || trimmed.length !== requiredDigits) {
      setError(`Please enter exactly ${requiredDigits} digits for ${game}.`);
      return;
    }
    setChecked({ game, number: trimmed });
  }

  const drawMatches = useMemo(() => {
    if (!checked) return [];
    return draws
      .filter(
        (d) =>
          inferDrawGame(d) === checked.game && d.winningNumber === checked.number,
      )
      .sort((a, b) => b.drawDate.localeCompare(a.drawDate));
  }, [draws, checked]);

  const winMatches = useMemo(
    () => drawMatches.filter((d) => d.winnersCount > 0),
    [drawMatches],
  );

  const ticketMatches = useMemo(() => {
    if (!checked) return [];
    return tickets
      .filter((t) =>
        getTicketBets(t).some((b) => b.chosenNumber === checked.number),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [tickets, checked]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Check Number
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Check a 3D, 4D, or 6D number against saved draw history and your tickets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('history')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <History className="h-4 w-4 shrink-0" aria-hidden="true" />
          Full History Stats
        </button>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="block text-sm font-semibold text-slate-800">
                Game
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {GAME_OPTIONS.map((opt) => {
                  const active = game === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setGame(opt);
                        setNumberInput((prev) =>
                          prev.slice(0, getRequiredDigitsForGame(opt)),
                        );
                        setError('');
                        setChecked(null);
                      }}
                      className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="quick-check-number"
                className="block text-sm font-semibold text-slate-800"
              >
                Number ({requiredDigits} digits)
              </label>
              <input
                id="quick-check-number"
                type="text"
                inputMode="numeric"
                maxLength={requiredDigits}
                value={numberInput}
                onChange={(e) => {
                  setNumberInput(
                    sanitizeLotteryNumberInput(e.target.value).slice(
                      0,
                      requiredDigits,
                    ),
                  );
                  if (error) setError('');
                }}
                placeholder={game === '3D' ? '123' : game === '4D' ? '9252' : '130838'}
                className="mt-1.5 block min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-center font-mono text-2xl font-bold tracking-[0.16em] text-slate-900 placeholder:tracking-normal placeholder:text-base placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            Check Now
          </button>
        </form>
      </section>

      {checked && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                Draw History ({checked.game} · {checked.number})
              </h2>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 tabular-nums">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Times Won</p>
                <p className="mt-0.5 font-mono text-2xl font-bold text-slate-900">
                  {winMatches.length}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Last Won Date</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {winMatches[0]?.drawDate ?? 'Never won yet'}
                </p>
              </div>
            </div>

            {drawMatches.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100 text-sm tabular-nums">
                {drawMatches.map((d) => (
                  <li
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {d.drawDate}
                    </span>
                    <span className="text-xs text-slate-600">
                      {d.winnersCount === 0
                        ? `Prize ${formatMoney(d.prizeAmount)} · No winner, prize carried over`
                        : `Prize ${formatMoney(d.prizeAmount)} · ${d.winnersCount} ${d.winnersCount === 1 ? 'winner' : 'winners'}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TicketIcon className="h-5 w-5 text-blue-700" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">
                  Matching Tickets ({ticketMatches.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tickets')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
              >
                Open Tickets
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {ticketMatches.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No loaded tickets contain {checked.number}.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 text-sm tabular-nums">
                {ticketMatches.map((t) => (
                  <li
                    key={getTicketKey(t)}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">
                        {t.buyerName}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">
                          {t.id}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {t.date} {t.drawTime ? `· ${t.drawTime}` : ''} · Amount{' '}
                        {formatMoney(t.amount)}
                      </p>
                    </div>
                    <StatusBadge status={t.status} paid={t.paid} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
