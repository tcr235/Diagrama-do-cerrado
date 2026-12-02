'use client';

import React, { useEffect, useState } from 'react';
import Decimal from 'decimal.js';
import {
  BookOpen,
  CheckCircle2,
  Plus,
  Save,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  ASSET_CLASS_LIST,
  ASSET_CLASS_META,
  formatBRL,
  formatQuantity,
  type AssetClassType,
  type PortfolioDashboardDTO,
} from '@/lib/domain/types';

interface TransactionRowDTO {
  id: string;
  assetId: string;
  ticker: string;
  assetName: string;
  classType: AssetClassType;
  type: 'BUY' | 'SELL' | 'SPLIT' | 'BONUS';
  date: string;
  quantity: string;
  unitPrice: number;
  fees: number;
  irrf?: number;
  totalValue: number;
  notes: string | null;
}

const TX_BADGE: Record<TransactionRowDTO['type'], { label: string; cls: string }> = {
  BUY: { label: 'Compra', cls: 'bg-cerrado-50 text-cerrado-700' },
  SELL: { label: 'Venda', cls: 'bg-red-50 text-red-700' },
  SPLIT: { label: 'Desdobr.', cls: 'bg-ochre-50 text-ochre-700' },
  BONUS: { label: 'Bonif.', cls: 'bg-blue-50 text-blue-700' },
};

