import Decimal from 'decimal.js';

// Prevent scientific notation (e.g. "5e-8") for 8-decimal crypto balances and keep high intermediate precision
Decimal.set({ precision: 28, toExpNeg: -20, toExpPos: 28 });

const BRAZIL_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function parseDecimalSafe(value: unknown): Decimal | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : null;
  if (raw === null || raw === '') return null;
  try {
    const dec = new Decimal(raw);
    return dec.isFinite() ? dec : null;
  } catch {
    return null;
  }
}

export function todayBrazilIso(now: Date = new Date()): string {
  return BRAZIL_DATE_FORMATTER.format(now);
}

/**
 * Normalizes a Date or date string to YYYY-MM-DD in Brazilian calendar (America/Sao_Paulo).
 * Preserves pure YYYY-MM-DD dates and legacy midnight-UTC stored dates (00:00:00.000Z)
 * while converting real timestamps with non-zero UTC time to America/Sao_Paulo.
 */
export function toBrazilCalendarDateKey(input: Date | string): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/i.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    const dt = new Date(trimmed);
    if (Number.isNaN(dt.getTime())) return '';
    return BRAZIL_DATE_FORMATTER.format(dt);
  }

  if (Number.isNaN(input.getTime())) return '';
  if (
    input.getUTCHours() === 0 &&
    input.getUTCMinutes() === 0 &&
    input.getUTCSeconds() === 0 &&
    input.getUTCMilliseconds() === 0
  ) {
    return input.toISOString().slice(0, 10);
  }
  return BRAZIL_DATE_FORMATTER.format(input);
}

/**
 * Parses YYYY-MM-DD into UTC noon (12:00:00Z = 09:00 BRT) so UTC and BRT calendar dates
 * never diverge across day/year boundaries. Also accepts full ISO strings with timezone.
 */
export function parseInputDateToUtcNoon(input: string): Date | null {
  const trimmed = input.trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const y = Number(dateOnlyMatch[1]);
    const m = Number(dateOnlyMatch[2]);
    const d = Number(dateOnlyMatch[3]);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      return null;
    }
    return dt;
  }

  const dt = new Date(trimmed);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export type AssetClassType =
  | 'RENDA_FIXA'
  | 'ACOES_NACIONAIS'
  | 'FIIS'
  | 'CRIPTO'
  | 'INTERNACIONAL';

export type TransactionType = 'BUY' | 'SELL' | 'SPLIT' | 'BONUS';

export type DividendType = 'DIVIDENDO' | 'JCP' | 'RENDIMENTO_FII' | 'CUPOM_RF';

export type FixedIncomeIndexer = 'PRE' | 'CDI' | 'IPCA' | 'SELIC';

export type FixedIncomeSubtype = 'TESOURO' | 'CDB' | 'LCI' | 'LCA' | 'OUTRO';

export interface FixedIncomeDetails {
  subtype?: FixedIncomeSubtype;
  issuerName?: string;
  indexer: FixedIncomeIndexer;
  /**
   * For PRE: annual percentage e.g. 14.42 (meaning 14.42% a.a.)
   * For CDI: % of CDI e.g. 110 (meaning 110% do CDI)
   * For IPCA: real spread % e.g. 6.5 (meaning IPCA + 6.5% a.a.)
   * For SELIC: spread % over Selic e.g. 0.06 (meaning Selic + 0.06% a.a.)
   */
  contractedRate: number;
  maturityDate?: string;
  currentValue?: number;
  applicationDate?: string;
}

export const ASSET_CLASS_LIST: AssetClassType[] = [
  'RENDA_FIXA',
  'ACOES_NACIONAIS',
  'FIIS',
  'CRIPTO',
  'INTERNACIONAL',
];

export const ASSET_CLASS_META: Record<
  AssetClassType,
  {
    label: string;
    shortLabel: string;
    color: string;
    integerSharesOnly: boolean;
    supportsCriteria: boolean;
    defaultManualScore: boolean;
  }
> = {
  RENDA_FIXA: {
    label: 'Renda Fixa',
    shortLabel: 'Renda Fixa',
    color: '#B9781D',
    integerSharesOnly: false,
    supportsCriteria: true,
    defaultManualScore: true,
  },
  ACOES_NACIONAIS: {
    label: 'Ações Nacionais',
    shortLabel: 'Ações',
    color: '#1B5E4B',
    integerSharesOnly: true,
    supportsCriteria: true,
    defaultManualScore: false,
  },
  FIIS: {
    label: 'Fundos Imobiliários',
    shortLabel: 'FIIs',
    color: '#2B5B84',
    integerSharesOnly: true,
    supportsCriteria: true,
    defaultManualScore: false,
  },
  CRIPTO: {
    label: 'Criptomoedas',
    shortLabel: 'Cripto',
    color: '#6E4B9E',
    integerSharesOnly: false,
    supportsCriteria: true,
    defaultManualScore: true,
  },
  INTERNACIONAL: {
    label: 'Internacional',
    shortLabel: 'Internacional',
    color: '#4C7A68',
    integerSharesOnly: false,
    supportsCriteria: true,
    defaultManualScore: true,
  },
};

