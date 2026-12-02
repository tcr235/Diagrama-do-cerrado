'use client';

import React, { useCallback, useState } from 'react';
import {
  BarChart3,
  Calculator,
  ClipboardCheck,
  Coins,
  FileSpreadsheet,
  FolderPlus,
  RefreshCw,
  Sliders,
  CheckCircle2,
  Compass,
} from 'lucide-react';
import { DashboardTab } from './DashboardTab';
import { RebalanceTab, type SimulationSuggestionDTO } from './RebalanceTab';
import { AssetsScoringTab } from './AssetsScoringTab';
import { PassiveIncomeTab } from './PassiveIncomeTab';
import { SettingsTargetsTab } from './SettingsTargetsTab';
import { IrpfTab } from './IrpfTab';
import {
  AssetFormModal,
  CreatePortfolioModal,
  TransactionModal,
  type TransactionModalPreset,
} from './Modals';
import type {
  EnrichedAssetDTO,
  PortfolioDashboardDTO,
} from '@/lib/domain/types';

export interface PortfolioListItem {
  id: string;
  name: string;
  description: string | null;
  assetsCount: number;
}

type ActiveTab = 'dashboard' | 'rebalance' | 'scoring' | 'income' | 'irpf' | 'settings';

const NAV_TABS: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Visão Geral', icon: BarChart3 },
  { id: 'rebalance', label: 'Simulador de Aporte', icon: Calculator },
  { id: 'scoring', label: 'Ativos & Notas', icon: ClipboardCheck },
  { id: 'income', label: 'Renda Passiva', icon: Coins },
  { id: 'irpf', label: 'IRPF', icon: FileSpreadsheet },
  { id: 'settings', label: 'Metas & Carteiras', icon: Sliders },
];

interface MeuDiagramaAppProps {
  initialPortfolios: PortfolioListItem[];
  initialDashboard: PortfolioDashboardDTO | null;
}