interface SettingsTargetsTabProps {
  dashboard: PortfolioDashboardDTO;
  portfoliosCount: number;
  onRefreshDashboard: () => Promise<void>;
  onRefreshPortfolios: () => Promise<void>;
  onDeletePortfolio: (id: string) => Promise<void>;
  onOpenNewTransaction: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsTargetsTab({
  dashboard,
  portfoliosCount,
  onRefreshDashboard,
  onRefreshPortfolios,
  onDeletePortfolio,
  onOpenNewTransaction,
  onNotify,
}: SettingsTargetsTabProps) {
  const [name, setName] = useState(dashboard.portfolio.name);
  const [description, setDescription] = useState(dashboard.portfolio.description ?? '');
  const [targetMonthlyIncome, setTargetMonthlyIncome] = useState(
    String(dashboard.portfolio.targetMonthlyIncome)
  );
  const [emergencyReserve, setEmergencyReserve] = useState(
    String(dashboard.portfolio.emergencyReserveBalance)
  );
  const [targets, setTargets] = useState<Record<AssetClassType, string>>(() => {
    const initial = {} as Record<AssetClassType, string>;
    for (const c of dashboard.classBreakdown) {
      initial[c.classType] = String(c.targetPercentage);
    }
    return initial;
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<TransactionRowDTO[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);

  useEffect(() => {
    setName(dashboard.portfolio.name);
    setDescription(dashboard.portfolio.description ?? '');
    setTargetMonthlyIncome(String(dashboard.portfolio.targetMonthlyIncome));
    setEmergencyReserve(String(dashboard.portfolio.emergencyReserveBalance));
    const nextTargets = {} as Record<AssetClassType, string>;
    for (const c of dashboard.classBreakdown) {
      nextTargets[c.classType] = String(c.targetPercentage);
    }
    setTargets(nextTargets);
    setError(null);
  }, [dashboard]);

  const loadTransactions = async () => {
    setLoadingTx(true);
    try {
      const res = await fetch(
        `/api/transactions?portfolioId=${dashboard.portfolio.id}`
      );
      if (res.ok) {
        setTransactions(await res.json());
      }
    } finally {
      setLoadingTx(false);
    }
  };

  useEffect(() => {
    loadTransactions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard.portfolio.id, dashboard.summary.totalInvested]);

  const targetSum = ASSET_CLASS_LIST.reduce((acc, cls) => {
    const num = parseFloat((targets[cls] ?? '0').replace(',', '.'));
    return acc.plus(Number.isFinite(num) ? num : 0);
  }, new Decimal(0));

  const isTargetSumValid = targetSum.eq(100);

  const applyPreset = (preset: 'acumulacao' | 'renda') => {
    if (preset === 'acumulacao') {
      setTargets({
        RENDA_FIXA: '25',
        ACOES_NACIONAIS: '40',
        FIIS: '20',
        CRIPTO: '10',
        INTERNACIONAL: '5',
      });
    } else {
      setTargets({
        RENDA_FIXA: '60',
        ACOES_NACIONAIS: '15',
        FIIS: '25',
        CRIPTO: '0',
        INTERNACIONAL: '0',
      });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isTargetSumValid) {
      setError(`A soma das metas por classe precisa fechar em 100% (atual: ${targetSum.toFixed(2)}%).`);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/portfolios/${dashboard.portfolio.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          targetMonthlyIncome: parseFloat(targetMonthlyIncome.replace(',', '.')) || 0,
          emergencyReserveBalance: parseFloat(emergencyReserve.replace(',', '.')) || 0,
          targets: ASSET_CLASS_LIST.map((cls) => ({
            classType: cls,
            targetPercentage: parseFloat((targets[cls] ?? '0').replace(',', '.')) || 0,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Erro ao salvar configurações.');
      } else {
        await Promise.all([onRefreshPortfolios(), onRefreshDashboard()]);
        onNotify('Metas e dados da carteira salvos com sucesso.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTx = async (id: string) => {
    const res = await fetch(`/api/transactions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await loadTransactions();
      await onRefreshDashboard();
      onNotify('Movimentação removida e preço médio recalculado.');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveSettings}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
      >
        {/* Portfolio Metadata & Emergency Reserve */}
        <div className="lg:col-span-6 rounded-xl border border-border bg-surface p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-ink">
              Configurações da carteira
            </h3>
            <p className="text-xs text-ink-muted">
              Defina o nome do perfil, meta de renda passiva e saldo da reserva de emergência.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Nome da carteira
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3.5 py-2 text-sm font-medium text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Descrição / Objetivo (opcional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3.5 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">
                Meta de renda mensal (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={targetMonthlyIncome}
                onChange={(e) => setTargetMonthlyIncome(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas/50 px-3.5 py-2 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1">
                Reserva de emergência (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={emergencyReserve}
                onChange={(e) => setEmergencyReserve(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas/50 px-3.5 py-2 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-ink-subtle">
                Exibida à parte e excluída do rebalanceamento.
              </p>
            </div>
          </div>

          {portfoliosCount > 1 && (
            <div className="pt-3 border-t border-border flex items-center justify-between">
              <span className="text-xs text-ink-muted">
                Excluir esta carteira e todo o seu histórico
              </span>
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `Tem certeza que deseja excluir "${dashboard.portfolio.name}"? Esta ação não pode ser desfeita.`
                    )
                  ) {
                    onDeletePortfolio(dashboard.portfolio.id);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Excluir carteira
              </button>
            </div>
          )}
        </div>

        {/* Asset Class Targets (Must sum 100%) */}
        <div className="lg:col-span-6 rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-ink">
                Metas por classe de ativo
              </h3>
              <p className="text-xs text-ink-muted">
                A soma deve totalizar exatamente 100%.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('acumulacao')}
                className="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink hover:border-cerrado-600"
              >
                Perfil Acumulação
              </button>
              <button
                type="button"
                onClick={() => applyPreset('renda')}
                className="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink hover:border-cerrado-600"
              >
                Perfil Renda
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {ASSET_CLASS_LIST.map((cls) => {
              const meta = ASSET_CLASS_META[cls];
              return (
                <div
                  key={cls}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-sm font-medium text-ink">
                      {meta.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={targets[cls] ?? '0'}
                      onChange={(e) =>
                        setTargets((prev) => ({
                          ...prev,
                          [cls]: e.target.value,
                        }))
                      }
                      className="w-24 rounded-md border border-border bg-canvas/50 px-2.5 py-1.5 text-right text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
                    />
                    <span className="text-xs text-ink-muted w-4">%</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div
            className={`flex items-center justify-between rounded-lg px-3.5 py-2.5 text-xs font-semibold tabular-nums ${
              isTargetSumValid
                ? 'bg-cerrado-50 text-cerrado-700'
                : 'bg-red-50 text-red-700'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              {isTargetSumValid ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <AlertCircle className="h-4 w-4" />
              )}
              Total das metas
            </span>
            <span>{targetSum.toFixed(2)}% / 100,00%</span>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || !isTargetSumValid}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cerrado-600 py-2.5 text-sm font-semibold text-white hover:bg-cerrado-700 disabled:opacity-50 transition-colors"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Salvando alterações...' : 'Salvar configurações e metas'}
          </button>
        </div>
      </form>

      {/* Ledger Transactions History (Phase 2 IRPF Foundation) */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-cerrado-600" />
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Livro-Razão de movimentações ({transactions.length})
              </h3>
              <p className="text-xs text-ink-muted">
                Fonte da verdade para quantidade, preço médio e futura apuração auxiliar de IRPF.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenNewTransaction}
            disabled={dashboard.assets.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Nova movimentação
          </button>
        </div>

        {loadingTx ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            Carregando movimentações...
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            Nenhuma movimentação registrada no livro-razão.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-canvas/60 text-xs font-medium text-ink-muted">
                  <th className="py-2.5 pl-5 pr-3">Data</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Ativo</th>
                  <th className="py-2.5 px-3 text-right">Quantidade</th>
                  <th className="py-2.5 px-3 text-right">Preço Unit.</th>
                  <th className="py-2.5 px-3 text-right">Taxas</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3">Obs.</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {transactions.map((tx) => {
                  const badge = TX_BADGE[tx.type];
                  return (
                    <tr key={tx.id} className="hover:bg-canvas/40">
                      <td className="py-3 pl-5 pr-3 tabular-nums text-xs text-ink-muted">
                        {new Date(tx.date).toLocaleDateString('pt-BR', {
                          timeZone: 'UTC',
                        })}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-ink">
                        {tx.ticker}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-ink">
                        {formatQuantity(tx.quantity, tx.classType)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-ink-muted">
                        {formatBRL(tx.unitPrice)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-ink-muted">
                        <div>{formatBRL(tx.fees)}</div>
                        {tx.irrf && tx.irrf > 0 ? (
                          <div className="text-[10px] text-ink-subtle">
                            IRRF {formatBRL(tx.irrf)}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">
                        {formatBRL(tx.totalValue)}
                      </td>
                      <td className="py-3 px-3 text-xs text-ink-muted max-w-[160px] truncate">
                        {tx.notes || '—'}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteTx(tx.id)}
                          className="rounded-md p-1.5 text-ink-subtle hover:bg-red-50 hover:text-red-600 transition-colors"
                          title="Excluir movimentação"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