export function parseFixedIncomeDetails(raw: string | null | undefined): FixedIncomeDetails | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FixedIncomeDetails>;
    if (
      parsed.indexer === 'PRE' ||
      parsed.indexer === 'CDI' ||
      parsed.indexer === 'IPCA' ||
      parsed.indexer === 'SELIC'
    ) {
      return {
        subtype: parsed.subtype,
        issuerName: parsed.issuerName || undefined,
        indexer: parsed.indexer,
        contractedRate: Number(parsed.contractedRate ?? 0),
        maturityDate: parsed.maturityDate || undefined,
        currentValue:
          parsed.currentValue !== undefined && parsed.currentValue !== null
            ? Number(parsed.currentValue)
            : undefined,
        applicationDate: parsed.applicationDate || undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function formatBRL(value: number | string | Decimal): string {
  const num = value instanceof Decimal ? value.toNumber() : Number(value);
  if (!Number.isFinite(num)) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(num);
}

export function formatPercent(value: number | string | Decimal, decimals = 2): string {
  const num = value instanceof Decimal ? value.toNumber() : Number(value);
  if (!Number.isFinite(num)) return '0,00%';
  return `${num.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function formatQuantity(
  value: number | string | Decimal,
  classType: AssetClassType
): string {
  const dec = value instanceof Decimal ? value : new Decimal(value || 0);
  if (classType === 'CRIPTO') {
    const fixed = dec.toFixed(8).replace(/\.?0+$/, '');
    return fixed || '0';
  }
  if (classType === 'ACOES_NACIONAIS' || classType === 'FIIS') {
    return dec.toDecimalPlaces(2).toNumber().toLocaleString('pt-BR', {
      maximumFractionDigits: 4,
    });
  }
  return dec.toDecimalPlaces(4).toNumber().toLocaleString('pt-BR', {
    maximumFractionDigits: 4,
  });
}

export interface PortfolioDashboardDTO {
  portfolio: {
    id: string;
    name: string;
    description: string | null;
    targetMonthlyIncome: number;
    emergencyReserveBalance: number;
  };
  settings: {
    cdiRateAnnual: number;
    ipcaRateAnnual: number;
    useRealIpcaForIncome: boolean;
  };
  summary: {
    totalInvested: number;
    totalMarketValue: number;
    totalGain: number;
    totalReturnPct: number;
    emergencyReserveBalance: number;
    totalPatrimonyWithReserve: number;
    estimatedMonthlyIncome: number;
    estimatedAnnualIncome: number;
    incomeGoalProgressPct: number;
    assetsMissingDYCount: number;
  };
  classBreakdown: {
    classType: AssetClassType;
    label: string;
    color: string;
    targetPercentage: number;
    currentPercentage: number;
    currentValue: number;
    diffPercentage: number;
    assetCount: number;
    estimatedMonthlyIncome: number;
  }[];
  assets: EnrichedAssetDTO[];
  lastQuoteSyncAt: string | null;
}

export interface EnrichedAssetDTO {
  id: string;
  portfolioId: string;
  classType: AssetClassType;
  ticker: string;
  name: string;
  cnpj: string | null;
  broker: string | null;
  isTaxExempt: boolean;
  isForeignExchange: boolean;
  fixedIncomeDetails: FixedIncomeDetails | null;
  score: number;
  maxScore: number;
  useManualScore: boolean;
  quantity: string; // exact decimal string
  averagePrice: number;
  totalInvested: number;
  currentPrice: number;
  currentValue: number;
  gainValue: number;
  returnPct: number;
  currentWeightPortfolioPct: number;
  targetWeightPortfolioPct: number;
  targetWeightInClassPct: number;
  manualPrice: number | null;
  manualDY: number | null;
  autoPrice: number | null;
  autoDY: number | null;
  autoQuoteSource: string | null;
  effectiveDY: number | null; // decimal fraction e.g. 0.095
  dySource: 'MANUAL' | 'MARKET' | 'FIXED_INCOME' | 'UNAVAILABLE';
  estimatedMonthlyIncome: number;
  quoteSource: string;
  quoteIsStale: boolean;
  quoteUpdatedAt: string | null;
  transactionsCount: number;
}