export function MeuDiagramaApp({
  initialPortfolios,
  initialDashboard,
}: MeuDiagramaAppProps) {
  const [portfolios, setPortfolios] = useState<PortfolioListItem[]>(initialPortfolios);
  const [dashboard, setDashboard] = useState<PortfolioDashboardDTO | null>(
    initialDashboard
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [scoringAssetId, setScoringAssetId] = useState<string | null>(null);

  const [refreshingQuotes, setRefreshingQuotes] = useState(false);
  const [switchingPortfolio, setSwitchingPortfolio] = useState(false);
  const [irpfRefreshSignal, setIrpfRefreshSignal] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [createPortfolioOpen, setCreatePortfolioOpen] = useState(false);
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<EnrichedAssetDTO | null>(null);
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txPreset, setTxPreset] = useState<TransactionModalPreset | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const refreshPortfoliosList = useCallback(async () => {
    const res = await fetch('/api/portfolios');
    if (res.ok) {
      const data = await res.json();
      setPortfolios(
        data.map((p: PortfolioListItem) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          assetsCount: p.assetsCount,
        }))
      );
    }
  }, []);

  const loadPortfolioDashboard = useCallback(
    async (
      portfolioId: string,
      opts?: { forceRefresh?: boolean; fast?: boolean }
    ) => {
      const query = opts?.forceRefresh
        ? '?refresh=true'
        : opts?.fast !== false
          ? '?fast=true'
          : '';
      const res = await fetch(`/api/portfolios/${portfolioId}${query}`);
      if (res.ok) {
        const data = (await res.json()) as PortfolioDashboardDTO;
        setDashboard(data);
      }
    },
    []
  );

  const handleSwitchPortfolio = async (nextId: string) => {
    setSwitchingPortfolio(true);
    try {
      await loadPortfolioDashboard(nextId);
      setScoringAssetId(null);
    } finally {
      setSwitchingPortfolio(false);
    }
  };

  const handleRefreshQuotes = async () => {
    if (!dashboard) return;
    setRefreshingQuotes(true);
    try {
      await loadPortfolioDashboard(dashboard.portfolio.id, { forceRefresh: true });
      showToast('Cotações de mercado atualizadas.');
    } finally {
      setRefreshingQuotes(false);
    }
  };

  const handleDeletePortfolio = async (id: string) => {
    const res = await fetch(`/api/portfolios/${id}`, { method: 'DELETE' });
    if (res.ok) {
      const listRes = await fetch('/api/portfolios');
      if (listRes.ok) {
        const nextList = (await listRes.json()) as PortfolioListItem[];
        setPortfolios(nextList);
        if (nextList[0]) {
          await loadPortfolioDashboard(nextList[0].id);
          setScoringAssetId(null);
          setActiveTab('dashboard');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
      showToast('Carteira excluída.');
    }
  };

  const handleExecuteSuggestion = (suggestion: SimulationSuggestionDTO) => {
    const isRF = suggestion.classType === 'RENDA_FIXA';
    const isCrypto = suggestion.classType === 'CRIPTO';

    if (isRF) {
      setTxPreset({
        assetId: suggestion.assetId,
        type: 'BUY',
        quantity: '1',
        unitPrice: suggestion.actualPurchaseValue.toFixed(2),
        notes: 'Aporte do Simulador',
      });
    } else if (isCrypto) {
      setTxPreset({
        assetId: suggestion.assetId,
        type: 'BUY',
        quantity: suggestion.estimatedCryptoQuantity ?? '0.00100000',
        unitPrice: suggestion.currentPrice.toFixed(2),
        notes: 'Aporte do Simulador',
      });
    } else {
      setTxPreset({
        assetId: suggestion.assetId,
        type: 'BUY',
        quantity: String(Math.max(1, suggestion.suggestedQuantity ?? 1)),
        unitPrice: suggestion.currentPrice.toFixed(2),
        notes: 'Aporte do Simulador',
      });
    }
    setTxModalOpen(true);
  };

  const handleOpenAssetTransaction = (asset: EnrichedAssetDTO) => {
    setTxPreset({
      assetId: asset.id,
      type: 'BUY',
      quantity: asset.classType === 'RENDA_FIXA' ? '1' : '1',
      unitPrice:
        asset.classType === 'RENDA_FIXA'
          ? ''
          : asset.currentPrice > 0
            ? String(asset.currentPrice)
            : '',
    });
    setTxModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm print:hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-4">
            {/* Brand + Portfolio Switcher */}
            <div className="flex items-center gap-4 min-w-0">
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cerrado-600 text-white">
                  <Compass className="h-5 w-5" />
                </div>
                <div className="hidden sm:block leading-tight">
                  <div className="text-sm font-bold tracking-tight text-ink">
                    Meu Diagrama
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    Gestão e Rebalanceamento
                  </div>
                </div>
              </div>

              <div className="h-6 w-px bg-border hidden sm:block" />

              {/* Multi-Portfolio Selector */}
              <div className="flex items-center gap-2 min-w-0">
                <label htmlFor="portfolio-select" className="sr-only">
                  Selecionar carteira
                </label>
                <select
                  id="portfolio-select"
                  value={dashboard?.portfolio.id ?? ''}
                  disabled={switchingPortfolio}
                  onChange={(e) => handleSwitchPortfolio(e.target.value)}
                  className="max-w-[210px] sm:max-w-[290px] truncate rounded-lg border border-border bg-canvas px-3 py-1.5 text-sm font-semibold text-ink hover:border-cerrado-600 focus:border-cerrado-600 focus:bg-surface focus:outline-none transition-colors"
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCreatePortfolioOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas transition-colors shrink-0"
                  title="Criar nova carteira"
                >
                  <FolderPlus className="h-4 w-4 text-cerrado-600" />
                  <span className="hidden md:inline">Nova carteira</span>
                </button>
              </div>
            </div>

            {/* Right: Market Quote Refresh */}
            <div className="flex items-center gap-3 shrink-0">
              {dashboard?.lastQuoteSyncAt && (
                <span className="hidden lg:inline text-xs text-ink-subtle tabular-nums">
                  Cotações:{' '}
                  {new Date(dashboard.lastQuoteSyncAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'America/Sao_Paulo',
                  })}
                </span>
              )}
              <button
                type="button"
                onClick={handleRefreshQuotes}
                disabled={refreshingQuotes || !dashboard}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-cerrado-600 hover:text-cerrado-700 disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingQuotes ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">
                  {refreshingQuotes ? 'Atualizando...' : 'Atualizar cotações'}
                </span>
              </button>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav
            aria-label="Seções da carteira"
            className="-mb-px flex items-center gap-1 overflow-x-auto"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-3 text-xs sm:text-sm font-medium transition-colors ${
                    isActive
                      ? 'border-cerrado-600 text-cerrado-700 font-semibold'
                      : 'border-transparent text-ink-muted hover:text-ink hover:border-border'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6">
        {!dashboard ? (
          <div className="rounded-xl border border-border bg-surface p-12 text-center">
            <h2 className="text-lg font-semibold text-ink">
              Bem-vindo ao Meu Diagrama
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Crie sua primeira carteira para configurar metas, pontuar ativos e simular aportes.
            </p>
            <button
              type="button"
              onClick={() => setCreatePortfolioOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-cerrado-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cerrado-700"
            >
              <FolderPlus className="h-4 w-4" />
              Criar primeira carteira
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardTab
                dashboard={dashboard}
                onOpenNewAsset={() => {
                  setEditingAsset(null);
                  setAssetModalOpen(true);
                }}
                onEditAsset={(asset) => {
                  setEditingAsset(asset);
                  setAssetModalOpen(true);
                }}
                onScoreAsset={(asset) => {
                  setScoringAssetId(asset.id);
                  setActiveTab('scoring');
                }}
                onRecordTransaction={handleOpenAssetTransaction}
                onGoToSimulator={() => setActiveTab('rebalance')}
                onGoToSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'rebalance' && (
              <RebalanceTab
                dashboard={dashboard}
                onExecuteSuggestion={handleExecuteSuggestion}
              />
            )}

            {activeTab === 'scoring' && (
              <AssetsScoringTab
                dashboard={dashboard}
                initialAssetId={scoringAssetId}
                onOpenNewAsset={() => {
                  setEditingAsset(null);
                  setAssetModalOpen(true);
                }}
                onEditAsset={(asset) => {
                  setEditingAsset(asset);
                  setAssetModalOpen(true);
                }}
                onRefreshDashboard={() =>
                  loadPortfolioDashboard(dashboard.portfolio.id)
                }
                onNotify={showToast}
              />
            )}

            {activeTab === 'income' && (
              <PassiveIncomeTab
                dashboard={dashboard}
                onRefreshDashboard={() =>
                  loadPortfolioDashboard(dashboard.portfolio.id)
                }
                onNotify={showToast}
              />
            )}

            {activeTab === 'irpf' && (
              <IrpfTab
                dashboard={dashboard}
                refreshSignal={irpfRefreshSignal}
                onEditAsset={(asset) => {
                  setEditingAsset(asset);
                  setAssetModalOpen(true);
                }}
                onOpenRecordSale={() => {
                  const firstVarAsset =
                    dashboard.assets.find((a) => a.classType !== 'RENDA_FIXA') ??
                    dashboard.assets[0];
                  setTxPreset(
                    firstVarAsset
                      ? {
                          assetId: firstVarAsset.id,
                          type: 'SELL',
                          quantity: '1',
                          unitPrice:
                            firstVarAsset.currentPrice > 0
                              ? String(firstVarAsset.currentPrice)
                              : '',
                        }
                      : null
                  );
                  setTxModalOpen(true);
                }}
                onNotify={showToast}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsTargetsTab
                dashboard={dashboard}
                portfoliosCount={portfolios.length}
                onRefreshDashboard={() =>
                  loadPortfolioDashboard(dashboard.portfolio.id)
                }
                onRefreshPortfolios={refreshPortfoliosList}
                onDeletePortfolio={handleDeletePortfolio}
                onOpenNewTransaction={() => {
                  setTxPreset(null);
                  setTxModalOpen(true);
                }}
                onNotify={showToast}
              />
            )}
          </>
        )}
      </main>

      {/* Modals */}
      <CreatePortfolioModal
        open={createPortfolioOpen}
        onClose={() => setCreatePortfolioOpen(false)}
        onCreated={async (newId) => {
          await refreshPortfoliosList();
          await loadPortfolioDashboard(newId);
          setScoringAssetId(null);
          setActiveTab('dashboard');
          showToast('Carteira criada com sucesso.');
        }}
      />

      {dashboard && (
        <>
          <AssetFormModal
            open={assetModalOpen}
            portfolioId={dashboard.portfolio.id}
            editingAsset={editingAsset}
            onClose={() => {
              setAssetModalOpen(false);
              setEditingAsset(null);
            }}
            onSaved={async (createdAssetId) => {
              await loadPortfolioDashboard(dashboard.portfolio.id, { fast: false });
              await refreshPortfoliosList();
              setIrpfRefreshSignal((n) => n + 1);
              if (createdAssetId) {
                setScoringAssetId(createdAssetId);
                showToast('Ativo cadastrado com sucesso.');
              } else {
                showToast('Ativo atualizado.');
              }
            }}
          />

          <TransactionModal
            open={txModalOpen}
            assets={dashboard.assets}
            preset={txPreset}
            onClose={() => {
              setTxModalOpen(false);
              setTxPreset(null);
            }}
            onSaved={async () => {
              await loadPortfolioDashboard(dashboard.portfolio.id);
              setIrpfRefreshSignal((n) => n + 1);
              showToast('Movimentação registrada no livro-razão e carteira recalculada.');
            }}
          />
        </>
      )}

      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-lg border border-cerrado-200 bg-ink px-4 py-3 text-xs font-medium text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-cerrado-200 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
