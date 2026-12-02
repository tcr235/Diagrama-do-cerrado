'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Globe,
  Info,
  Pencil,
  Plus,
  Printer,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  formatBRL,
  formatQuantity,
  type AssetClassType,
  type EnrichedAssetDTO,
  type PortfolioDashboardDTO,
} from '@/lib/domain/types';

/* -------------------------------------------------------------------------- */
/* DTO TYPES                                                                  */
/* -------------------------------------------------------------------------- */

interface RfbClassificationDTO {
  groupCode: string;
  itemCode: string;
  groupLabel: string;
  itemLabel: string;
  isForeignAsset: boolean;
}

interface BensItemDTO {
  assetId: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  cnpj: string | null;
  broker: string | null;
  isTaxExempt: boolean;
  isForeignExchange: boolean;
  rfb: RfbClassificationDTO;
  quantityPrevYear: string;
  averagePricePrevYear: number;
  situationPrevYear: number;
  quantityCurrentYear: string;
  averagePriceCurrentYear: number;
  situationCurrentYear: number;
  isClosedOut: boolean;
  discriminationText: string;
}

interface SaleDetailDTO {
  transactionId: string;
  date: string;
  assetId: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  isForeignExchange: boolean;
  quantity: string;
  unitPrice: number;
  averagePriceAtSale: number;
  grossProceeds: number;
  fees: number;
  irrf: number;
  costBasis: number;
  netResult: number;
}

type MonthlyTaxStatus =
  | 'NO_SALES'
  | 'EXEMPT'
  | 'LOSS'
  | 'COMPENSATED_BY_LOSS'
  | 'ACCUMULATED_UNDER_10'
  | 'DARF_TO_PAY';

interface MonthlyRowDTO {
  month: number;
  year: number;
  category: 'ACOES_SWING' | 'FIIS' | 'CRIPTO_NACIONAL';
  grossSalesVolume: number;
  netResult: number;
  exemptProfit: number;
  lossCompensated: number;
  remainingLossBalance: number;
  taxableProfit: number;
  taxRate: number;
  grossTax: number;
  irrfDeducted: number;
  monthDarfComputed: number;
  accumulatedDarfCarryIn: number;
  darfPayable: number;
  accumulatedDarfCarryOut: number;
  darfCode: '6015' | '4600';
  dueDate: string;
  dueDateIso: string;
  status: MonthlyTaxStatus;
  sales: SaleDetailDTO[];
}

interface AnnualIncomeItemDTO {
  key: string;
  assetId: string | null;
  ticker: string;
  name: string;
  cnpj: string | null;
  rfbCode: string;
  categoryLabel: string;
  totalAmount: number;
  entriesCount: number;
}

interface ObligationTriggerDTO {
  id: string;
  label: string;
  thresholdLabel: string;
  currentValueLabel: string;
  triggered: boolean;
  detail: string;
}

interface IrpfReportDTO {
  portfolio: { id: string; name: string };
  year: number;
  prevYear: number;
  availableYears: number[];
  bensEDireitos: {
    year: number;
    prevYear: number;
    totalSituationPrevYear: number;
    totalSituationCurrentYear: number;
    assetsMissingCnpjCount: number;
    items: BensItemDTO[];
  };
  capitalGains: {
    year: number;
    initialCarryoverAcoes: number;
    initialCarryoverFiis: number;
    endingLossAcoes: number;
    endingLossFiis: number;
    acoes: MonthlyRowDTO[];
    fiis: MonthlyRowDTO[];
    criptoNacional: MonthlyRowDTO[];
    foreignCryptoAnnual: {
      grossSalesVolume: number;
      netAnnualResult: number;
      estimatedAnnualTax15Pct: number;
      sales: SaleDetailDTO[];
    };
    totals: {
      totalB3GrossSalesYear: number;
      totalExemptProfitAcoes: number;
      totalExemptProfitCripto: number;
      totalDarfAcoes: number;
      totalDarfFiis: number;
      totalDarfCripto: number;
      totalDarfYear: number;
      pendingDarfUnder10CarryOut: number;
      hasAnyTaxableOperation: boolean;
    };
  };
  incomeSummary: {
    year: number;
    totalExempt: number;
    totalExclusive: number;
    exemptItems: AnnualIncomeItemDTO[];
    exclusiveItems: AnnualIncomeItemDTO[];
  };
  obligationTriggers: ObligationTriggerDTO[];
}

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const STATUS_BADGE: Record<MonthlyTaxStatus, { label: string; cls: string }> = {
  NO_SALES: { label: 'Sem vendas', cls: 'bg-canvas text-ink-subtle border border-border' },
  EXEMPT: { label: 'Isento', cls: 'bg-cerrado-50 text-cerrado-700 border border-cerrado-200' },
  LOSS: { label: 'Prejuízo', cls: 'bg-red-50 text-red-700 border border-red-200' },
  COMPENSATED_BY_LOSS: {
    label: 'Compensado',
    cls: 'bg-blue-50 text-blue-700 border border-blue-200',
  },
  ACCUMULATED_UNDER_10: {
    label: 'Acumulado < R$ 10',
    cls: 'bg-ochre-50 text-ochre-700 border border-ochre-100',
  },
  DARF_TO_PAY: {
    label: 'DARF a Pagar',
    cls: 'bg-amber-100 text-amber-900 border border-amber-300 font-bold',
  },
};

