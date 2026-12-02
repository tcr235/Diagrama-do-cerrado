'use client';

import React, { useEffect, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Coins,
  Info,
  ShoppingCart,
} from 'lucide-react';
import {
  ASSET_CLASS_META,
  formatBRL,
  formatPercent,
  type AssetClassType,
  type PortfolioDashboardDTO,
} from '@/lib/domain/types';

export interface SimulationClassPlanDTO {
  classType: AssetClassType;
  label: string;
  targetPercentage: number;
  currentValue: number;
  currentPercentage: number;
  idealValueAfterContribution: number;
  deficit: number;
  allocatedBudget: number;
  projectedValue: number;
  projectedPercentage: number;
}

export interface SimulationSuggestionDTO {
  assetId: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  score: number;
  targetWeightInClassPct: number;
  currentValue: number;
  idealValueInClass: number;
  deficit: number;
  suggestedAmount: number;
  currentPrice: number;
  suggestedQuantity: number | null;
  estimatedCryptoQuantity: string | null;
  actualPurchaseValue: number;
  leftoverChange: number;
  note: string | null;
}

export interface SimulationResponseDTO {
  contributionAmount: number;
  currentTotalValue: number;
  projectedTotalValue: number;
  totalAllocatedToOrders: number;
  totalLeftoverChange: number;
  classPlans: SimulationClassPlanDTO[];
  suggestions: SimulationSuggestionDTO[];
}

interface RebalanceTabProps {
  dashboard: PortfolioDashboardDTO;
  onExecuteSuggestion: (suggestion: SimulationSuggestionDTO) => void;
}

const PRESET_AMOUNTS = [500, 1000, 2500, 5000];

