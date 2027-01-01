import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  Flame,
  Info,
  Search,
  Snowflake,
  Trophy,
} from 'lucide-react';
import type { DrawGame, DrawResult } from '../types';
import {
  calculateGameDigitStats,
  formatMoney,
  getRequiredDigitsForGame,
  inferDrawGame,
  sanitizeLotteryNumberInput,
} from '../storage';

interface HistoryCheckerScreenProps {
  draws: DrawResult[];
  isAdmin?: boolean;
}

const GAME_OPTIONS: DrawGame[] = ['3D', '4D', '6D'];

const PLACEHOLDER_BY_GAME: Record<DrawGame, string> = {
  '3D': '123',
  '4D': '9252',
  '6D': '130838',
};

export function HistoryCheckerScreen({ draws, isAdmin = false }: HistoryCheckerScreenProps) {
  const [selectedGame, setSelectedGame] = useState<DrawGame>('6D');
  const [numberInput, setNumberInput] = useState('');
  const [error, setError] = useState('');
  const [checkedQuery, setCheckedQuery] = useState<{
    game: DrawGame;
    number: string;
  } | null>(null);

  const requiredDigits = getRequiredDigitsForGame(selectedGame);

  const gameDraws = useMemo(() => {
    return draws
      .filter(
        (d) =>
          inferDrawGame(d) === selectedGame &&
          d.winningNumber.length === requiredDigits &&
          /^\d+$/.test(d.winningNumber),
      )
      .sort((a, b) => {
        const byDate = b.drawDate.localeCompare(a.drawDate);
        if (byDate !== 0) return byDate;
        return b.savedAt.localeCompare(a.savedAt);
      });
  }, [draws, selectedGame, requiredDigits]);

  const digitStats = useMemo(
    () => calculateGameDigitStats(draws, selectedGame),
    [draws, selectedGame],
  );

  const hotDigitSet = useMemo(
    () =>
      new Set(
        digitStats.totalDraws > 0
          ? digitStats.hotDigits.filter((d) => d.count > 0).map((d) => d.digit)
          : [],
      ),
    [digitStats],
  );

  const coldDigitSet = useMemo(
    () =>
      new Set(
        digitStats.totalDraws > 0
          ? digitStats.coldDigits.map((d) => d.digit)
          : [],
      ),
    [digitStats],
  );

  const checkResult = useMemo(() => {
    if (!checkedQuery || checkedQuery.game !== selectedGame) return null;
    const matches = gameDraws.filter(
      (d) => d.winningNumber === checkedQuery.number,
    );
    const winningMatches = matches.filter((d) => d.winnersCount > 0);
    const carryoverMatches = matches.filter((d) => d.winnersCount === 0);
    const lastWinDate = winningMatches[0]?.drawDate ?? null;

    return {
      number: checkedQuery.number,
      game: checkedQuery.game,
      matches,
      winningMatches,
      carryoverMatches,
      winCount: winningMatches.length,
      lastWinDate,
    };
  }, [checkedQuery, selectedGame, gameDraws]);

  function handleGameChange(nextGame: DrawGame) {
    setSelectedGame(nextGame);
    setNumberInput('');
    setError('');
    setCheckedQuery(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const trimmed = numberInput.trim();
    if (!/^\d+$/.test(trimmed) || trimmed.length !== requiredDigits) {
      setError(
        `Please enter exactly ${requiredDigits} digits (numbers only) for ${selectedGame}.`,
      );
      return;
    }

    setCheckedQuery({ game: selectedGame, number: trimmed });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          History Checker
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {isAdmin
            ? 'Check if a number has won before in saved draw results and view digit frequency stats.'
            : 'Check if a number has won before in saved draw results.'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Checker Form & Results */}
        <div className={`space-y-6 ${isAdmin ? 'lg:col-span-6' : 'lg:col-span-12'}`}>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div>
                <span className="block text-sm font-semibold text-slate-800">
                  Game
                </span>
                <div
                  role="group"
                  aria-label="Select game to check"
                  className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
                >
                  {GAME_OPTIONS.map((game) => {
                    const active = selectedGame === game;
                    const digits = getRequiredDigitsForGame(game);
                    return (
                      <button
                        key={game}
                        type="button"
                        onClick={() => handleGameChange(game)}
                        className={`flex min-h-[48px] flex-col items-center justify-center rounded-lg px-2 py-1 text-sm font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white text-blue-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>{game}</span>
                        <span className="text-[11px] font-medium opacity-75">
                          {digits} digits
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="history-check-number"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Number to Check ({selectedGame} · {requiredDigits} digits)
                </label>
                <input
                  id="history-check-number"
                  type="text"
                  inputMode="numeric"
                  maxLength={requiredDigits}
                  value={numberInput}
                  onChange={(e) => {
                    setError('');
                    setNumberInput(
                      sanitizeLotteryNumberInput(e.target.value).slice(
                        0,
                        requiredDigits,
                      ),
                    );
                  }}
                  placeholder={PLACEHOLDER_BY_GAME[selectedGame]}
                  className="mt-1.5 block min-h-[56px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-center font-mono text-2xl font-bold tracking-[0.2em] text-slate-900 placeholder:tracking-normal placeholder:text-base placeholder:font-medium placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Numbers only. Leading zeros are preserved (example: 054054).
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 text-base font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 active:scale-[0.99]"
              >
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                Check History
              </button>
            </form>
          </section>

          {/* Search Result Card */}
          {checkResult && (
            <section
              aria-live="polite"
              className={`rounded-2xl border p-5 sm:p-6 ${
                checkResult.winCount > 0
                  ? 'border-emerald-300 bg-emerald-50/50'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    {checkResult.game} exact match result
                  </p>
                  <p className="mt-1 font-mono text-3xl font-bold tracking-[0.14em] text-slate-900 tabular-nums">
                    {checkResult.number}
                  </p>
                </div>
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                    checkResult.winCount > 0
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Trophy className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
                  <p className="text-xs font-medium text-slate-500">
                    Times Won Before
                  </p>
                  <p
                    className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                      checkResult.winCount > 0
                        ? 'text-emerald-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {checkResult.winCount}{' '}
                    <span className="font-sans text-sm font-semibold text-slate-600">
                      {checkResult.winCount === 1 ? 'time' : 'times'}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
                  <p className="text-xs font-medium text-slate-500">
                    Last Date Won
                  </p>
                  <p
                    className={`mt-1 text-base font-bold tabular-nums ${
                      checkResult.lastWinDate
                        ? 'font-mono text-slate-900'
                        : 'text-slate-600'
                    }`}
                  >
                    {checkResult.lastWinDate ?? 'Never won yet in saved history'}
                  </p>
                </div>
              </div>

              {checkResult.winningMatches.length > 0 && (
                <div className="mt-4 border-t border-emerald-200/80 pt-4">
                  <h3 className="text-xs font-semibold text-emerald-900">
                    Winning Dates ({checkResult.winningMatches.length})
                  </h3>
                  <ul className="mt-2 divide-y divide-emerald-200/60 text-sm tabular-nums">
                    {checkResult.winningMatches.map((d) => (
                      <li
                        key={d.id}
                        className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-2 font-medium text-slate-900">
                          <Calendar
                            className="h-4 w-4 text-emerald-700 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-mono font-semibold">{d.drawDate}</span>
                          {d.drawTime ? (
                            <span className="text-xs text-slate-500">
                              {d.drawTime}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-700 sm:text-right">
                          <span className="font-mono font-bold text-emerald-800">
                            {formatMoney(d.prizeAmount)}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {d.winnersCount}{' '}
                            {d.winnersCount === 1 ? 'winner' : 'winners'}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {checkResult.carryoverMatches.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                  <h3 className="text-xs font-semibold text-amber-900">
                    Carry-Over Draws (Not Counted as a Win)
                  </h3>
                  <ul className="mt-2 divide-y divide-amber-200/70 text-xs tabular-nums">
                    {checkResult.carryoverMatches.map((d) => (
                      <li
                        key={d.id}
                        className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <span className="font-mono font-semibold text-amber-950">
                          {d.drawDate}
                          {d.drawTime ? ` · ${d.drawTime}` : ''}
                        </span>
                        <span className="text-amber-900">
                          Prize{' '}
                          <strong className="font-mono">
                            {formatMoney(d.prizeAmount)}
                          </strong>{' '}
                          · 0 winners · No winner, prize carried over
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {checkResult.matches.length === 0 && (
                <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">
                  No saved {checkResult.game} draw results match{' '}
                  <strong className="font-mono text-slate-900">
                    {checkResult.number}
                  </strong>
                  .
                </p>
              )}
            </section>
          )}
        </div>

        {/* Right Column: Digit Statistics + Bar Chart (Admin only) */}
        {isAdmin && (
          <div className="space-y-6 lg:col-span-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                {selectedGame} Digit Statistics
              </h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {digitStats.totalDraws}{' '}
                {digitStats.totalDraws === 1 ? 'draw' : 'draws'} saved
              </span>
            </div>

            {digitStats.totalDraws === 0 ? (
              <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                No {selectedGame} draw results saved yet. Add past results in Admin to see digit frequency statistics.
              </p>
            ) : (
              <div className="mt-4 space-y-5">
                {/* Hot & Cold Digits */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                      <Flame className="h-4 w-4 text-blue-700" aria-hidden="true" />
                      Hot Digits (Top 3)
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-center tabular-nums">
                      {digitStats.hotDigits.map((item) => (
                        <div
                          key={item.digit}
                          className="rounded-lg border border-blue-200/80 bg-white py-2"
                        >
                          <p className="font-mono text-xl font-bold text-blue-700">
                            {item.digit}
                          </p>
                          <p className="text-[11px] font-medium text-slate-600">
                            {item.count}×
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Snowflake
                        className="h-4 w-4 text-slate-500"
                        aria-hidden="true"
                      />
                      Cold Digits (Least 3)
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-center tabular-nums">
                      {digitStats.coldDigits.map((item) => (
                        <div
                          key={item.digit}
                          className="rounded-lg border border-slate-200 bg-white py-2"
                        >
                          <p className="font-mono text-xl font-bold text-slate-700">
                            {item.digit}
                          </p>
                          <p className="text-[11px] font-medium text-slate-500">
                            {item.count}×
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Simple Bar Chart */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Digit Frequency (0–9)
                    </h3>
                    <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-sm bg-blue-700"
                        />
                        Hot
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-sm bg-slate-300"
                        />
                        Cold
                      </span>
                    </div>
                  </div>

                  <div
                    role="img"
                    aria-label={`Bar chart showing frequency of digits 0 to 9 for ${selectedGame} saved draws`}
                    className="mt-3 flex h-44 items-end gap-1.5 border-b border-slate-200 px-1 pt-5"
                  >
                    {digitStats.overall.map((item) => {
                      const heightPct =
                        digitStats.maxOverallCount > 0
                          ? (item.count / digitStats.maxOverallCount) * 100
                          : 0;
                      const isHot = hotDigitSet.has(item.digit);
                      const isCold = !isHot && coldDigitSet.has(item.digit);
                      return (
                        <div
                          key={item.digit}
                          className="flex h-full flex-1 flex-col items-center justify-end gap-1 tabular-nums"
                        >
                          <span className="text-[11px] font-semibold text-slate-600 leading-none">
                            {item.count}
                          </span>
                          <div
                            title={`Digit ${item.digit}: ${item.count} times`}
                            style={{
                              height: `${item.count > 0 ? Math.max(10, heightPct) : 2}%`,
                            }}
                            className={`w-full max-w-[34px] rounded-t-md transition-all duration-200 ${
                              isHot
                                ? 'bg-blue-700'
                                : isCold
                                  ? 'bg-slate-300'
                                  : 'bg-slate-500'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 flex gap-1.5 px-1">
                    {digitStats.overall.map((item) => (
                      <span
                        key={item.digit}
                        className="flex-1 text-center font-mono text-xs font-bold text-slate-800"
                      >
                        {item.digit}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Most Frequent Digit in Each Position */}
                <div className="border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Most Frequent Digit by Position
                  </h3>
                  <div
                    className={`mt-2.5 grid gap-2 text-center tabular-nums ${
                      digitStats.byPosition.length === 3
                        ? 'grid-cols-3'
                        : digitStats.byPosition.length === 4
                          ? 'grid-cols-4'
                          : 'grid-cols-3 sm:grid-cols-6'
                    }`}
                  >
                    {digitStats.byPosition.map((pos) => (
                      <div
                        key={pos.position}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5"
                      >
                        <p className="text-[11px] font-medium text-slate-500">
                          Pos {pos.position}
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-slate-900">
                          {pos.topDigits.length > 0
                            ? pos.topDigits.length > 2
                              ? 'Tie'
                              : pos.topDigits.join('/')
                            : '—'}
                        </p>
                        <p
                          className="text-[11px] text-slate-500"
                          title={
                            pos.topDigits.length > 2
                              ? `Tied digits: ${pos.topDigits.join(', ')}`
                              : undefined
                          }
                        >
                          {pos.count}×
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
          </div>
        )}
      </div>

      {/* Saved Draw Results List for Selected Game */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            Saved {selectedGame} Draw History
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {gameDraws.length} {gameDraws.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {gameDraws.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No saved {selectedGame} draw results yet. Use Admin &rarr; Add Past Draw Result to add history manually.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Draw Date</th>
                  <th className="py-2.5 pr-4">Winning Number</th>
                  <th className="py-2.5 pr-4 text-right">Prize Amount</th>
                  <th className="py-2.5 text-right">Winners</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gameDraws.map((d) => {
                  const isCarryover = d.winnersCount === 0;
                  return (
                    <tr key={d.id}>
                      <td className="py-3 pr-4 font-mono text-slate-800 whitespace-nowrap">
                        {d.drawDate}
                        {d.drawTime ? (
                          <span className="ml-1.5 font-sans text-xs text-slate-500">
                            {d.drawTime}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm font-bold tracking-wider text-slate-900">
                          {d.winningNumber}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoney(d.prizeAmount)}
                      </td>
                      <td className="py-3 text-right">
                        {isCarryover ? (
                          <span className="inline-block rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                            No winner, prize carried over
                          </span>
                        ) : (
                          <span className="font-semibold text-emerald-800">
                            {d.winnersCount}{' '}
                            {d.winnersCount === 1 ? 'winner' : 'winners'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Required Disclaimer Note */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        <p>
          Past results do not predict future draws. Every number has the same chance.
        </p>
      </div>
    </div>
  );
}