interface IrpfTabProps {
  dashboard: PortfolioDashboardDTO;
  refreshSignal: number;
  onEditAsset: (asset: EnrichedAssetDTO) => void;
  onOpenRecordSale: () => void;
  onNotify: (msg: string) => void;
}

function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildIrpfCsv(report: IrpfReportDTO): string {
  const lines: string[] = [];
  const y = report.year;
  const py = report.prevYear;

  lines.push(`RELATORIO AUXILIAR IRPF - ANO-CALENDARIO ${y};CARTEIRA: ${csvEscape(report.portfolio.name)}`);
  lines.push('');

  // 1. Bens e Direitos
  lines.push('=== 1. BENS E DIREITOS (CUSTO HISTORICO) ===');
  lines.push(
    `Grupo;Codigo;Ticker;Nome;CNPJ;Corretora;Qtd 31/12/${y};Preco Medio (R$);Situacao 31/12/${py} (R$);Situacao 31/12/${y} (R$);Discriminacao`
  );
  for (const item of report.bensEDireitos.items) {
    lines.push(
      [
        item.rfb.groupCode,
        item.rfb.itemCode,
        item.ticker,
        item.name,
        item.cnpj ?? '',
        item.broker ?? '',
        item.quantityCurrentYear,
        item.averagePriceCurrentYear.toFixed(4).replace('.', ','),
        item.situationPrevYear.toFixed(2).replace('.', ','),
        item.situationCurrentYear.toFixed(2).replace('.', ','),
        item.discriminationText,
      ]
        .map(csvEscape)
        .join(';')
    );
  }
  lines.push('');

  // 2. Apuração Mensal
  lines.push('=== 2. APURACAO MENSAL DE VENDAS E DARF ===');
  lines.push(
    'Classe;Mes;Volume Vendido (R$);Lucro/Prejuizo (R$);Prejuizo Compensado (R$);Saldo Prejuizo (R$);Status;DARF a Pagar (R$);Codigo Receita;Vencimento'
  );
  const appendMonthly = (label: string, rows: MonthlyRowDTO[]) => {
    for (const r of rows) {
      if (r.grossSalesVolume === 0 && r.darfPayable === 0 && r.accumulatedDarfCarryOut === 0) {
        continue;
      }
      lines.push(
        [
          label,
          `${MONTH_NAMES[r.month - 1]}/${r.year}`,
          r.grossSalesVolume.toFixed(2).replace('.', ','),
          r.netResult.toFixed(2).replace('.', ','),
          r.lossCompensated.toFixed(2).replace('.', ','),
          r.remainingLossBalance.toFixed(2).replace('.', ','),
          STATUS_BADGE[r.status].label,
          r.darfPayable.toFixed(2).replace('.', ','),
          r.darfCode,
          r.dueDate,
        ]
          .map(csvEscape)
          .join(';')
      );
    }
  };
  appendMonthly('Acoes Swing Trade', report.capitalGains.acoes);
  appendMonthly('FIIs', report.capitalGains.fiis);
  appendMonthly('Cripto Nacional', report.capitalGains.criptoNacional);
  lines.push('');

  if (report.capitalGains.foreignCryptoAnnual.sales.length > 0) {
    lines.push('=== 2B. CRIPTO EXTERIOR - LEI 14.754/2023 (APURACAO ANUAL DAA 15%) ===');
    lines.push('Data;Ticker;Quantidade;Preco Unitario (R$);Custo Medio (R$);Volume Bruto (R$);Lucro/Prejuizo (R$)');
    for (const s of report.capitalGains.foreignCryptoAnnual.sales) {
      lines.push(
        [
          s.date,
          s.ticker,
          s.quantity,
          s.unitPrice.toFixed(4).replace('.', ','),
          s.averagePriceAtSale.toFixed(4).replace('.', ','),
          s.grossProceeds.toFixed(2).replace('.', ','),
          s.netResult.toFixed(2).replace('.', ','),
        ]
          .map(csvEscape)
          .join(';')
      );
    }
    lines.push(
      [
        'TOTAL EXTERIOR',
        '',
        '',
        '',
        '',
        report.capitalGains.foreignCryptoAnnual.grossSalesVolume.toFixed(2).replace('.', ','),
        `${report.capitalGains.foreignCryptoAnnual.netAnnualResult.toFixed(2).replace('.', ',')} (Imposto est. 15%: R$ ${report.capitalGains.foreignCryptoAnnual.estimatedAnnualTax15Pct.toFixed(2).replace('.', ',')})`,
      ]
        .map(csvEscape)
        .join(';')
    );
    lines.push('');
  }

  // 3. Proventos Anuais
  lines.push('=== 3. RENDIMENTOS ISENTOS E NAO TRIBUTAVEIS ===');
  lines.push('Codigo RFB;Categoria;Ativo;Nome;CNPJ;Total Ano (R$)');
  for (const item of report.incomeSummary.exemptItems) {
    lines.push(
      [
        item.rfbCode,
        item.categoryLabel,
        item.ticker,
        item.name,
        item.cnpj ?? '',
        item.totalAmount.toFixed(2).replace('.', ','),
      ]
        .map(csvEscape)
        .join(';')
    );
  }
  lines.push('');

  lines.push('=== 4. RENDIMENTOS SUJEITOS A TRIBUTACAO EXCLUSIVA ===');
  lines.push('Codigo RFB;Categoria;Ativo;Nome;CNPJ;Total Ano (R$)');
  for (const item of report.incomeSummary.exclusiveItems) {
    lines.push(
      [
        item.rfbCode,
        item.categoryLabel,
        item.ticker,
        item.name,
        item.cnpj ?? '',
        item.totalAmount.toFixed(2).replace('.', ','),
      ]
        .map(csvEscape)
        .join(';')
    );
  }

  return '\uFEFF' + lines.join('\n');
}

