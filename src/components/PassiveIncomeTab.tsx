'use client';

import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  AlertTriangle,
  Banknote,
  Plus,
  Settings2,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  ASSET_CLASS_META,
  formatBRL,
  formatPercent,
  type DividendType,
  type PortfolioDashboardDTO,
} from '@/lib/domain/types';

interface DividendLogDTO {
  id: string;
  assetId: string;
  ticker: string;
  assetName: string;
  classType: string;
  paymentDate: string;
  type: DividendType;
  netAmount: number;
  notes: string | null;
}

interface DividendsResponse {
  logs: DividendLogDTO[];
  monthlyTotals: { month: string; total: number }[];
}

const DIVIDEND_TYPE_LABELS: Record<DividendType, string> = {
  DIVIDENDO: 'Dividendo (Isento)',
  JCP: 'JCP (Tributação Exclusiva)',
  RENDIMENTO_FII: 'Rendimento FII (Isento)',
  CUPOM_RF: 'Cupom Renda Fixa',
};

interface PassiveIncomeTabProps {
  dashboard: PortfolioDashboardDTO;
  onRefreshDashboard: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function PassiveIncomeTab({
  dashboard,
  onRefreshDashboard,
  onNotify,
}: PassiveIncomeTabProps) {
  const [dividends, setDividends] = useState<DividendsResponse>({
    logs: [],
    monthlyTotals: [],
  });
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Macro rates editor
  const [cdiPct, setCdiPct] = useState(
    (dashboard.settings.cdiRateAnnual * 100).toFixed(2)
  );
  const [ipcaPct, setIpcaPct] = useState(
    (dashboard.settings.ipcaRateAnnual * 100).toFixed(2)
  );
  const [useRealIpca, setUseRealIpca] = useState(
    dashboard.settings.useRealIpcaForIncome
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // New dividend form
  const [assetId, setAssetId] = useState(dashboard.assets[0]?.id ?? '');
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [divType, setDivType] = useState<DividendType>('DIVIDENDO');
  const [netAmount, setNetAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [submittingDiv, setSubmittingDiv] = useState(false);

  useEffect(() => {
    setCdiPct((dashboard.settings.cdiRateAnnual * 100).toFixed(2));
    setIpcaPct((dashboard.settings.ipcaRateAnnual * 100).toFixed(2));
    setUseRealIpca(dashboard.settings.useRealIpcaForIncome);
  }, [dashboard.settings]);

  useEffect(() => {
    if (!dashboard.assets.some((a) => a.id === assetId)) {
      setAssetId(dashboard.assets[0]?.id ?? '');
    }
  }, [dashboard.assets, assetId]);

  const loadDividends = async () => {
    setLoadingLogs(true);
    try {
      const res = await fetch(
        `/api/dividends?portfolioId=${dashboard.portfolio.id}`
      );
      if (res.ok) {
        setDividends(await res.json());
      }
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    loadDividends();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard.portfolio.id]);

  const handleSaveMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const cdiVal = (parseFloat(cdiPct.replace(',', '.')) || 0) / 100;
      const ipcaVal = (parseFloat(ipcaPct.replace(',', '.')) || 0) / 100;
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cdiRateAnnual: cdiVal,
          ipcaRateAnnual: ipcaVal,
          useRealIpcaForIncome: useRealIpca,
        }),
      });
      if (res.ok) {
        await onRefreshDashboard();
        onNotify('Parâmetros de Renda Fixa atualizados.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddDividend = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(netAmount.replace(',', '.'));
    if (!assetId || !Number.isFinite(amountNum) || amountNum <= 0) return;

    setSubmittingDiv(true);
    try {
      const res = await fetch('/api/dividends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId,
          paymentDate,
          type: divType,
          netAmount: amountNum,
          notes: notes.trim() || null,
        }),
      });
      if (res.ok) {
        setNetAmount('');
        setNotes('');
        await loadDividends();
        onNotify('Provento registrado no histórico.');
      }
    } finally {
      setSubmittingDiv(false);
    }
  };

  const handleDeleteDividend = async (id: string) => {
    const res = await fetch(`/api/dividends/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await loadDividends();
      onNotify('Registro de provento excluído.');
    }
  };

  const { summary, portfolio, classBreakdown, assets } = dashboard;
  const progressPct = Math.min(100, Math.max(0, summary.incomeGoalProgressPct));
  const missingDyAssets = assets.filter(
    (a) =>
      (a.classType === 'ACOES_NACIONAIS' || a.classType === 'FIIS') &&
      a.dySource === 'UNAVAILABLE'
  );

  return (
    <div className="space-y-6">
      {/* Passive Income Summary + Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-border bg-surface p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-cerrado-700 text-sm font-semibold">
                <TrendingUp className="h-4 w-4" />
                Projeção de renda passiva mensal
              </div>
              <div className="mt-1.5 text-3xl font-bold text-ink tabular-nums">
                {formatBRL(summary.estimatedMonthlyIncome)}
                <span className="text-sm font-normal text-ink-muted"> / mês</span>
              </div>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                Equivalente a {formatBRL(summary.estimatedAnnualIncome)}/ano (DY 12m de Ações/FIIs + juros compostos líquidos da Renda Fixa)
              </p>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-xs text-ink-muted">Meta mensal</div>
              <div className="text-lg font-bold text-ink">
                {formatBRL(portfolio.targetMonthlyIncome)}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-ink">Progresso da meta</span>
              <span className="font-semibold text-cerrado-700 tabular-nums">
                {formatPercent(summary.incomeGoalProgressPct, 1)}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-canvas border border-border">
              <div
                className="h-full rounded-full bg-cerrado-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border">
            {classBreakdown
              .filter((c) => c.classType !== 'CRIPTO')
              .map((c) => (
                <div key={c.classType} className="rounded-lg bg-canvas/70 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: c.color }}
                    />
                    {ASSET_CLASS_META[c.classType].shortLabel}
                  </div>
                  <div className="mt-1 text-sm font-bold text-ink tabular-nums">
                    {formatBRL(c.estimatedMonthlyIncome)}
                  </div>
                </div>
              ))}
          </div>
        </div>

        {/* Macro parameters for Fixed Income */}
        <form
          onSubmit={handleSaveMacro}
          className="lg:col-span-5 rounded-xl border border-border bg-surface p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-cerrado-600" />
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Parâmetros de Renda Fixa
              </h3>
              <p className="text-xs text-ink-muted">
                Usados na projeção líquida (tabela regressiva de IR e juros compostos)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">
                CDI anual (% a.a.)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={cdiPct}
                onChange={(e) => setCdiPct(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">
                IPCA anual (% a.a.)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={ipcaPct}
                onChange={(e) => setIpcaPct(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer rounded-lg border border-border bg-canvas/50 p-3">
            <input
              type="checkbox"
              checked={useRealIpca}
              onChange={(e) => setUseRealIpca(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border accent-cerrado-600"
            />
            <span className="text-xs text-ink leading-relaxed">
              <strong>Projetar títulos IPCA+ apenas pela taxa real</strong> — recomendado para carteiras de viver de renda, mantendo a inflação reinvestida no principal.
            </span>
          </label>

          <button
            type="submit"
            disabled={savingSettings}
            className="w-full rounded-lg border border-cerrado-600 bg-cerrado-50 py-2 text-xs font-semibold text-cerrado-700 hover:bg-cerrado-100 transition-colors"
          >
            {savingSettings ? 'Salvando parâmetros...' : 'Aplicar parâmetros macro'}
          </button>
        </form>
      </div>

      {missingDyAssets.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-ochre-100 bg-ochre-50 px-4 py-3 text-xs text-ochre-700">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            DY indisponível para:{' '}
            <strong>{missingDyAssets.map((a) => a.ticker).join(', ')}</strong>.
            Edite estes ativos na aba Visão Geral para informar um DY anual manual.
          </span>
        </div>
      )}

      {/* Monthly Received Chart + Record Dividend Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold text-ink">
            Proventos recebidos mês a mês
          </h3>
          <p className="text-xs text-ink-muted mb-4">
            Valores líquidos efetivamente creditados na corretora (compatível com IRPF Fase 2)
          </p>

          {dividends.monthlyTotals.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-ink-muted">
              Registre seus primeiros dividendos ou rendimentos no formulário de registro.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dividends.monthlyTotals}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEC" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: '#52635D' }}
                    axisLine={{ stroke: '#E2E8E5' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#7D8E88' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: number) => [formatBRL(value), 'Recebido líquido']}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8E5',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="total"
                    fill="#1B5E4B"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Form to record a dividend */}
        <form
          onSubmit={handleAddDividend}
          className="lg:col-span-5 rounded-xl border border-border bg-surface p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-cerrado-600" />
            <h3 className="text-sm font-semibold text-ink">
              Registrar provento recebido
            </h3>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Ativo</label>
            <select
              value={assetId}
              onChange={(e) => {
                const nextId = e.target.value;
                setAssetId(nextId);
                const found = dashboard.assets.find((a) => a.id === nextId);
                if (found?.classType === 'FIIS') setDivType('RENDIMENTO_FII');
                else if (found?.classType === 'RENDA_FIXA') setDivType('CUPOM_RF');
                else setDivType('DIVIDENDO');
              }}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            >
              {dashboard.assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.ticker} — {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">
                Data do pagamento
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">
                Valor líquido (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={netAmount}
                onChange={(e) => setNetAmount(e.target.value)}
                placeholder="125.50"
                className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">Tipo</label>
            <select
              value={divType}
              onChange={(e) => setDivType(e.target.value as DividendType)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            >
              {Object.entries(DIVIDEND_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Observação (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Rendimento mensal referente a nov/2026"
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submittingDiv || dashboard.assets.length === 0}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cerrado-600 py-2.5 text-sm font-semibold text-white hover:bg-cerrado-700 disabled:opacity-60 transition-colors"
          >
            <Plus className="h-4 w-4" />
            {submittingDiv ? 'Registrando...' : 'Salvar provento'}
          </button>
        </form>
      </div>

      {/* Dividend Log Table */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">
            Histórico de proventos ({dividends.logs.length})
          </h3>
        </div>
        {loadingLogs ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            Carregando histórico...
          </div>
        ) : dividends.logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            Nenhum provento registrado nesta carteira ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-canvas/60 text-xs font-medium text-ink-muted">
                  <th className="py-2.5 pl-5 pr-3">Data</th>
                  <th className="py-2.5 px-3">Ativo</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Observação</th>
                  <th className="py-2.5 px-3 text-right">Valor Líquido</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dividends.logs.map((log) => (
                  <tr key={log.id} className="hover:bg-canvas/40">
                    <td className="py-3 pl-5 pr-3 tabular-nums text-xs text-ink-muted">
                      {new Date(log.paymentDate).toLocaleDateString('pt-BR', {
                        timeZone: 'UTC',
                      })}
                    </td>
                    <td className="py-3 px-3 font-semibold text-ink">
                      {log.ticker}
                    </td>
                    <td className="py-3 px-3 text-xs text-ink-muted">
                      {DIVIDEND_TYPE_LABELS[log.type] ?? log.type}
                    </td>
                    <td className="py-3 px-3 text-xs text-ink-muted">
                      {log.notes || '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-cerrado-700 tabular-nums">
                      {formatBRL(log.netAmount)}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteDividend(log.id)}
                        className="rounded-md p-1.5 text-ink-subtle hover:bg-red-50 hover:text-red-600 transition-colors"
                        title="Excluir registro"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
