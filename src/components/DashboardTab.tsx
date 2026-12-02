'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  TrendingUp,
  Plus,
  ClipboardCheck,
  Pencil,
  ArrowUpRight,
  AlertTriangle,
  Wallet,
} from 'lucide-react';
import { AllocationCharts } from './AllocationCharts';
import {
  ASSET_CLASS_META,
  formatBRL,
  formatPercent,
  formatQuantity,
  type AssetClassType,
  type EnrichedAssetDTO,
  type PortfolioDashboardDTO,
} from '@/lib/domain/types';

interface DashboardTabProps {
  dashboard: PortfolioDashboardDTO;
  onOpenNewAsset: () => void;
  onEditAsset: (asset: EnrichedAssetDTO) => void;
  onScoreAsset: (asset: EnrichedAssetDTO) => void;
  onRecordTransaction: (asset: EnrichedAssetDTO) => void;
  onGoToSimulator: () => void;
  onGoToSettings: () => void;
}

export function DashboardTab({
  dashboard,
  onOpenNewAsset,
  onEditAsset,
  onScoreAsset,
  onRecordTransaction,
  onGoToSimulator,
  onGoToSettings,
}: DashboardTabProps) {
  const [classFilter, setClassFilter] = useState<AssetClassType | 'ALL'>('ALL');
  const { summary, portfolio, classBreakdown, assets } = dashboard;

  const filteredAssets =
    classFilter === 'ALL'
      ? assets
      : assets.filter((a) => a.classType === classFilter);

  const isPositiveGain = summary.totalGain >= 0;
  const incomeProgressCapped = Math.min(100, Math.max(0, summary.incomeGoalProgressPct));

  return (
    <div className="space-y-6">
      {/* Architectural Wealth Header Band */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Main Invested Patrimony & Passive Income Goal */}
        <div className="lg:col-span-8 rounded-xl border border-border bg-surface p-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-border">
            <div>
              <p className="text-sm text-ink-muted font-medium">
                Patrimônio investido na carteira
              </p>
              <div className="mt-1 flex items-baseline gap-3 flex-wrap">
                <span className="text-3xl sm:text-4xl font-bold tracking-tight text-ink tabular-nums">
                  {formatBRL(summary.totalMarketValue)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                    isPositiveGain
                      ? 'bg-cerrado-50 text-cerrado-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {isPositiveGain ? '+' : ''}
                  {formatPercent(summary.totalReturnPct)} ({isPositiveGain ? '+' : ''}
                  {formatBRL(summary.totalGain)})
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
                Custo de aquisição no livro-razão: {formatBRL(summary.totalInvested)}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onGoToSimulator}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cerrado-600 px-4 py-2 text-sm font-medium text-white hover:bg-cerrado-700 transition-colors"
              >
                <ArrowUpRight className="h-4 w-4" />
                Simular aporte
              </button>
              <button
                type="button"
                onClick={onOpenNewAsset}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-canvas transition-colors"
              >
                <Plus className="h-4 w-4" />
                Novo ativo
              </button>
            </div>
          </div>

          {/* Passive Income Goal Bar */}
          <div className="pt-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-cerrado-600" />
                <span className="text-sm font-semibold text-ink">
                  Renda passiva estimada
                </span>
              </div>
              <div className="text-sm tabular-nums">
                <span className="font-bold text-cerrado-700">
                  {formatBRL(summary.estimatedMonthlyIncome)}/mês
                </span>
                {portfolio.targetMonthlyIncome > 0 && (
                  <span className="text-ink-muted">
                    {' '}
                    de {formatBRL(portfolio.targetMonthlyIncome)} ({formatPercent(summary.incomeGoalProgressPct, 1)})
                  </span>
                )}
              </div>
            </div>

            {portfolio.targetMonthlyIncome > 0 ? (
              <div className="mt-2.5">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-canvas border border-border">
                  <div
                    className="h-full rounded-full bg-cerrado-600 transition-all duration-300"
                    style={{ width: `${incomeProgressCapped}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-ink-muted tabular-nums">
                  <span>Projeção anual: {formatBRL(summary.estimatedAnnualIncome)}</span>
                  <span>
                    Faltam{' '}
                    {formatBRL(
                      Math.max(
                        0,
                        portfolio.targetMonthlyIncome - summary.estimatedMonthlyIncome
                      )
                    )}
                    /mês para a meta
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-ink-muted">
                Defina uma meta mensal em &ldquo;Metas &amp; Carteiras&rdquo; para acompanhar seu progresso de independência financeira.
              </p>
            )}
          </div>
        </div>

        {/* Separated Emergency Reserve Card */}
        <div className="lg:col-span-4 rounded-xl border border-cerrado-200 bg-cerrado-50/50 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-cerrado-800">
                <ShieldCheck className="h-5 w-5 text-cerrado-600" />
                <h3 className="text-sm font-semibold">Reserva de emergência</h3>
              </div>
              <button
                type="button"
                onClick={onGoToSettings}
                className="text-xs font-medium text-cerrado-700 hover:underline"
              >
                Atualizar saldo
              </button>
            </div>

            <div className="mt-3 text-3xl font-bold text-ink tabular-nums">
              {formatBRL(summary.emergencyReserveBalance)}
            </div>
            <p className="mt-2 text-xs text-ink-muted leading-relaxed">
              Mantida em conta separada para liquidez imediata.{' '}
              <strong className="font-semibold text-cerrado-800">
                Excluída da matemática de rebalanceamento
              </strong>{' '}
              para não distorcer suas metas de Renda Fixa.
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-cerrado-200/70 flex items-center justify-between text-xs">
            <span className="text-ink-muted flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5" />
              Patrimônio total (com reserva)
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {formatBRL(summary.totalPatrimonyWithReserve)}
            </span>
          </div>
        </div>
      </div>

      {/* Warning if any asset is missing DY */}
      {summary.assetsMissingDYCount > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-ochre-100 bg-ochre-50 px-4 py-2.5 text-xs text-ochre-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {summary.assetsMissingDYCount}{' '}
              {summary.assetsMissingDYCount === 1
                ? 'ativo de renda variável está sem Dividend Yield 12m disponível.'
                : 'ativos de renda variável estão sem Dividend Yield 12m disponível.'}{' '}
              Informe o DY manual editando o ativo para refinar a estimativa de renda passiva.
            </span>
          </div>
        </div>
      )}

      {/* Allocation Charts */}
      <AllocationCharts
        classBreakdown={classBreakdown}
        totalMarketValue={summary.totalMarketValue}
      />

      {/* Portfolio Assets Table */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-border">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Posição detalhada da carteira
            </h3>
            <p className="text-xs text-ink-muted">
              Quantidades e preço médio derivados automaticamente do livro-razão
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setClassFilter('ALL')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                classFilter === 'ALL'
                  ? 'bg-ink text-white'
                  : 'bg-canvas text-ink-muted hover:text-ink'
              }`}
            >
              Todas ({assets.length})
            </button>
            {classBreakdown
              .filter((c) => c.assetCount > 0)
              .map((c) => (
                <button
                  key={c.classType}
                  type="button"
                  onClick={() => setClassFilter(c.classType)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    classFilter === c.classType
                      ? 'bg-ink text-white'
                      : 'bg-canvas text-ink-muted hover:text-ink'
                  }`}
                >
                  {ASSET_CLASS_META[c.classType].shortLabel} ({c.assetCount})
                </button>
              ))}
          </div>
        </div>

        {filteredAssets.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-ink">
              Nenhum ativo cadastrado nesta seleção.
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Adicione seus ativos de Renda Fixa, Ações, FIIs ou Cripto para começar a pontuar e rebalancear.
            </p>
            <button
              type="button"
              onClick={onOpenNewAsset}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-cerrado-600 px-4 py-2 text-sm font-medium text-white hover:bg-cerrado-700"
            >
              <Plus className="h-4 w-4" />
              Cadastrar primeiro ativo
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-canvas/60 text-xs font-medium text-ink-muted">
                  <th className="py-3 pl-5 pr-3">Ativo</th>
                  <th className="py-3 px-3">Classe</th>
                  <th className="py-3 px-3 text-right">Qtd.</th>
                  <th className="py-3 px-3 text-right">Preço Médio</th>
                  <th className="py-3 px-3 text-right">Preço Atual</th>
                  <th className="py-3 px-3 text-right">Valor Total</th>
                  <th className="py-3 px-3 text-right">Rentab.</th>
                  <th className="py-3 px-3 text-center">Nota</th>
                  <th className="py-3 px-3 text-right">Atual vs Alvo</th>
                  <th className="py-3 pl-3 pr-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm">
                {filteredAssets.map((asset) => {
                  const meta = ASSET_CLASS_META[asset.classType];
                  const isGain = asset.gainValue >= 0;
                  const diffWeight =
                    asset.currentWeightPortfolioPct - asset.targetWeightPortfolioPct;

                  return (
                    <tr
                      key={asset.id}
                      className="hover:bg-canvas/40 transition-colors"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="font-semibold text-ink">{asset.ticker}</div>
                        <div className="text-xs text-ink-muted truncate max-w-[180px]">
                          {asset.name}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border border-border bg-canvas text-ink"
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          {meta.shortLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-ink">
                        {asset.classType === 'RENDA_FIXA'
                          ? '—'
                          : formatQuantity(asset.quantity, asset.classType)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-ink-muted">
                        {asset.classType === 'RENDA_FIXA'
                          ? formatBRL(asset.totalInvested)
                          : formatBRL(asset.averagePrice)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        <div className="font-medium text-ink">
                          {asset.classType === 'RENDA_FIXA'
                            ? 'Curva / Saldo'
                            : formatBRL(asset.currentPrice)}
                        </div>
                        {asset.classType !== 'RENDA_FIXA' && (
                          <div className="text-[11px] text-ink-subtle">
                            {asset.quoteSource === 'MANUAL'
                              ? 'Manual'
                              : asset.quoteSource === 'LEDGER_FALLBACK'
                                ? 'Últ. compra'
                                : asset.quoteSource === 'YAHOO'
                                  ? 'Yahoo'
                                  : asset.quoteSource === 'BRAPI'
                                    ? 'Brapi'
                                    : asset.quoteSource === 'COINGECKO'
                                      ? 'CoinGecko'
                                      : asset.quoteIsStale
                                        ? 'Cache (desat.)'
                                        : 'Cache'}
                            {asset.quoteUpdatedAt && asset.quoteSource !== 'MANUAL'
                              ? ` · ${new Date(asset.quoteUpdatedAt).toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  timeZone: 'America/Sao_Paulo',
                                })}`
                              : ''}
                          </div>
                        )}
                        {(asset.classType === 'ACOES_NACIONAIS' || asset.classType === 'FIIS') && (
                          <div className="text-[10px] text-ink-subtle">
                            {asset.effectiveDY !== null
                              ? `DY ${formatPercent(asset.effectiveDY * 100, 1)}${asset.dySource === 'MANUAL' ? ' (Manual)' : ''}`
                              : 'DY indisponível'}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-semibold text-ink">
                        {formatBRL(asset.currentValue)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        <span
                          className={`text-xs font-semibold ${
                            isGain ? 'text-cerrado-700' : 'text-red-600'
                          }`}
                        >
                          {isGain ? '+' : ''}
                          {formatPercent(asset.returnPct)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center tabular-nums">
                        <button
                          type="button"
                          onClick={() => onScoreAsset(asset)}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-2 py-0.5 text-xs font-semibold text-ink hover:border-cerrado-600 hover:text-cerrado-700 transition-colors"
                          title="Responder perguntas ou ajustar nota"
                        >
                          {asset.score}/{asset.maxScore}
                        </button>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums">
                        <div className="text-xs font-semibold text-ink">
                          {formatPercent(asset.currentWeightPortfolioPct, 1)}{' '}
                          <span className="font-normal text-ink-subtle">
                            / {formatPercent(asset.targetWeightPortfolioPct, 1)}
                          </span>
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            diffWeight < -0.5
                              ? 'text-ochre-600'
                              : diffWeight > 0.5
                                ? 'text-ink-subtle'
                                : 'text-cerrado-600'
                          }`}
                        >
                          {diffWeight < -0.5
                            ? `Falta ${formatPercent(Math.abs(diffWeight), 1)}`
                            : diffWeight > 0.5
                              ? `Acima ${formatPercent(diffWeight, 1)}`
                              : 'Equilibrado'}
                        </div>
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onRecordTransaction(asset)}
                            className="rounded-md p-1.5 text-ink-muted hover:bg-cerrado-50 hover:text-cerrado-700 transition-colors"
                            title="Registrar compra ou movimentação"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onScoreAsset(asset)}
                            className="rounded-md p-1.5 text-ink-muted hover:bg-cerrado-50 hover:text-cerrado-700 transition-colors"
                            title="Questionário de notas"
                          >
                            <ClipboardCheck className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditAsset(asset)}
                            className="rounded-md p-1.5 text-ink-muted hover:bg-canvas hover:text-ink transition-colors"
                            title="Editar ativo, cotação manual ou DY"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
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
