import { useState } from 'react';
import { Calculator } from 'lucide-react';
import type { MatchTier, PrizeRates } from '../types';
import { COMMISSION_RATE, formatMoney, roundMoney } from '../storage';

interface CalculatorScreenProps {
  prizeRates: PrizeRates;
}

const GAME_TIERS: { tier: MatchTier; rateKey: keyof PrizeRates }[] = [
  { tier: 'Last 2', rateKey: 'last2' },
  { tier: '3D', rateKey: '3D' },
  { tier: '4D', rateKey: '4D' },
  { tier: '6D', rateKey: '6D' },
];

export function CalculatorScreen({ prizeRates }: CalculatorScreenProps) {
  // Prize payout calculator
  const [selectedTier, setSelectedTier] = useState<MatchTier>('3D');
  const [betAmount, setBetAmount] = useState('10');

  // Remittance calculator
  const [grossInput, setGrossInput] = useState('');
  const [payoutInput, setPayoutInput] = useState('');

  const betVal = Number(betAmount);
  const validBet = Number.isFinite(betVal) && betVal > 0 ? betVal : 0;
  const activeTierObj =
    GAME_TIERS.find((g) => g.tier === selectedTier) ?? GAME_TIERS[1];
  const activeRate = prizeRates[activeTierObj.rateKey];
  const potentialWin = roundMoney(validBet * activeRate);
  const last2SideWin = roundMoney(validBet * prizeRates.last2);

  const grossVal = Number(grossInput);
  const gross = Number.isFinite(grossVal) && grossVal > 0 ? grossVal : 0;
  const commission = roundMoney(gross * COMMISSION_RATE);
  const net = roundMoney(gross - commission);

  const payoutVal = Number(payoutInput);
  const payout = Number.isFinite(payoutVal) && payoutVal > 0 ? payoutVal : 0;
  const amountToRemit = roundMoney(net - payout);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Calculator
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Estimate lotto winnings and calculate Daily Sales commission (10%) and remittance.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Prize Win Calculator */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              Prize Calculator
            </h2>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <span className="block text-sm font-semibold text-slate-800">
                Game
              </span>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5 rounded-xl bg-slate-100 p-1">
                {GAME_TIERS.map(({ tier }) => {
                  const active = selectedTier === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSelectedTier(tier)}
                      className={`min-h-[42px] rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm whitespace-nowrap ${
                        active
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tier}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="calc-bet-amount"
                className="block text-sm font-semibold text-slate-800"
              >
                Bet Amount
              </label>
              <input
                id="calc-bet-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={betAmount}
                onChange={(e) => setBetAmount(e.target.value)}
                placeholder="10"
                className="mt-1.5 block min-h-[50px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-center font-mono text-2xl font-bold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
              />
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {[1, 10, 50, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBetAmount(String(preset))}
                    className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 tabular-nums"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 tabular-nums">
              <p className="text-xs font-medium text-emerald-800">
                {selectedTier} Prize (Rate: 1 → {formatMoney(activeRate)})
              </p>
              <p className="mt-1 font-mono text-3xl font-bold text-emerald-900">
                {formatMoney(potentialWin)}
              </p>
              {selectedTier !== 'Last 2' && (
                <p className="mt-1.5 text-xs font-medium text-emerald-800">
                  Last 2 match payout: {formatMoney(last2SideWin)} (×
                  {formatMoney(prizeRates.last2)})
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Remittance Calculator */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">
            Remittance Calculator (10%)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Gross − Commission (10%) = Net. Net − Winner Payout = Amount To Remit.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="calc-gross"
                className="block text-sm font-semibold text-slate-800"
              >
                Gross Sales
              </label>
              <input
                id="calc-gross"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={grossInput}
                onChange={(e) => setGrossInput(e.target.value)}
                placeholder="0"
                className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 font-mono text-lg font-bold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="calc-payout"
                className="block text-sm font-semibold text-slate-800"
              >
                Winner Payout (optional)
              </label>
              <input
                id="calc-payout"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={payoutInput}
                onChange={(e) => setPayoutInput(e.target.value)}
                placeholder="0"
                className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 font-mono text-lg font-bold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 tabular-nums"
              />
            </div>

            <dl className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm tabular-nums">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Gross Sales</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {formatMoney(gross)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Commission (10%)</dt>
                <dd className="font-mono font-semibold text-amber-800">
                  − {formatMoney(commission)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                <dt className="font-semibold text-slate-800">Net</dt>
                <dd className="font-mono font-bold text-slate-900">
                  {formatMoney(net)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Winner Payout</dt>
                <dd className="font-mono font-semibold text-red-700">
                  − {formatMoney(payout)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                <dt
                  className={`font-bold ${
                    amountToRemit < 0 ? 'text-orange-700' : 'text-emerald-900'
                  }`}
                >
                  {amountToRemit < 0 ? 'Admin To Transfer' : 'Agent To Remit'}
                </dt>
                <dd
                  className={`font-mono text-lg font-bold ${
                    amountToRemit < 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {formatMoney(Math.abs(amountToRemit))}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
