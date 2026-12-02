'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  ASSET_CLASS_LIST,
  ASSET_CLASS_META,
  formatPercent,
  type AssetClassType,
  type EnrichedAssetDTO,
  type PortfolioDashboardDTO,
} from '@/lib/domain/types';

interface ChecklistItem {
  criterionId: string;
  order: number;
  question: string;
  answer: boolean;
}

interface AssetDetailResponse {
  id: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  score: number;
  useManualScore: boolean;
  checklist: ChecklistItem[];
}

interface CriterionDTO {
  id: string;
  classType: AssetClassType;
  question: string;
  order: number;
}

interface AssetsScoringTabProps {
  dashboard: PortfolioDashboardDTO;
  initialAssetId?: string | null;
  onOpenNewAsset: () => void;
  onEditAsset: (asset: EnrichedAssetDTO) => void;
  onRefreshDashboard: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function AssetsScoringTab({
  dashboard,
  initialAssetId,
  onOpenNewAsset,
  onEditAsset,
  onRefreshDashboard,
  onNotify,
}: AssetsScoringTabProps) {
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(
    initialAssetId ?? dashboard.assets[0]?.id ?? null
  );
  const [assetDetail, setAssetDetail] = useState<AssetDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);

  // Criteria editor state
  const [managingCriteria, setManagingCriteria] = useState(false);
  const [criteriaClass, setCriteriaClass] = useState<AssetClassType>('ACOES_NACIONAIS');
  const [criteriaList, setCriteriaList] = useState<CriterionDTO[]>([]);
  const [newQuestion, setNewQuestion] = useState('');

  useEffect(() => {
    if (initialAssetId) {
      setSelectedAssetId(initialAssetId);
    }
  }, [initialAssetId]);

  useEffect(() => {
    if (
      !selectedAssetId ||
      !dashboard.assets.some((a) => a.id === selectedAssetId)
    ) {
      setSelectedAssetId(dashboard.assets[0]?.id ?? null);
    }
  }, [dashboard.assets, selectedAssetId]);