export function RebalanceTab({
  dashboard,
  onExecuteSuggestion,
}: RebalanceTabProps) {
  const [contributionInput, setContributionInput] = useState('1000');
  const [brokerBalanceInput, setBrokerBalanceInput] = useState('0');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [simulation, setSimulation] = useState<SimulationResponseDTO | null>(null);

  const runSimulation = async (contribVal: number, brokerVal: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/portfolios/${dashboard.portfolio.id}/simulate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contributionAmount: Math.max(0, contribVal),
            brokerBalance: Math.max(0, brokerVal),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Erro ao simular aporte.');
      } else {
        setSimulation(data);
      }
    } catch {
      setError('Falha de conexão ao simular o aporte.');
    } finally {
      setLoading(false);
    }
  };

  // Re-run whenever portfolio state or ID changes so recorded buys immediately reflect
  useEffect(() => {
    const c = parseFloat(contributionInput.replace(',', '.')) || 0;
    const b = parseFloat(brokerBalanceInput.replace(',', '.')) || 0;
    runSimulation(c, b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard.portfolio.id, dashboard.summary.totalMarketValue, dashboard.assets.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = parseFloat(contributionInput.replace(',', '.')) || 0;
    const b = parseFloat(brokerBalanceInput.replace(',', '.')) || 0;
    runSimulation(c, b);
  };

  const applyPreset = (amount: number) => {
    setContributionInput(String(amount));
    const b = parseFloat(brokerBalanceInput.replace(',', '.')) || 0;
    runSimulation(amount, b);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Contribution Input + Class Budget Breakdown */}
      <div className="lg:col-span-5 space-y-5">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-border bg-surface p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-cerrado-600" />
            <div>
              <h3 className="text-base font-semibold text-ink">
                Simulador de aporte (Buy-Only)
              </h3>
              <p className="text-xs text-ink-muted">
                O algoritmo nunca sugere vendas — rebalanceia apenas com dinheiro novo.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="contribution-amount"
                className="block text-xs font-medium text-ink mb-1"
              >
                Valor do novo aporte (R$)
              </label>
              <input
                id="contribution-amount"
                type="number"
                step="0.01"
                min="0"
                value={contributionInput}
                onChange={(e) => setContributionInput(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas/50 px-3.5 py-2.5 text-lg font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
                placeholder="1000.00"
              />
              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                {PRESET_AMOUNTS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => applyPreset(val)}
                    className="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink-muted hover:border-cerrado-600 hover:text-cerrado-700 tabular-nums transition-colors"
                  >
                    {formatBRL(val)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="broker-balance"
                className="block text-xs font-medium text-ink mb-1"
              >
                Saldo remanescente na corretora (R$, opcional)
              </label>
              <input
                id="broker-balance"
                type="number"
                step="0.01"
                min="0"
                value={brokerBalanceInput}
                onChange={(e) => setBrokerBalanceInput(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas/50 px-3.5 py-2 text-sm font-medium text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
                placeholder="0.00"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-cerrado-600 py-2.5 text-sm font-semibold text-white hover:bg-cerrado-700 disabled:opacity-60 transition-colors"
          >
            {loading ? 'Calculando distribuição...' : 'Calcular distribuição do aporte'}
          </button>

          <div className="flex items-start gap-2 rounded-lg bg-canvas px-3 py-2.5 text-xs text-ink-muted">
            <Info className="h-4 w-4 shrink-0 text-cerrado-600 mt-0.5" />
            <span>
              A Reserva de Emergência ({formatBRL(dashboard.summary.emergencyReserveBalance)}) permanece isolada fora desta simulação.
            </span>
          </div>
        </form>

        {/* Class Budget Plan */}
        {simulation && (
          <div className="rounded-xl border border-border bg-surface p-5">
            <h4 className="text-sm font-semibold text-ink mb-3">
              Orçamento por classe de ativo
            </h4>
            <div className="space-y-3">
              {simulation.classPlans
                .filter((c) => c.targetPercentage > 0 || c.currentValue > 0)
                .map((plan) => {
                  const meta = ASSET_CLASS_META[plan.classType];
                  const getsZero = plan.allocatedBudget <= 0;
                  return (
                    <div
                      key={plan.classType}
                      className="rounded-lg border border-border px-3.5 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="text-sm font-medium text-ink">
                            {plan.label}
                          </span>
                        </div>
                        <span
                          className={`text-sm font-semibold tabular-nums ${
                            getsZero ? 'text-ink-subtle' : 'text-cerrado-700'
                          }`}
                        >
                          {formatBRL(plan.allocatedBudget)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-ink-muted tabular-nums">
                        <span>
                          Atual {formatPercent(plan.currentPercentage, 1)} → Pós{' '}
                          {formatPercent(plan.projectedPercentage, 1)}
                        </span>
                        <span>Meta: {formatPercent(plan.targetPercentage, 1)}</span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Actionable Buy Checklist */}
      <div className="lg:col-span-7 space-y-4">
        {simulation && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-ink-muted">Total disponível</div>
              <div className="mt-1 text-xl font-bold text-ink tabular-nums">
                {formatBRL(simulation.contributionAmount)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-ink-muted">Alocado em compras</div>
              <div className="mt-1 text-xl font-bold text-cerrado-700 tabular-nums">
                {formatBRL(simulation.totalAllocatedToOrders)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-ink-muted">Troco restante</div>
              <div className="mt-1 text-xl font-bold text-ochre-600 tabular-nums">
                {formatBRL(simulation.totalLeftoverChange)}
              </div>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-border bg-surface overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-cerrado-600" />
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Lista de compras sugerida
                </h3>
                <p className="text-xs text-ink-muted">
                  Priorizada pelos ativos mais defasados em relação à nota do Diagrama
                </p>
              </div>
            </div>
          </div>

          {!simulation || simulation.suggestions.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <Coins className="h-8 w-8 mx-auto text-ink-subtle mb-2" />
              <p className="text-sm font-medium text-ink">
                Nenhuma compra sugerida para os parâmetros atuais.
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Informe um valor de aporte maior que zero e certifique-se de que as classes defasadas possuem ativos com nota maior que zero.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {simulation.suggestions.map((item) => {
                const meta = ASSET_CLASS_META[item.classType];
                const isIntegerAsset = meta.integerSharesOnly;
                const canBuyAtLeastOne =
                  !isIntegerAsset || (item.suggestedQuantity ?? 0) > 0;

                return (
                  <div
                    key={item.assetId}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-canvas/40 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-bold text-ink">
                          {item.ticker}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          {meta.shortLabel}
                        </span>
                        <span className="text-xs text-ink-muted tabular-nums">
                          Nota {item.score} (peso {formatPercent(item.targetWeightInClassPct, 1)} na classe)
                        </span>
                      </div>

                      <div className="text-xs text-ink-muted truncate">
                        {item.name}
                      </div>

                      <div className="flex items-center gap-3 flex-wrap pt-1 text-xs tabular-nums">
                        {isIntegerAsset ? (
                          <>
                            <span className="font-semibold text-cerrado-700 bg-cerrado-50 rounded-md px-2 py-0.5">
                              Comprar {item.suggestedQuantity ?? 0}{' '}
                              {(item.suggestedQuantity ?? 0) === 1 ? 'cota' : 'cotas'}
                            </span>
                            <span className="text-ink">
                              ≈ {formatBRL(item.actualPurchaseValue)}{' '}
                              <span className="text-ink-subtle">
                                (cotação {formatBRL(item.currentPrice)})
                              </span>
                            </span>
                            {item.leftoverChange > 0 && (
                              <span className="text-ochre-600">
                                Troco: {formatBRL(item.leftoverChange)}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="font-semibold text-cerrado-700 bg-cerrado-50 rounded-md px-2 py-0.5">
                              Aportar {formatBRL(item.actualPurchaseValue)}
                            </span>
                            {item.estimatedCryptoQuantity && (
                              <span className="text-ink-muted">
                                ≈ {item.estimatedCryptoQuantity} {item.ticker}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      {item.note && (
                        <p className="text-xs text-ochre-700 pt-0.5">
                          {item.note}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() => onExecuteSuggestion(item)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                          canBuyAtLeastOne
                            ? 'bg-cerrado-600 text-white hover:bg-cerrado-700'
                            : 'border border-border bg-canvas text-ink hover:bg-surface'
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Registrar Aporte
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