export function IrpfTab({
  dashboard,
  refreshSignal,
  onEditAsset,
  onOpenRecordSale,
  onNotify,
}: IrpfTabProps) {
  const defaultYear = new Date().getFullYear() - 1; // Default to previous calendar year (e.g. 2025 for IRPF 2026)
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [report, setReport] = useState<IrpfReportDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<'bens' | 'vendas' | 'proventos'>('bens');
  const [salesClass, setSalesClass] = useState<'ACOES_SWING' | 'FIIS' | 'CRIPTO_NACIONAL'>(
    'ACOES_SWING'
  );
  const [expandedMonth, setExpandedMonth] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Carryover loss editor
  const [acoesLossInput, setAcoesLossInput] = useState('0');
  const [fiisLossInput, setFiisLossInput] = useState('0');
  const [savingCarryover, setSavingCarryover] = useState(false);

  const loadReport = useCallback(
    async (yearToLoad: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/portfolios/${dashboard.portfolio.id}/irpf?year=${yearToLoad}`
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? 'Erro ao carregar apuração de IRPF.');
        } else {
          setReport(data);
          setAcoesLossInput(String(data.capitalGains.initialCarryoverAcoes ?? 0));
          setFiisLossInput(String(data.capitalGains.initialCarryoverFiis ?? 0));
        }
      } catch {
        setError('Falha de conexão ao carregar relatório de IRPF.');
      } finally {
        setLoading(false);
      }
    },
    [dashboard.portfolio.id]
  );

  useEffect(() => {
    setExpandedMonth(null);
    loadReport(selectedYear);
  }, [dashboard.portfolio.id, selectedYear, refreshSignal, loadReport]);

  const handleCopy = async (key: string, text: string, label: string) => {
    setCopiedKey(key);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for non-HTTPS clipboard environments
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    onNotify(label);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 3000);
  };

  const handleSaveCarryover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report) return;
    setSavingCarryover(true);
    try {
      const res = await fetch(
        `/api/portfolios/${dashboard.portfolio.id}/irpf/carryover`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            year: report.year,
            acoesSwingLoss: Math.max(0, parseFloat(acoesLossInput.replace(',', '.')) || 0),
            fiisLoss: Math.max(0, parseFloat(fiisLossInput.replace(',', '.')) || 0),
          }),
        }
      );
      if (res.ok) {
        await loadReport(report.year);
        onNotify('Prejuízos acumulados de anos anteriores atualizados.');
      }
    } finally {
      setSavingCarryover(false);
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const csv = buildIrpfCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = report.portfolio.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .toLowerCase();
    a.href = url;
    a.download = `irpf-${report.year}-${safeName}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`CSV do IRPF ${report.year} exportado.`);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  // Group Bens e Direitos by RFB Group/Code
  const groupedBens = React.useMemo(() => {
    if (!report) return [];
    const map = new Map<
      string,
      { key: string; rfb: RfbClassificationDTO; items: BensItemDTO[]; subtotalCurr: number }
    >();
    for (const item of report.bensEDireitos.items) {
      const key = `${item.rfb.groupCode}-${item.rfb.itemCode}-${item.rfb.isForeignAsset ? 'EXT' : 'BR'}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(item);
        existing.subtotalCurr = new Decimal(existing.subtotalCurr)
          .plus(item.situationCurrentYear)
          .toDecimalPlaces(2)
          .toNumber();
      } else {
        map.set(key, {
          key,
          rfb: item.rfb,
          items: [item],
          subtotalCurr: new Decimal(item.situationCurrentYear).toDecimalPlaces(2).toNumber(),
        });
      }
    }
    return Array.from(map.values());
  }, [report]);

  const activeSalesRows: MonthlyRowDTO[] = report
    ? salesClass === 'ACOES_SWING'
      ? report.capitalGains.acoes
      : salesClass === 'FIIS'
        ? report.capitalGains.fiis
        : report.capitalGains.criptoNacional
    : [];

  return (
    <div className="space-y-6">
      {/* Official Disclaimer Banner */}
      <div className="flex items-start gap-3 rounded-xl border border-ochre-100 bg-ochre-50/70 px-4 py-3 text-xs text-ochre-700">
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-ochre-600" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-ink">Módulo auxiliar de apuração IRPF:</strong>{' '}
          os valores de Bens e Direitos refletem o <strong>custo histórico de aquisição</strong> reconstruído do livro-razão (nunca valor de mercado). Antes de transmitir sua declaração à Receita Federal, confira JCP provisionado, eventos corporativos, saldos de Renda Fixa e CNPJs de fontes pagadoras/escrituradores com o <strong>Informe de Rendimentos oficial</strong> da corretora e com o REVAR.
        </p>
      </div>

      {/* Header: Year Selector + Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-border bg-surface p-5">
        <div>
          <h2 className="text-lg font-bold text-ink">
            Relatório Auxiliar de IRPF — {dashboard.portfolio.name}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Isolado para esta carteira (CPF) · Declaração exercício{' '}
            <strong className="text-ink tabular-nums">{selectedYear + 1}</strong> (ano-calendário{' '}
            <strong className="text-ink tabular-nums">{selectedYear}</strong>)
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap print:hidden">
          <div className="flex items-center gap-1.5">
            <label htmlFor="irpf-year-select" className="text-xs font-medium text-ink-muted">
              Ano-calendário:
            </label>
            <select
              id="irpf-year-select"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            >
              {(report?.availableYears ?? [2026, 2025, 2024]).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onOpenRecordSale}
            disabled={dashboard.assets.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cerrado-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cerrado-700 disabled:opacity-50 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Registrar venda / evento
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!report}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50 transition-colors"
          >
            <Download className="h-3.5 w-3.5 text-cerrado-600" />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={!report}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50 transition-colors"
          >
            <Printer className="h-3.5 w-3.5 text-ink-muted" />
            Imprimir / Salvar PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !report ? (
        <div className="rounded-xl border border-border bg-surface p-12 text-center text-sm text-ink-muted">
          Reconstruindo posições históricas e apuração mensal de {selectedYear}...
        </div>
      ) : report ? (
        <>
          {/* 4 Fiscal Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-ink-muted">
                Custo Total em 31/12/{report.year}
              </div>
              <div className="mt-1 text-2xl font-bold text-ink tabular-nums">
                {formatBRL(report.bensEDireitos.totalSituationCurrentYear)}
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle tabular-nums">
                Em 31/12/{report.prevYear}: {formatBRL(report.bensEDireitos.totalSituationPrevYear)}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-ink-muted">Total de Proventos Isentos</div>
              <div className="mt-1 text-2xl font-bold text-cerrado-700 tabular-nums">
                {formatBRL(report.incomeSummary.totalExempt)}
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle">
                Dividendos, FIIs, LCI/LCA e vendas isentas
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-ink-muted">
                Tributação Exclusiva (JCP / RF)
              </div>
              <div className="mt-1 text-2xl font-bold text-ink tabular-nums">
                {formatBRL(report.incomeSummary.totalExclusive)}
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle">
                JCP e rendimentos de RF tributável
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-ink-muted">DARF Apurado no Ano</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    report.capitalGains.totals.totalDarfYear > 0
                      ? 'bg-amber-100 text-amber-900'
                      : report.capitalGains.totals.pendingDarfUnder10CarryOut > 0
                        ? 'bg-ochre-50 text-ochre-700'
                        : 'bg-cerrado-50 text-cerrado-700'
                  }`}
                >
                  {report.capitalGains.totals.totalDarfYear > 0
                    ? 'DARF devido'
                    : report.capitalGains.totals.pendingDarfUnder10CarryOut > 0
                      ? 'Acum. < R$ 10'
                      : 'Isento / Zero'}
                </span>
              </div>
              <div className="mt-1 text-2xl font-bold text-ink tabular-nums">
                {formatBRL(report.capitalGains.totals.totalDarfYear)}
              </div>
              <div className="mt-1 text-[11px] text-ink-subtle tabular-nums">
                {report.capitalGains.totals.pendingDarfUnder10CarryOut > 0
                  ? `Acumulado < R$ 10: ${formatBRL(report.capitalGains.totals.pendingDarfUnder10CarryOut)}`
                  : `Vendas B3 no ano: ${formatBRL(report.capitalGains.totals.totalB3GrossSalesYear)}`}
              </div>
            </div>
          </div>

          {/* Obligation Triggers Mini-Checklist */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-cerrado-600" />
                <h3 className="text-xs font-semibold text-ink">
                  Gatilhos de obrigatoriedade identificados nesta carteira (IN RFB)
                </h3>
              </div>
              <span className="text-[11px] text-ink-subtle">
                Basta 1 critério atingido (inclusive fora do app) para obrigar a entrega
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {report.obligationTriggers.map((t) => (
                <div
                  key={t.id}
                  title={t.detail}
                  className={`rounded-lg border px-3 py-2.5 text-xs ${
                    t.triggered
                      ? 'border-ochre-200 bg-ochre-50/70'
                      : 'border-border bg-canvas/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-semibold text-ink truncate">{t.label}</span>
                    {t.triggered ? (
                      <AlertCircle className="h-3.5 w-3.5 text-ochre-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-cerrado-600 shrink-0" />
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 tabular-nums">
                    <span className="font-bold text-ink">{t.currentValueLabel}</span>
                    <span className="text-[10px] text-ink-muted">{t.thresholdLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Sub-tabs navigation */}
          <div className="flex items-center gap-1.5 border-b border-border pb-2 print:hidden">
            {[
              {
                id: 'bens' as const,
                label: `Bens e Direitos (${report.bensEDireitos.items.length})`,
              },
              {
                id: 'vendas' as const,
                label: 'Vendas, Prejuízos & DARF (Mês a Mês)',
              },
              {
                id: 'proventos' as const,
                label: `Proventos Anuais (${
                  report.incomeSummary.exemptItems.length +
                  report.incomeSummary.exclusiveItems.length
                })`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors ${
                  subTab === tab.id
                    ? 'bg-cerrado-600 text-white font-semibold'
                    : 'bg-surface border border-border text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ================================================================ */}
          {/* SUB-TAB 1: BENS E DIREITOS                                       */}
          {/* ================================================================ */}
          <section className={subTab === 'bens' ? 'space-y-4' : 'hidden print:block print:space-y-4'}>
            {report.bensEDireitos.assetsMissingCnpjCount > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-ochre-100 bg-ochre-50 px-4 py-2.5 text-xs text-ochre-700 print:hidden">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>{report.bensEDireitos.assetsMissingCnpjCount}</strong>{' '}
                    {report.bensEDireitos.assetsMissingCnpjCount === 1
                      ? 'ativo está sem CNPJ cadastrado.'
                      : 'ativos estão sem CNPJ cadastrado.'}{' '}
                    Clique em &ldquo;Preencher CNPJ&rdquo; na linha correspondente para completar a discriminação.
                  </span>
                </div>
              </div>
            )}

            {groupedBens.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface p-10 text-center text-sm text-ink-muted">
                Nenhum ativo com posição histórica em 31/12/{report.prevYear} ou 31/12/{report.year}.
              </div>
            ) : (
              groupedBens.map((group) => (
                <div
                  key={group.key}
                  className="rounded-xl border border-border bg-surface overflow-hidden"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-canvas/70 px-5 py-3 border-b border-border">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="rounded-md bg-cerrado-600 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                        Grupo {group.rfb.groupCode} · Cód. {group.rfb.itemCode}
                      </span>
                      <span className="text-sm font-semibold text-ink">
                        {group.rfb.groupLabel} — {group.rfb.itemLabel}
                      </span>
                      {group.rfb.isForeignAsset && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                          <Globe className="h-3 w-3" />
                          Exterior (Lei 14.754/2023)
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-ink tabular-nums whitespace-nowrap shrink-0">
                      Subtotal 31/12/{report.year}: {formatBRL(group.subtotalCurr)}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-border bg-canvas/30 text-xs font-medium text-ink-muted">
                          <th className="py-2.5 pl-5 pr-3">Ativo / CNPJ</th>
                          <th className="py-2.5 px-3 text-right">Qtd 31/12/{report.year}</th>
                          <th className="py-2.5 px-3 text-right">PM Histórico</th>
                          <th className="py-2.5 px-3 text-right">
                            Situação 31/12/{report.prevYear}
                          </th>
                          <th className="py-2.5 px-3 text-right">
                            Situação 31/12/{report.year}
                          </th>
                          <th className="py-2.5 pl-3 pr-5 text-right print:hidden">
                            Discriminação
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {group.items.map((item) => {
                          const dashboardAsset = dashboard.assets.find(
                            (a) => a.id === item.assetId
                          );
                          const needsCnpj =
                            item.classType !== 'CRIPTO' &&
                            !item.rfb.isForeignAsset &&
                            !item.cnpj;

                          return (
                            <React.Fragment key={item.assetId}>
                              <tr className="hover:bg-canvas/40">
                                <td className="py-3 pl-5 pr-3">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-ink">
                                      {item.ticker}
                                    </span>
                                    {item.isClosedOut && (
                                      <span className="rounded-md bg-ochre-50 border border-ochre-100 px-1.5 py-0.5 text-[10px] font-semibold text-ochre-700">
                                        Baixado em {report.year}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-ink-muted">
                                    {item.name}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-2 text-[11px] tabular-nums">
                                    {item.cnpj ? (
                                      <span className="text-ink-subtle">
                                        CNPJ: {item.cnpj}
                                      </span>
                                    ) : needsCnpj ? (
                                      <span className="inline-flex items-center gap-1.5 text-ochre-700 font-medium">
                                        <span>Sem CNPJ</span>
                                        {dashboardAsset && (
                                          <button
                                            type="button"
                                            onClick={() => onEditAsset(dashboardAsset)}
                                            className="inline-flex items-center gap-0.5 underline hover:text-ink print:hidden"
                                          >
                                            <Pencil className="h-3 w-3" />
                                            Preencher CNPJ
                                          </button>
                                        )}
                                      </span>
                                    ) : (
                                      <span className="text-ink-subtle">
                                        {item.broker || 'Sem corretora'}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums text-ink">
                                  {item.classType === 'RENDA_FIXA'
                                    ? '—'
                                    : formatQuantity(item.quantityCurrentYear, item.classType)}
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums text-ink-muted">
                                  {item.classType === 'RENDA_FIXA'
                                    ? 'Custo aplicado'
                                    : formatBRL(item.averagePriceCurrentYear)}
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums text-ink-muted">
                                  {formatBRL(item.situationPrevYear)}
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums font-bold text-ink">
                                  {formatBRL(item.situationCurrentYear)}
                                </td>
                                <td className="py-3 pl-3 pr-5 text-right print:hidden">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopy(
                                        `disc-${item.assetId}`,
                                        item.discriminationText,
                                        `Discriminação de ${item.ticker} copiada!`
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:border-cerrado-600 hover:text-cerrado-700 transition-colors"
                                  >
                                    {copiedKey === `disc-${item.assetId}` ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-cerrado-600" />
                                        Copiado!
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" />
                                        Copiar discriminação
                                      </>
                                    )}
                                  </button>
                                </td>
                              </tr>
                              <tr className="bg-canvas/25">
                                <td colSpan={6} className="px-5 py-2 text-xs text-ink-muted">
                                  <span className="font-semibold text-ink-subtle mr-1.5">
                                    Texto RFB:
                                  </span>
                                  {item.discriminationText}
                                </td>
                              </tr>
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </section>

          {/* ================================================================ */}
          {/* SUB-TAB 2: VENDAS, PREJUÍZOS & DARF (MÊS A MÊS)                  */}
          {/* ================================================================ */}
          <section className={subTab === 'vendas' ? 'space-y-5' : 'hidden print:block print:space-y-5 print:mt-6'}>
            {/* Initial Loss Carryover Form */}
            <form
              onSubmit={handleSaveCarryover}
              className="rounded-xl border border-border bg-surface p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4 print:hidden"
            >
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Prejuízo acumulado de anos anteriores (início de {report.year})
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Potes fiscais estritamente separados: prejuízo de Ações nunca compensa lucro de FIIs (e vice-versa).
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-ink mb-1">
                    Prejuízo Ações Swing (R$)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={acoesLossInput}
                    onChange={(e) => setAcoesLossInput(e.target.value)}
                    className="w-36 rounded-lg border border-border bg-canvas/50 px-3 py-1.5 text-sm font-semibold tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-ink mb-1">
                    Prejuízo FIIs (R$)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={fiisLossInput}
                    onChange={(e) => setFiisLossInput(e.target.value)}
                    className="w-36 rounded-lg border border-border bg-canvas/50 px-3 py-1.5 text-sm font-semibold tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingCarryover}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingCarryover ? 'Salvando...' : 'Salvar saldos'}
                </button>
              </div>
            </form>

            {/* Category filter pills */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap print:hidden">
                {[
                  {
                    id: 'ACOES_SWING' as const,
                    label: `Ações Swing Trade (15% · DARF ${formatBRL(report.capitalGains.totals.totalDarfAcoes)})`,
                  },
                  {
                    id: 'FIIS' as const,
                    label: `FIIs (20% sem isenção · DARF ${formatBRL(report.capitalGains.totals.totalDarfFiis)})`,
                  },
                  {
                    id: 'CRIPTO_NACIONAL' as const,
                    label: `Cripto Nacional (GCAP · DARF ${formatBRL(report.capitalGains.totals.totalDarfCripto)})`,
                  },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSalesClass(c.id);
                      setExpandedMonth(null);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      salesClass === c.id
                        ? 'bg-cerrado-600 text-white'
                        : 'bg-surface border border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="text-xs text-ink-muted tabular-nums">
                {salesClass === 'ACOES_SWING' && (
                  <>
                    Isenção até R$ 20.000/mês · Prejuízo final para {report.year + 1}:{' '}
                    <strong className="text-ink">
                      {formatBRL(report.capitalGains.endingLossAcoes)}
                    </strong>
                  </>
                )}
                {salesClass === 'FIIS' && (
                  <>
                    Sem isenção mensal · Prejuízo final para {report.year + 1}:{' '}
                    <strong className="text-ink">
                      {formatBRL(report.capitalGains.endingLossFiis)}
                    </strong>
                  </>
                )}
                {salesClass === 'CRIPTO_NACIONAL' && (
                  <>Isenção até R$ 35.000/mês em corretoras nacionais · Apuração via GCAP (DARF 4600)</>
                )}
              </div>
            </div>

            {/* Monthly Jan-Dec Table */}
            <div className="rounded-xl border border-border bg-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-canvas/60 text-xs font-medium text-ink-muted">
                      <th className="py-2.5 pl-4 pr-2">Mês</th>
                      <th className="py-2.5 px-3 text-right">Volume Vendido</th>
                      <th className="py-2.5 px-3 text-right">Lucro / Prejuízo</th>
                      <th className="py-2.5 px-3 text-right">Prej. Compensado</th>
                      <th className="py-2.5 px-3 text-right">Saldo Prejuízo</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-right">DARF</th>
                      <th className="py-2.5 px-3 text-center">Cód.</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">Vencimento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activeSalesRows.map((row) => {
                      const badge = STATUS_BADGE[row.status];
                      const hasSales = row.sales.length > 0;
                      const isExpanded = expandedMonth === row.month;

                      return (
                        <React.Fragment key={`${row.category}-${row.month}`}>
                          <tr
                            onClick={() =>
                              hasSales
                                ? setExpandedMonth(isExpanded ? null : row.month)
                                : undefined
                            }
                            className={`${
                              hasSales ? 'cursor-pointer hover:bg-canvas/60' : 'opacity-75'
                            } transition-colors`}
                          >
                            <td className="py-3 pl-4 pr-2 font-medium text-ink">
                              <div className="flex items-center gap-1.5">
                                {hasSales ? (
                                  isExpanded ? (
                                    <ChevronDown className="h-4 w-4 text-cerrado-600" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4 text-ink-subtle" />
                                  )
                                ) : (
                                  <span className="w-4" />
                                )}
                                <span>{MONTH_NAMES[row.month - 1]}</span>
                                {hasSales && (
                                  <span className="text-[11px] text-ink-subtle tabular-nums">
                                    ({row.sales.length})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-ink">
                              {formatBRL(row.grossSalesVolume)}
                            </td>
                            <td
                              className={`py-3 px-3 text-right tabular-nums font-semibold ${
                                row.netResult > 0
                                  ? 'text-cerrado-700'
                                  : row.netResult < 0
                                    ? 'text-red-600'
                                    : 'text-ink-subtle'
                              }`}
                            >
                              {row.netResult > 0 ? '+' : ''}
                              {formatBRL(row.netResult)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-ink-muted">
                              {formatBRL(row.lossCompensated)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-ink-muted">
                              {formatBRL(row.remainingLossBalance)}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums">
                              <div
                                className={`font-bold ${
                                  row.darfPayable > 0 ? 'text-amber-900' : 'text-ink-subtle'
                                }`}
                              >
                                {formatBRL(row.darfPayable)}
                              </div>
                              {row.status === 'ACCUMULATED_UNDER_10' && (
                                <div className="text-[10px] text-ochre-700">
                                  Acum.: {formatBRL(row.accumulatedDarfCarryOut)}
                                </div>
                              )}
                              {row.irrfDeducted > 0 && (
                                <div className="text-[10px] text-ink-subtle">
                                  IRRF -{formatBRL(row.irrfDeducted)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums text-xs text-ink-muted">
                              {row.darfPayable > 0 || row.status === 'ACCUMULATED_UNDER_10'
                                ? row.darfCode
                                : '—'}
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right tabular-nums text-xs text-ink-muted">
                              {row.darfPayable > 0 ? row.dueDate : '—'}
                            </td>
                          </tr>

                          {/* Expanded monthly sales breakdown */}
                          {isExpanded && hasSales && (
                            <tr className="bg-canvas/50">
                              <td colSpan={9} className="px-6 py-3">
                                <div className="text-xs font-semibold text-ink mb-2">
                                  Detalhamento das vendas em {MONTH_NAMES[row.month - 1]}/{row.year}
                                </div>
                                <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="border-b border-border bg-canvas/60 text-ink-muted">
                                        <th className="py-2 px-3">Data</th>
                                        <th className="py-2 px-3">Ativo</th>
                                        <th className="py-2 px-3 text-right">Qtd</th>
                                        <th className="py-2 px-3 text-right">Preço Venda</th>
                                        <th className="py-2 px-3 text-right">PM na Data</th>
                                        <th className="py-2 px-3 text-right">Taxas</th>
                                        <th className="py-2 px-3 text-right">IRRF</th>
                                        <th className="py-2 px-3 text-right">Resultado Líq.</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border tabular-nums">
                                      {row.sales.map((s) => (
                                        <tr key={s.transactionId}>
                                          <td className="py-2 px-3 text-ink-muted">
                                            {s.date.split('-').reverse().join('/')}
                                          </td>
                                          <td className="py-2 px-3 font-semibold text-ink">
                                            {s.ticker}
                                          </td>
                                          <td className="py-2 px-3 text-right">
                                            {formatQuantity(s.quantity, s.classType)}
                                          </td>
                                          <td className="py-2 px-3 text-right">
                                            {formatBRL(s.unitPrice)}
                                          </td>
                                          <td className="py-2 px-3 text-right text-ink-muted">
                                            {formatBRL(s.averagePriceAtSale)}
                                          </td>
                                          <td className="py-2 px-3 text-right text-ink-muted">
                                            {formatBRL(s.fees)}
                                          </td>
                                          <td className="py-2 px-3 text-right text-ink-muted">
                                            {formatBRL(s.irrf)}
                                          </td>
                                          <td
                                            className={`py-2 px-3 text-right font-bold ${
                                              s.netResult >= 0
                                                ? 'text-cerrado-700'
                                                : 'text-red-600'
                                            }`}
                                          >
                                            {s.netResult >= 0 ? '+' : ''}
                                            {formatBRL(s.netResult)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Foreign Crypto (Lei 14.754/2023) separated box when applicable */}
            {report.capitalGains.foreignCryptoAnnual.sales.length > 0 && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-blue-900 font-semibold text-sm">
                    <Globe className="h-4 w-4" />
                    Criptoativos em Corretora Estrangeira — Lei 14.754/2023 (Apuração Anual DAA)
                  </div>
                  <span className="text-xs font-bold text-blue-900 tabular-nums">
                    IR Anual Estimado (15%):{' '}
                    {formatBRL(report.capitalGains.foreignCryptoAnnual.estimatedAnnualTax15Pct)}
                  </span>
                </div>
                <p className="text-xs text-blue-800">
                  Operações em corretoras no exterior não usufruem da isenção mensal de R$ 35 mil e são tributadas anualmente na Declaração de Ajuste Anual (15% sobre o lucro líquido). Volume vendido em {report.year}:{' '}
                  <strong>{formatBRL(report.capitalGains.foreignCryptoAnnual.grossSalesVolume)}</strong> · Resultado líquido anual:{' '}
                  <strong>{formatBRL(report.capitalGains.foreignCryptoAnnual.netAnnualResult)}</strong>.
                </p>
              </div>
            )}
          </section>

          {/* ================================================================ */}
          {/* SUB-TAB 3: PROVENTOS ANUAIS                                      */}
          {/* ================================================================ */}
          <section className={subTab === 'proventos' ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'hidden print:grid print:grid-cols-2 print:gap-5 print:mt-6'}>
            {/* Exempt Income Table */}
            <div className="rounded-xl border border-border bg-surface overflow-hidden">
              <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-2 bg-cerrado-50/40">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Rendimentos Isentos e Não Tributáveis
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Dividendos, FIIs, LCI/LCA e lucros isentos de vendas
                  </p>
                </div>
                <span className="text-sm font-bold text-cerrado-700 tabular-nums">
                  {formatBRL(report.incomeSummary.totalExempt)}
                </span>
              </div>

              {report.incomeSummary.exemptItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-muted">
                  Nenhum rendimento isento registrado em {report.year}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-border bg-canvas/60 text-xs font-medium text-ink-muted">
                        <th className="py-2.5 pl-4 pr-2">Cód.</th>
                        <th className="py-2.5 px-2">Ativo / CNPJ</th>
                        <th className="py-2.5 px-2 text-right">Total ({report.year})</th>
                        <th className="py-2.5 pl-2 pr-4 text-right print:hidden">Copiar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.incomeSummary.exemptItems.map((item) => {
                        const rawBrVal = item.totalAmount.toFixed(2).replace('.', ',');
                        return (
                          <tr key={item.key} className="hover:bg-canvas/40">
                            <td className="py-3 pl-4 pr-2 tabular-nums text-xs font-semibold text-cerrado-700">
                              {item.rfbCode}
                            </td>
                            <td className="py-3 px-2">
                              <div className="font-semibold text-ink text-xs">
                                {item.ticker} — {item.name}
                              </div>
                              <div className="text-[11px] text-ink-muted">
                                {item.categoryLabel}
                                {item.cnpj ? ` · CNPJ ${item.cnpj}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-bold text-cerrado-700 tabular-nums">
                              {formatBRL(item.totalAmount)}
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right print:hidden">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(
                                    `inc-${item.key}`,
                                    rawBrVal,
                                    `Valor ${formatBRL(item.totalAmount)} copiado!`
                                  )
                                }
                                className="rounded-md border border-border bg-canvas p-1.5 text-ink-muted hover:border-cerrado-600 hover:text-cerrado-700"
                                title="Copiar valor para colar na Receita"
                              >
                                {copiedKey === `inc-${item.key}` ? (
                                  <Check className="h-3.5 w-3.5 text-cerrado-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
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

            {/* Exclusive Taxation Income Table */}
            <div className="rounded-xl border border-border bg-surface overflow-hidden">
              <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-2 bg-ochre-50/40">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Tributação Exclusiva / Definitiva
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Juros sobre Capital Próprio (JCP) e Renda Fixa tributável
                  </p>
                </div>
                <span className="text-sm font-bold text-ink tabular-nums">
                  {formatBRL(report.incomeSummary.totalExclusive)}
                </span>
              </div>

              {report.incomeSummary.exclusiveItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-muted">
                  Nenhum rendimento de tributação exclusiva registrado em {report.year}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-border bg-canvas/60 text-xs font-medium text-ink-muted">
                        <th className="py-2.5 pl-4 pr-2">Cód.</th>
                        <th className="py-2.5 px-2">Ativo / CNPJ</th>
                        <th className="py-2.5 px-2 text-right">Total ({report.year})</th>
                        <th className="py-2.5 pl-2 pr-4 text-right print:hidden">Copiar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.incomeSummary.exclusiveItems.map((item) => {
                        const rawBrVal = item.totalAmount.toFixed(2).replace('.', ',');
                        return (
                          <tr key={item.key} className="hover:bg-canvas/40">
                            <td className="py-3 pl-4 pr-2 tabular-nums text-xs font-semibold text-ochre-700">
                              {item.rfbCode}
                            </td>
                            <td className="py-3 px-2">
                              <div className="font-semibold text-ink text-xs">
                                {item.ticker} — {item.name}
                              </div>
                              <div className="text-[11px] text-ink-muted">
                                {item.categoryLabel}
                                {item.cnpj ? ` · CNPJ ${item.cnpj}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-bold text-ink tabular-nums">
                              {formatBRL(item.totalAmount)}
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right print:hidden">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(
                                    `inc-${item.key}`,
                                    rawBrVal,
                                    `Valor ${formatBRL(item.totalAmount)} copiado!`
                                  )
                                }
                                className="rounded-md border border-border bg-canvas p-1.5 text-ink-muted hover:border-cerrado-600 hover:text-cerrado-700"
                                title="Copiar valor para colar na Receita"
                              >
                                {copiedKey === `inc-${item.key}` ? (
                                  <Check className="h-3.5 w-3.5 text-cerrado-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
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
          </section>
        </>
      ) : null}
    </div>
  );
}