  const loadAssetDetail = async (id: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/assets/${id}`);
      if (res.ok) {
        const data = (await res.json()) as AssetDetailResponse;
        setAssetDetail(data);
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedAssetId) {
      loadAssetDetail(selectedAssetId);
    } else {
      setAssetDetail(null);
    }
  }, [selectedAssetId]);

  const loadCriteria = async (cls: AssetClassType) => {
    const res = await fetch(`/api/criteria?classType=${cls}`);
    if (res.ok) {
      setCriteriaList(await res.json());
    }
  };

  useEffect(() => {
    if (managingCriteria) {
      loadCriteria(criteriaClass);
    }
  }, [managingCriteria, criteriaClass]);

  const toggleAnswer = async (criterionId: string, nextAnswer: boolean) => {
    if (!assetDetail) return;
    const updatedChecklist = assetDetail.checklist.map((item) =>
      item.criterionId === criterionId ? { ...item, answer: nextAnswer } : item
    );
    const optimisticScore = updatedChecklist.filter((i) => i.answer).length;

    setAssetDetail({
      ...assetDetail,
      checklist: updatedChecklist,
      score: optimisticScore,
      useManualScore: false,
    });

    setSaving(true);
    try {
      const res = await fetch(`/api/assets/${assetDetail.id}/answers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: [{ criterionId, answer: nextAnswer }],
        }),
      });
      if (res.ok) {
        await onRefreshDashboard();
      }
    } finally {
      setSaving(false);
    }
  };

  const updateManualScore = async (score: number, useManualScore: boolean) => {
    if (!assetDetail) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/assets/${assetDetail.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score, useManualScore }),
      });
      if (res.ok) {
        await loadAssetDetail(assetDetail.id);
        await onRefreshDashboard();
        onNotify(`Nota de ${assetDetail.ticker} atualizada.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddCriterion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    const res = await fetch('/api/criteria', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        classType: criteriaClass,
        question: newQuestion.trim(),
      }),
    });
    if (res.ok) {
      setNewQuestion('');
      await loadCriteria(criteriaClass);
      if (selectedAssetId) await loadAssetDetail(selectedAssetId);
      await onRefreshDashboard();
      onNotify('Pergunta adicionada ao questionário.');
    }
  };

  const handleDeleteCriterion = async (id: string) => {
    const res = await fetch(`/api/criteria/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await loadCriteria(criteriaClass);
      if (selectedAssetId) await loadAssetDetail(selectedAssetId);
      await onRefreshDashboard();
      onNotify('Pergunta removida e notas recalculadas.');
    }
  };

  const selectedEnriched = dashboard.assets.find((a) => a.id === selectedAssetId);

  return (
    <div className="space-y-5">
      {/* Header controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Ativos e Questionário de Notas (&ldquo;Perguntas de Ouro&rdquo;)
          </h2>
          <p className="text-xs text-ink-muted">
            A nota define o peso ideal de cada ativo dentro da sua classe no motor de rebalanceamento.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setManagingCriteria((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-canvas transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {managingCriteria ? 'Voltar às notas' : 'Configurar perguntas'}
          </button>
          <button
            type="button"
            onClick={onOpenNewAsset}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cerrado-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cerrado-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Novo ativo
          </button>
        </div>
      </div>

      {managingCriteria ? (
        <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
            {ASSET_CLASS_LIST.map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setCriteriaClass(cls)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  criteriaClass === cls
                    ? 'bg-cerrado-600 text-white'
                    : 'bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                {ASSET_CLASS_META[cls].label}
              </button>
            ))}
          </div>

          <form onSubmit={handleAddCriterion} className="flex gap-2">
            <input
              type="text"
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder={`Adicionar nova pergunta Sim/Não para ${ASSET_CLASS_META[criteriaClass].label}...`}
              className="flex-1 rounded-lg border border-border bg-canvas/50 px-3.5 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-cerrado-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cerrado-700"
            >
              Adicionar
            </button>
          </form>

          <div className="divide-y divide-border rounded-lg border border-border">
            {criteriaList.length === 0 ? (
              <p className="p-4 text-xs text-ink-muted">
                Nenhuma pergunta cadastrada para esta classe. Ativos desta classe usarão nota manual (1 a 10).
              </p>
            ) : (
              criteriaList.map((crit, idx) => (
                <div
                  key={crit.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <span className="text-ink">
                    <span className="text-ink-subtle font-medium mr-2 tabular-nums">
                      {idx + 1}.
                    </span>
                    {crit.question}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteCriterion(crit.id)}
                    className="rounded-md p-1.5 text-ink-subtle hover:bg-red-50 hover:text-red-600 transition-colors"
                    title="Remover pergunta"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Asset selector list */}
          <div className="lg:col-span-4 rounded-xl border border-border bg-surface overflow-hidden">
            <div className="border-b border-border px-4 py-3 text-xs font-semibold text-ink-muted">
              Selecione um ativo ({dashboard.assets.length})
            </div>
            {dashboard.assets.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                Cadastre um ativo para responder o questionário.
              </div>
            ) : (
              <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
                {dashboard.assets.map((asset) => {
                  const meta = ASSET_CLASS_META[asset.classType];
                  const active = asset.id === selectedAssetId;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setSelectedAssetId(asset.id)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                        active ? 'bg-cerrado-50/70' : 'hover:bg-canvas/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="font-semibold text-sm text-ink">
                            {asset.ticker}
                          </span>
                        </div>
                        <div className="text-xs text-ink-muted truncate mt-0.5">
                          {asset.name}
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-xs font-bold text-cerrado-700">
                          {asset.score}/{asset.maxScore}
                        </div>
                        <div className="text-[11px] text-ink-subtle">
                          Peso {formatPercent(asset.targetWeightInClassPct, 0)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Active Asset Checklist / Manual Score */}
          <div className="lg:col-span-8 rounded-xl border border-border bg-surface p-5">
            {!assetDetail || !selectedEnriched ? (
              <div className="py-16 text-center text-sm text-ink-muted">
                {loadingDetail
                  ? 'Carregando questionário...'
                  : 'Escolha um ativo na lista ao lado para avaliar sua nota.'}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-ink">
                        {assetDetail.ticker}
                      </h3>
                      <span className="rounded-full bg-canvas border border-border px-2.5 py-0.5 text-xs font-medium text-ink">
                        {ASSET_CLASS_META[assetDetail.classType].label}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {assetDetail.name} · Peso alvo na classe:{' '}
                      <strong className="text-ink tabular-nums">
                        {formatPercent(selectedEnriched.targetWeightInClassPct, 1)}
                      </strong>{' '}
                      · Peso alvo total:{' '}
                      <strong className="text-ink tabular-nums">
                        {formatPercent(selectedEnriched.targetWeightPortfolioPct, 1)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right tabular-nums">
                      <div className="text-xs text-ink-muted">Nota atual</div>
                      <div className="text-2xl font-bold text-cerrado-700">
                        {assetDetail.score}
                        <span className="text-sm font-normal text-ink-subtle">
                          /{assetDetail.useManualScore ? 10 : assetDetail.checklist.length}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditAsset(selectedEnriched)}
                      className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface"
                    >
                      Editar ativo
                    </button>
                  </div>
                </div>

                {/* Mode switcher for RF / Cripto / Internacional (or any class) */}
                {(assetDetail.classType === 'RENDA_FIXA' ||
                  assetDetail.classType === 'CRIPTO' ||
                  assetDetail.classType === 'INTERNACIONAL') && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-canvas/50 px-4 py-3">
                    <div>
                      <div className="text-xs font-semibold text-ink">
                        Modo de pontuação ({ASSET_CLASS_META[assetDetail.classType].shortLabel})
                      </div>
                      <div className="text-xs text-ink-muted">
                        Defina uma nota direta de 1 a 10 ou responda ao checklist de critérios.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateManualScore(Math.max(1, Math.min(10, assetDetail.score || 5)), true)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          assetDetail.useManualScore
                            ? 'bg-cerrado-600 text-white'
                            : 'bg-surface border border-border text-ink-muted'
                        }`}
                      >
                        Nota direta (1–10)
                      </button>
                      {assetDetail.checklist.length > 0 && (
                        <button
                          type="button"
                          onClick={() => updateManualScore(assetDetail.score, false)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                            !assetDetail.useManualScore
                              ? 'bg-cerrado-600 text-white'
                              : 'bg-surface border border-border text-ink-muted'
                          }`}
                        >
                          Checklist ({assetDetail.checklist.length})
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {assetDetail.useManualScore || assetDetail.checklist.length === 0 ? (
                  <div className="space-y-3 py-2">
                    <label className="block text-sm font-medium text-ink">
                      Escolha a nota de convicção para {assetDetail.ticker} (0 a 10)
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <button
                          key={n}
                          type="button"
                          disabled={saving}
                          onClick={() => updateManualScore(n, true)}
                          className={`h-10 w-10 rounded-lg text-sm font-semibold tabular-nums transition-colors ${
                            assetDetail.score === n
                              ? 'bg-cerrado-600 text-white'
                              : 'border border-border bg-canvas text-ink hover:border-cerrado-600'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-ink-muted">
                      Nota 0 exclui o ativo temporariamente de novos aportes no simulador (sem sugerir venda).
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {assetDetail.checklist.map((item, idx) => (
                      <div
                        key={item.criterionId}
                        className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-canvas/40 transition-colors"
                      >
                        <span className="text-sm text-ink leading-snug">
                          <span className="text-ink-subtle font-medium mr-2 tabular-nums">
                            {idx + 1}.
                          </span>
                          {item.question}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => toggleAnswer(item.criterionId, true)}
                            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                              item.answer
                                ? 'bg-cerrado-600 text-white'
                                : 'border border-border bg-surface text-ink-muted hover:text-ink'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Sim
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => toggleAnswer(item.criterionId, false)}
                            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                              !item.answer
                                ? 'bg-ink text-white'
                                : 'border border-border bg-surface text-ink-muted hover:text-ink'
                            }`}
                          >
                            <X className="h-3.5 w-3.5" />
                            Não
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
