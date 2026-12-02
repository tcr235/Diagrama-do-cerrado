import Decimal from 'decimal.js';
import {
  calculateLedgerPosition,
  compareTransactionsChronologically,
} from '@/lib/domain/ledger';
import {
  formatBRL,
  formatQuantity,
  parseFixedIncomeDetails,
  toBrazilCalendarDateKey,
  type AssetClassType,
  type DividendType,
  type TransactionType,
} from '@/lib/domain/types';

/* -------------------------------------------------------------------------- */
/* INPUT TYPES (Pure Domain — zero Prisma / React dependency)                 */
/* -------------------------------------------------------------------------- */

export interface IrpfTransactionInput {
  id: string;
  assetId: string;
  type: TransactionType | string;
  date: Date | string;
  quantity: Decimal.Value;
  unitPrice: Decimal.Value;
  fees?: Decimal.Value;
  irrf?: Decimal.Value;
  notes?: string | null;
  createdAt?: Date | string;
}

export interface IrpfDividendInput {
  id: string;
  assetId: string;
  paymentDate: Date | string;
  type: DividendType | string;
  netAmount: Decimal.Value;
  notes?: string | null;
}

export interface IrpfAssetInput {
  id: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  cnpj?: string | null;
  broker?: string | null;
  isTaxExempt: boolean;
  isForeignExchange?: boolean;
  fixedIncomeDetails?: string | null;
  transactions: IrpfTransactionInput[];
}

export interface InitialLossCarryoverInput {
  ACOES_SWING?: Decimal.Value;
  FIIS?: Decimal.Value;
}

/* -------------------------------------------------------------------------- */
/* OUTPUT TYPES                                                               */
/* -------------------------------------------------------------------------- */

export interface RfbClassification {
  groupCode: string; // '03', '04', '07', '08'
  itemCode: string; // '01', '02', '03', '09'
  groupLabel: string;
  itemLabel: string;
  isForeignAsset: boolean;
}

export interface BensEDireitosItem {
  assetId: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  cnpj: string | null;
  broker: string | null;
  isTaxExempt: boolean;
  isForeignExchange: boolean;
  rfb: RfbClassification;
  quantityPrevYear: Decimal;
  averagePricePrevYear: Decimal;
  situationPrevYear: Decimal;
  quantityCurrentYear: Decimal;
  averagePriceCurrentYear: Decimal;
  situationCurrentYear: Decimal;
  isClosedOut: boolean;
  discriminationText: string;
}

export interface BensEDireitosResult {
  year: number;
  prevYear: number;
  items: BensEDireitosItem[];
  totalSituationPrevYear: Decimal;
  totalSituationCurrentYear: Decimal;
  assetsMissingCnpjCount: number;
}

export interface IrpfSaleDetail {
  transactionId: string;
  date: string; // YYYY-MM-DD
  assetId: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  isForeignExchange: boolean;
  quantity: Decimal;
  unitPrice: Decimal;
  averagePriceAtSale: Decimal;
  grossProceeds: Decimal;
  fees: Decimal;
  irrf: Decimal;
  costBasis: Decimal;
  netResult: Decimal;
}

export type MonthlyTaxStatus =
  | 'NO_SALES'
  | 'EXEMPT'
  | 'LOSS'
  | 'COMPENSATED_BY_LOSS'
  | 'ACCUMULATED_UNDER_10'
  | 'DARF_TO_PAY';

export type CapitalGainCategory = 'ACOES_SWING' | 'FIIS' | 'CRIPTO_NACIONAL';

export interface MonthlyCategoryResult {
  month: number; // 1..12
  year: number;
  category: CapitalGainCategory;
  grossSalesVolume: Decimal;
  netResult: Decimal;
  exemptProfit: Decimal;
  lossCompensated: Decimal;
  remainingLossBalance: Decimal;
  taxableProfit: Decimal;
  taxRate: Decimal;
  grossTax: Decimal;
  irrfDeducted: Decimal;
  monthDarfComputed: Decimal;
  accumulatedDarfCarryIn: Decimal;
  darfPayable: Decimal;
  accumulatedDarfCarryOut: Decimal;
  darfCode: '6015' | '4600';
  dueDate: string; // DD/MM/YYYY
  dueDateIso: string; // YYYY-MM-DD
  status: MonthlyTaxStatus;
  sales: IrpfSaleDetail[];
}

export interface ForeignCryptoAnnualSummary {
  grossSalesVolume: Decimal;
  netAnnualResult: Decimal;
  estimatedAnnualTax15Pct: Decimal; // Lei 14.754/2023 (DAA, 15% sobre lucro anual)
  sales: IrpfSaleDetail[];
}

export interface MonthlyCapitalGainsResult {
  year: number;
  initialCarryoverAcoes: Decimal;
  initialCarryoverFiis: Decimal;
  endingLossAcoes: Decimal;
  endingLossFiis: Decimal;
  acoes: MonthlyCategoryResult[];
  fiis: MonthlyCategoryResult[];
  criptoNacional: MonthlyCategoryResult[];
  foreignCryptoAnnual: ForeignCryptoAnnualSummary;
  totals: {
    totalB3GrossSalesYear: Decimal;
    totalExemptProfitAcoes: Decimal;
    totalExemptProfitCripto: Decimal;
    totalDarfAcoes: Decimal;
    totalDarfFiis: Decimal;
    totalDarfCripto: Decimal;
    totalDarfYear: Decimal;
    pendingDarfUnder10CarryOut: Decimal;
    hasAnyTaxableOperation: boolean;
  };
}

export interface AnnualIncomeItem {
  key: string;
  assetId: string | null;
  ticker: string;
  name: string;
  cnpj: string | null;
  rfbCode: string;
  categoryLabel: string;
  totalAmount: Decimal;
  entriesCount: number;
}

export interface AnnualIncomeSummaryResult {
  year: number;
  exemptItems: AnnualIncomeItem[];
  exclusiveItems: AnnualIncomeItem[];
  totalExempt: Decimal;
  totalExclusive: Decimal;
}

export interface ObligationTrigger {
  id: string;
  label: string;
  thresholdLabel: string;
  currentValueLabel: string;
  triggered: boolean;
  detail: string;
}

/* -------------------------------------------------------------------------- */
/* CONSTANTS & DATE HELPERS                                                   */
/* -------------------------------------------------------------------------- */

const STABLECOIN_TICKERS = new Set([
  'USDT',
  'USDC',
  'DAI',
  'BUSD',
  'FDUSD',
  'TUSD',
  'USDP',
  'PYUSD',
  'BRLA',
  'EURC',
]);

const ACOES_MONTHLY_EXEMPTION_LIMIT = new Decimal('20000');
const CRIPTO_MONTHLY_EXEMPTION_LIMIT = new Decimal('35000');
const MIN_DARF_VALUE = new Decimal('10');
const ACOES_TAX_RATE = new Decimal('0.15');
const FIIS_TAX_RATE = new Decimal('0.20');
const FOREIGN_LAW_14754_RATE = new Decimal('0.15');

// Brazilian national fixed holidays (MM-DD)
const BR_FIXED_HOLIDAYS = new Set([
  '01-01', // Confraternização Universal
  '04-21', // Tiradentes
  '05-01', // Dia do Trabalho
  '09-07', // Independência
  '10-12', // Nossa Senhora Aparecida
  '11-02', // Finados
  '11-15', // Proclamação da República
  '11-20', // Consciência Negra
  '12-25', // Natal
]);

export function toIsoDateKey(d: Date | string): string {
  return toBrazilCalendarDateKey(d);
}

/**
 * Computes the last business day of the month following (year, month)
 * for Brazilian DARF due dates.
 */
export function getDarfDueDate(year: number, month: number): {
  br: string;
  iso: string;
} {
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  // Day 0 of (nextMonth + 1) gives last calendar day of nextMonth in UTC
  const dt = new Date(Date.UTC(nextYear, nextMonth, 0));

  while (true) {
    const dow = dt.getUTCDay(); // 0=Sun, 6=Sat
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mmdd = `${mm}-${dd}`;
    if (dow !== 0 && dow !== 6 && !BR_FIXED_HOLIDAYS.has(mmdd)) {
      const y = dt.getUTCFullYear();
      return {
        br: `${dd}/${mm}/${y}`,
        iso: `${y}-${mm}-${dd}`,
      };
    }
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
}

/**
 * Progressive GCAP rate for national crypto capital gains > R$ 35k/month.
 */
function calculateGcapCryptoTax(profit: Decimal): { tax: Decimal; effectiveRate: Decimal } {
  if (profit.lte(0)) {
    return { tax: new Decimal(0), effectiveRate: new Decimal('0.15') };
  }
  const B1 = new Decimal('5000000');
  const B2 = new Decimal('10000000');
  const B3 = new Decimal('30000000');

  let tax = new Decimal(0);
  let remaining = profit;

  const slice1 = Decimal.min(remaining, B1);
  tax = tax.plus(slice1.mul('0.15'));
  remaining = remaining.minus(slice1);

  if (remaining.gt(0)) {
    const slice2 = Decimal.min(remaining, B2.minus(B1));
    tax = tax.plus(slice2.mul('0.175'));
    remaining = remaining.minus(slice2);
  }
  if (remaining.gt(0)) {
    const slice3 = Decimal.min(remaining, B3.minus(B2));
    tax = tax.plus(slice3.mul('0.20'));
    remaining = remaining.minus(slice3);
  }
  if (remaining.gt(0)) {
    tax = tax.plus(remaining.mul('0.225'));
  }

  return { tax, effectiveRate: tax.div(profit) };
}

/* -------------------------------------------------------------------------- */
/* 1. BENS E DIREITOS                                                         */
/* -------------------------------------------------------------------------- */

export function classifyRfbAsset(asset: {
  classType: AssetClassType;
  ticker: string;
  isTaxExempt: boolean;
  isForeignExchange?: boolean;
}): RfbClassification {
  const tickerUpper = asset.ticker.trim().toUpperCase();

  switch (asset.classType) {
    case 'ACOES_NACIONAIS':
      return {
        groupCode: '03',
        itemCode: '01',
        groupLabel: 'Participações Societárias',
        itemLabel: 'Ações (inclusive as listadas em bolsa)',
        isForeignAsset: false,
      };

    case 'FIIS':
      return {
        groupCode: '07',
        itemCode: '03',
        groupLabel: 'Fundos',
        itemLabel: 'Fundos de Investimento Imobiliário (FII)',
        isForeignAsset: false,
      };

    case 'RENDA_FIXA':
      if (asset.isTaxExempt) {
        return {
          groupCode: '04',
          itemCode: '03',
          groupLabel: 'Aplicações e Investimentos',
          itemLabel: 'Títulos isentos de tributação (LCI, LCA, CRI, CRA, LIG)',
          isForeignAsset: false,
        };
      }
      return {
        groupCode: '04',
        itemCode: '02',
        groupLabel: 'Aplicações e Investimentos',
        itemLabel: 'Títulos públicos e privados sujeitos à tributação (CDB, Tesouro Direto)',
        isForeignAsset: false,
      };

    case 'CRIPTO': {
      const isForeign = Boolean(asset.isForeignExchange);
      if (tickerUpper === 'BTC') {
        return {
          groupCode: '08',
          itemCode: '01',
          groupLabel: 'Criptoativos',
          itemLabel: isForeign
            ? 'Criptoativo Bitcoin (BTC) — Custódia no Exterior (Lei 14.754/2023)'
            : 'Criptoativo Bitcoin (BTC)',
          isForeignAsset: isForeign,
        };
      }
      if (STABLECOIN_TICKERS.has(tickerUpper)) {
        return {
          groupCode: '08',
          itemCode: '03',
          groupLabel: 'Criptoativos',
          itemLabel: isForeign
            ? 'Stablecoins — Custódia no Exterior (Lei 14.754/2023)'
            : 'Criptoativos conhecidos como stablecoins',
          isForeignAsset: isForeign,
        };
      }
      return {
        groupCode: '08',
        itemCode: '02',
        groupLabel: 'Criptoativos',
        itemLabel: isForeign
          ? 'Outras criptomoedas (altcoins) — Custódia no Exterior (Lei 14.754/2023)'
          : 'Outras criptomoedas (altcoins)',
        isForeignAsset: isForeign,
      };
    }

    case 'INTERNACIONAL': {
      const isB3Etf = /^[A-Z]{4}11$/.test(tickerUpper) && !asset.isForeignExchange;
      if (isB3Etf) {
        return {
          groupCode: '07',
          itemCode: '09',
          groupLabel: 'Fundos',
          itemLabel: 'Demais Fundos de Índice de Mercado (ETF B3 com exposição internacional)',
          isForeignAsset: false,
        };
      }
      return {
        groupCode: '03',
        itemCode: '01',
        groupLabel: 'Participações Societárias (Exterior)',
        itemLabel: 'Ativo no Exterior — Lei 14.754/2023 (selecionar país de custódia)',
        isForeignAsset: true,
      };
    }
  }
}

export function buildDiscriminationText(params: {
  asset: IrpfAssetInput;
  rfb: RfbClassification;
  quantityCurrentYear: Decimal;
  averagePriceCurrentYear: Decimal;
  year: number;
  isClosedOut: boolean;
}): string {
  const { asset, rfb, quantityCurrentYear, averagePriceCurrentYear, year, isClosedOut } =
    params;
  const upperName = asset.name.toUpperCase();
  const cnpjPart = asset.cnpj ? `CNPJ ${asset.cnpj}` : 'CNPJ a conferir no Informe';
  const brokerPart = asset.broker
    ? `custodiadas na corretora/instituição ${asset.broker}`
    : 'corretora/instituição a informar';

  if (isClosedOut) {
    return `${upperName} (${asset.ticker}), ${cnpjPart}, ${brokerPart}. Posição integralmente alienada/resgatada ao longo do ano-calendário de ${year} (saldo zerado em 31/12/${year}).`;
  }

  const qtyFormatted = formatQuantity(quantityCurrentYear, asset.classType);
  const avgFormatted = formatBRL(averagePriceCurrentYear);

  switch (asset.classType) {
    case 'ACOES_NACIONAIS':
      return `${qtyFormatted} ações de ${upperName} (${asset.ticker}), ${cnpjPart}, custo médio de ${avgFormatted} por ação, ${brokerPart}.`;

    case 'FIIS':
      return `${qtyFormatted} cotas do Fundo de Investimento Imobiliário ${upperName} (${asset.ticker}), ${cnpjPart}, custo médio de ${avgFormatted} por cota, ${brokerPart}.`;

    case 'RENDA_FIXA': {
      const fi = parseFixedIncomeDetails(asset.fixedIncomeDetails);
      const vencPart = fi?.maturityDate
        ? `, vencimento em ${fi.maturityDate.split('-').reverse().join('/')}`
        : '';
      const exemptPart = asset.isTaxExempt ? ' (título isento de IR)' : '';
      return `Aplicação em Renda Fixa — ${upperName} (${asset.ticker})${exemptPart}, ${cnpjPart}${vencPart}, mantida na instituição ${asset.broker || 'a informar'}. Conferir saldo exato de 31/12/${year} com o Informe de Rendimentos.`;
    }

    case 'CRIPTO': {
      const exchangeNote = asset.isForeignExchange
        ? `mantidos na corretora estrangeira ${asset.broker || 'a informar'} (sujeito à Lei 14.754/2023)`
        : `mantidos na corretora nacional ${asset.broker || 'a informar'}`;
      return `${qtyFormatted} unidades de ${upperName} (${asset.ticker}), custo médio de aquisição de ${avgFormatted} por unidade, ${exchangeNote}.`;
    }

    case 'INTERNACIONAL': {
      const foreignNote = rfb.isForeignAsset
        ? 'Ativo no exterior sujeito à Lei 14.754/2023 (conferir conversão PTAX de aquisição).'
        : 'ETF negociado na B3.';
      return `${qtyFormatted} unidades/cotas de ${upperName} (${asset.ticker}), ${cnpjPart}, custo médio de ${avgFormatted}, ${brokerPart}. ${foreignNote}`;
    }
  }
}

/**
 * Reconstructs historical acquisition cost on 31/12/(year-1) and 31/12/(year)
 * strictly from ledger transactions (ignoring current market prices and next-year trades).
 */
export function calculateBensEDireitos(
  assets: IrpfAssetInput[],
  year: number
): BensEDireitosResult {
  const prevYear = year - 1;
  const prevCutoff = `${prevYear}-12-31`;
  const currCutoff = `${year}-12-31`;

  const items: BensEDireitosItem[] = [];
  let totalPrev = new Decimal(0);
  let totalCurr = new Decimal(0);
  let assetsMissingCnpjCount = 0;

  for (const asset of assets) {
    const txPrev = asset.transactions.filter((t) => toIsoDateKey(t.date) <= prevCutoff);
    const txCurr = asset.transactions.filter((t) => toIsoDateKey(t.date) <= currCutoff);

    const posPrev = calculateLedgerPosition(txPrev);
    const posCurr = calculateLedgerPosition(txCurr);

    // Hide assets with 0 quantity on both dates; KEEP if prev > 0 and curr == 0 (baixa)
    if (posPrev.quantity.lte(0) && posCurr.quantity.lte(0)) {
      continue;
    }

    const isClosedOut = posPrev.quantity.gt(0) && posCurr.quantity.lte(0);
    const rfb = classifyRfbAsset(asset);
    const situationPrevYear = posPrev.totalInvested.toDecimalPlaces(2);
    const situationCurrentYear = posCurr.totalInvested.toDecimalPlaces(2);

    totalPrev = totalPrev.plus(situationPrevYear);
    totalCurr = totalCurr.plus(situationCurrentYear);

    const needsCnpj =
      asset.classType !== 'CRIPTO' && !rfb.isForeignAsset && !asset.cnpj?.trim();
    if (needsCnpj) {
      assetsMissingCnpjCount += 1;
    }

    const discriminationText = buildDiscriminationText({
      asset,
      rfb,
      quantityCurrentYear: posCurr.quantity,
      averagePriceCurrentYear: posCurr.averagePrice,
      year,
      isClosedOut,
    });

    items.push({
      assetId: asset.id,
      ticker: asset.ticker,
      name: asset.name,
      classType: asset.classType,
      cnpj: asset.cnpj ?? null,
      broker: asset.broker ?? null,
      isTaxExempt: asset.isTaxExempt,
      isForeignExchange: Boolean(asset.isForeignExchange),
      rfb,
      quantityPrevYear: posPrev.quantity,
      averagePricePrevYear: posPrev.averagePrice,
      situationPrevYear,
      quantityCurrentYear: posCurr.quantity,
      averagePriceCurrentYear: posCurr.averagePrice,
      situationCurrentYear,
      isClosedOut,
      discriminationText,
    });
  }

  // Sort by RFB group, then item code, then ticker
  items.sort((a, b) => {
    const g = a.rfb.groupCode.localeCompare(b.rfb.groupCode);
    if (g !== 0) return g;
    const c = a.rfb.itemCode.localeCompare(b.rfb.itemCode);
    if (c !== 0) return c;
    return a.ticker.localeCompare(b.ticker);
  });

  return {
    year,
    prevYear,
    items,
    totalSituationPrevYear: totalPrev,
    totalSituationCurrentYear: totalCurr,
    assetsMissingCnpjCount,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. MONTHLY CAPITAL GAINS, LOSS CARRYOVER & DARF ENGINE                     */
/* -------------------------------------------------------------------------- */

function extractSalesInYear(assets: IrpfAssetInput[], year: number): IrpfSaleDetail[] {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const allSales: IrpfSaleDetail[] = [];

  for (const asset of assets) {
    // Only consider transactions up to end of target year, ordered deterministically (BUY before SELL same day)
    const ordered = [...asset.transactions]
      .filter((t) => {
        const key = toIsoDateKey(t.date);
        return key !== '' && key <= yearEnd;
      })
      .sort(compareTransactionsChronologically);

    let qty = new Decimal(0);
    let avgPrice = new Decimal(0);

    for (const tx of ordered) {
      const txQty = new Decimal(tx.quantity || 0);
      const txPrice = new Decimal(tx.unitPrice || 0);
      const txFees = new Decimal(tx.fees || 0);
      const txIrrf = new Decimal(tx.irrf || 0);
      const txDateKey = toIsoDateKey(tx.date);

      switch (tx.type) {
        case 'BUY': {
          if (txQty.lte(0)) break;
          const prevCost = qty.mul(avgPrice);
          const buyCost = txQty.mul(txPrice).plus(txFees);
          const nextQty = qty.plus(txQty);
          avgPrice = nextQty.gt(0) ? prevCost.plus(buyCost).div(nextQty) : new Decimal(0);
          qty = nextQty;
          break;
        }
        case 'SPLIT': {
          if (txQty.lte(0) || qty.lte(0)) break;
          qty = qty.mul(txQty);
          avgPrice = avgPrice.div(txQty);
          break;
        }
        case 'BONUS': {
          if (txQty.lte(0)) break;
          const prevCost = qty.mul(avgPrice);
          const bonusCost = txQty.mul(txPrice);
          const nextQty = qty.plus(txQty);
          avgPrice = nextQty.gt(0) ? prevCost.plus(bonusCost).div(nextQty) : new Decimal(0);
          qty = nextQty;
          break;
        }
        case 'SELL': {
          if (txQty.lte(0)) break;
          const pmAtSale = avgPrice;

          if (txDateKey >= yearStart && txDateKey <= yearEnd) {
            const grossProceeds = txQty.mul(txPrice);
            const netProceeds = grossProceeds.minus(txFees);
            const costBasis = pmAtSale.mul(txQty);
            const netResult = netProceeds.minus(costBasis);

            allSales.push({
              transactionId: tx.id,
              date: txDateKey,
              assetId: asset.id,
              ticker: asset.ticker,
              name: asset.name,
              classType: asset.classType,
              isForeignExchange: Boolean(asset.isForeignExchange),
              quantity: txQty,
              unitPrice: txPrice,
              averagePriceAtSale: pmAtSale,
              grossProceeds,
              fees: txFees,
              irrf: txIrrf,
              costBasis,
              netResult,
            });
          }

          const nextQty = qty.minus(txQty);
          if (nextQty.lte(0)) {
            qty = new Decimal(0);
            avgPrice = new Decimal(0);
          } else {
            qty = nextQty;
            // PM remains unchanged on partial sale
          }
          break;
        }
      }
    }
  }

  return allSales.sort((a, b) => a.date.localeCompare(b.date));
}

function getMonthNumber(isoDate: string): number {
  return Number(isoDate.slice(5, 7));
}

/**
 * Pure month-by-month capital gains, isolated loss buckets, and DARF engine.
 * - Ações Swing Trade: 15%, <= R$ 20k/month gross sales exempt (does NOT consume loss), DARF 6015.
 * - FIIs: 20%, NO exemption, isolated loss bucket (never mixes with Ações), DARF 6015.
 * - Cripto Nacional: <= R$ 35k/month gross sales exempt; > R$ 35k progressive 15%+ GCAP, DARF 4600.
 * - Cripto Exterior (isForeignExchange=true): annual DAA 15% under Lei 14.754/2023 (no 35k exemption).
 * - Minimum DARF < R$ 10.00 accumulates to subsequent months until >= R$ 10.00.
 */
export function calculateMonthlyCapitalGains(
  assets: IrpfAssetInput[],
  year: number,
  initialCarryovers?: InitialLossCarryoverInput
): MonthlyCapitalGainsResult {
  const allSales = extractSalesInYear(assets, year);

  const initialCarryoverAcoes = Decimal.max(
    0,
    new Decimal(initialCarryovers?.ACOES_SWING ?? 0)
  );
  const initialCarryoverFiis = Decimal.max(
    0,
    new Decimal(initialCarryovers?.FIIS ?? 0)
  );

  let runningLossAcoes = initialCarryoverAcoes;
  let runningLossFiis = initialCarryoverFiis;

  let carry6015Acoes = new Decimal(0);
  let carry6015Fiis = new Decimal(0);
  let carryDarfCripto = new Decimal(0);

  const acoesRows: MonthlyCategoryResult[] = [];
  const fiisRows: MonthlyCategoryResult[] = [];
  const criptoNacionalRows: MonthlyCategoryResult[] = [];

  let totalB3GrossSalesYear = new Decimal(0);
  let totalExemptProfitAcoes = new Decimal(0);
  let totalExemptProfitCripto = new Decimal(0);
  let totalDarfAcoes = new Decimal(0);
  let totalDarfFiis = new Decimal(0);
  let totalDarfCripto = new Decimal(0);
  let hasAnyTaxableOperation = false;

  for (let month = 1; month <= 12; month++) {
    const due = getDarfDueDate(year, month);

    /* ---- 1. AÇÕES NACIONAIS (SWING TRADE — 15%, isenção <= R$ 20k/mês) ---- */
    const acoesSales = allSales.filter(
      (s) => s.classType === 'ACOES_NACIONAIS' && getMonthNumber(s.date) === month
    );
    const acoesGross = acoesSales.reduce(
      (acc, s) => acc.plus(s.grossProceeds),
      new Decimal(0)
    );
    const acoesNet = acoesSales.reduce(
      (acc, s) => acc.plus(s.netResult),
      new Decimal(0)
    );
    const acoesIrrf = acoesSales.reduce(
      (acc, s) => acc.plus(s.irrf),
      new Decimal(0)
    );
    totalB3GrossSalesYear = totalB3GrossSalesYear.plus(acoesGross);

    let acoesExemptProfit = new Decimal(0);
    let acoesLossCompensated = new Decimal(0);
    let acoesTaxableProfit = new Decimal(0);
    let acoesGrossTax = new Decimal(0);
    let acoesIrrfDeducted = new Decimal(0);
    let acoesMonthDarfComputed = new Decimal(0);
    let acoesStatus: MonthlyTaxStatus = 'NO_SALES';

    if (acoesSales.length > 0) {
      if (acoesNet.lt(0)) {
        runningLossAcoes = runningLossAcoes.plus(acoesNet.abs());
        acoesStatus = 'LOSS';
      } else if (acoesNet.eq(0)) {
        acoesStatus = acoesGross.lte(ACOES_MONTHLY_EXEMPTION_LIMIT) ? 'EXEMPT' : 'NO_SALES';
      } else if (acoesGross.lte(ACOES_MONTHLY_EXEMPTION_LIMIT)) {
        // Exempt profit: does NOT generate DARF and does NOT consume accumulated loss!
        acoesExemptProfit = acoesNet;
        totalExemptProfitAcoes = totalExemptProfitAcoes.plus(acoesExemptProfit);
        acoesStatus = 'EXEMPT';
      } else {
        // Taxable month (> R$ 20k)
        hasAnyTaxableOperation = true;
        acoesLossCompensated = Decimal.min(runningLossAcoes, acoesNet);
        runningLossAcoes = runningLossAcoes.minus(acoesLossCompensated);
        acoesTaxableProfit = acoesNet.minus(acoesLossCompensated);

        if (acoesTaxableProfit.lte(0)) {
          acoesStatus = 'COMPENSATED_BY_LOSS';
        } else {
          acoesGrossTax = acoesTaxableProfit.mul(ACOES_TAX_RATE).toDecimalPlaces(2);
          acoesIrrfDeducted = Decimal.min(acoesGrossTax, acoesIrrf);
          acoesMonthDarfComputed = Decimal.max(
            0,
            acoesGrossTax.minus(acoesIrrfDeducted)
          ).toDecimalPlaces(2);
          if (acoesMonthDarfComputed.lte(0)) {
            acoesStatus = 'COMPENSATED_BY_LOSS';
          }
        }
      }
    }

    /* ---- 2. FUNDOS IMOBILIÁRIOS (FIIs — 20%, SEM ISENÇÃO) ---- */
    const fiisSales = allSales.filter(
      (s) => s.classType === 'FIIS' && getMonthNumber(s.date) === month
    );
    const fiisGross = fiisSales.reduce(
      (acc, s) => acc.plus(s.grossProceeds),
      new Decimal(0)
    );
    const fiisNet = fiisSales.reduce(
      (acc, s) => acc.plus(s.netResult),
      new Decimal(0)
    );
    const fiisIrrf = fiisSales.reduce(
      (acc, s) => acc.plus(s.irrf),
      new Decimal(0)
    );
    totalB3GrossSalesYear = totalB3GrossSalesYear.plus(fiisGross);

    let fiisLossCompensated = new Decimal(0);
    let fiisTaxableProfit = new Decimal(0);
    let fiisGrossTax = new Decimal(0);
    let fiisIrrfDeducted = new Decimal(0);
    let fiisMonthDarfComputed = new Decimal(0);
    let fiisStatus: MonthlyTaxStatus = 'NO_SALES';

    if (fiisSales.length > 0) {
      if (fiisNet.lt(0)) {
        runningLossFiis = runningLossFiis.plus(fiisNet.abs());
        fiisStatus = 'LOSS';
      } else if (fiisNet.gt(0)) {
        hasAnyTaxableOperation = true;
        fiisLossCompensated = Decimal.min(runningLossFiis, fiisNet);
        runningLossFiis = runningLossFiis.minus(fiisLossCompensated);
        fiisTaxableProfit = fiisNet.minus(fiisLossCompensated);

        if (fiisTaxableProfit.lte(0)) {
          fiisStatus = 'COMPENSATED_BY_LOSS';
        } else {
          fiisGrossTax = fiisTaxableProfit.mul(FIIS_TAX_RATE).toDecimalPlaces(2);
          fiisIrrfDeducted = Decimal.min(fiisGrossTax, fiisIrrf);
          fiisMonthDarfComputed = Decimal.max(
            0,
            fiisGrossTax.minus(fiisIrrfDeducted)
          ).toDecimalPlaces(2);
          if (fiisMonthDarfComputed.lte(0)) {
            fiisStatus = 'COMPENSATED_BY_LOSS';
          }
        }
      }
    }

    /* ---- COORDENAÇÃO DARF 6015 (< R$ 10,00 acumulado entre Ações e FIIs; potes de prejuízo 100% isolados) ---- */
    const acoesCarryIn = carry6015Acoes;
    const fiisCarryIn = carry6015Fiis;
    const pendingAcoes = acoesCarryIn.plus(acoesMonthDarfComputed);
    const pendingFiis = fiisCarryIn.plus(fiisMonthDarfComputed);
    const combined6015 = pendingAcoes.plus(pendingFiis);

    let acoesDarfPayable = new Decimal(0);
    let fiisDarfPayable = new Decimal(0);

    if (combined6015.gte(MIN_DARF_VALUE)) {
      if (pendingAcoes.gt(0)) {
        acoesDarfPayable = pendingAcoes;
        totalDarfAcoes = totalDarfAcoes.plus(acoesDarfPayable);
        acoesStatus = 'DARF_TO_PAY';
      }
      if (pendingFiis.gt(0)) {
        fiisDarfPayable = pendingFiis;
        totalDarfFiis = totalDarfFiis.plus(fiisDarfPayable);
        fiisStatus = 'DARF_TO_PAY';
      }
      carry6015Acoes = new Decimal(0);
      carry6015Fiis = new Decimal(0);
    } else if (combined6015.gt(0)) {
      carry6015Acoes = pendingAcoes;
      carry6015Fiis = pendingFiis;
      if (acoesMonthDarfComputed.gt(0)) {
        acoesStatus = 'ACCUMULATED_UNDER_10';
      }
      if (fiisMonthDarfComputed.gt(0)) {
        fiisStatus = 'ACCUMULATED_UNDER_10';
      }
    } else {
      carry6015Acoes = new Decimal(0);
      carry6015Fiis = new Decimal(0);
    }

    acoesRows.push({
      month,
      year,
      category: 'ACOES_SWING',
      grossSalesVolume: acoesGross.toDecimalPlaces(2),
      netResult: acoesNet.toDecimalPlaces(2),
      exemptProfit: acoesExemptProfit.toDecimalPlaces(2),
      lossCompensated: acoesLossCompensated.toDecimalPlaces(2),
      remainingLossBalance: runningLossAcoes.toDecimalPlaces(2),
      taxableProfit: acoesTaxableProfit.toDecimalPlaces(2),
      taxRate: ACOES_TAX_RATE,
      grossTax: acoesGrossTax.toDecimalPlaces(2),
      irrfDeducted: acoesIrrfDeducted.toDecimalPlaces(2),
      monthDarfComputed: acoesMonthDarfComputed,
      accumulatedDarfCarryIn: acoesCarryIn,
      darfPayable: acoesDarfPayable,
      accumulatedDarfCarryOut: carry6015Acoes,
      darfCode: '6015',
      dueDate: due.br,
      dueDateIso: due.iso,
      status: acoesStatus,
      sales: acoesSales,
    });

    fiisRows.push({
      month,
      year,
      category: 'FIIS',
      grossSalesVolume: fiisGross.toDecimalPlaces(2),
      netResult: fiisNet.toDecimalPlaces(2),
      exemptProfit: new Decimal(0),
      lossCompensated: fiisLossCompensated.toDecimalPlaces(2),
      remainingLossBalance: runningLossFiis.toDecimalPlaces(2),
      taxableProfit: fiisTaxableProfit.toDecimalPlaces(2),
      taxRate: FIIS_TAX_RATE,
      grossTax: fiisGrossTax.toDecimalPlaces(2),
      irrfDeducted: fiisIrrfDeducted.toDecimalPlaces(2),
      monthDarfComputed: fiisMonthDarfComputed,
      accumulatedDarfCarryIn: fiisCarryIn,
      darfPayable: fiisDarfPayable,
      accumulatedDarfCarryOut: carry6015Fiis,
      darfCode: '6015',
      dueDate: due.br,
      dueDateIso: due.iso,
      status: fiisStatus,
      sales: fiisSales,
    });

    /* ---- 3. CRIPTOMOEDAS — CORRETORA NACIONAL (<= R$ 35k ISENTO, DARF 4600) ---- */
    const cryptoNatSales = allSales.filter(
      (s) =>
        s.classType === 'CRIPTO' &&
        !s.isForeignExchange &&
        getMonthNumber(s.date) === month
    );
    const cryptoGross = cryptoNatSales.reduce(
      (acc, s) => acc.plus(s.grossProceeds),
      new Decimal(0)
    );
    const cryptoNet = cryptoNatSales.reduce(
      (acc, s) => acc.plus(s.netResult),
      new Decimal(0)
    );

    {
      let exemptProfit = new Decimal(0);
      let taxableProfit = new Decimal(0);
      let grossTax = new Decimal(0);
      let effectiveRate = new Decimal('0.15');
      let monthDarfComputed = new Decimal(0);
      const carryIn = carryDarfCripto;
      let darfPayable = new Decimal(0);
      let status: MonthlyTaxStatus = 'NO_SALES';

      if (cryptoNatSales.length > 0) {
        if (cryptoNet.lt(0)) {
          status = 'LOSS';
        } else if (cryptoNet.eq(0)) {
          status = cryptoGross.lte(CRIPTO_MONTHLY_EXEMPTION_LIMIT) ? 'EXEMPT' : 'NO_SALES';
        } else if (cryptoGross.lte(CRIPTO_MONTHLY_EXEMPTION_LIMIT)) {
          exemptProfit = cryptoNet;
          totalExemptProfitCripto = totalExemptProfitCripto.plus(exemptProfit);
          status = 'EXEMPT';
        } else {
          hasAnyTaxableOperation = true;
          taxableProfit = cryptoNet;
          const gcap = calculateGcapCryptoTax(taxableProfit);
          grossTax = gcap.tax.toDecimalPlaces(2);
          effectiveRate = gcap.effectiveRate;
          monthDarfComputed = grossTax;

          const combinedDarf = carryIn.plus(monthDarfComputed);
          if (combinedDarf.gt(0) && combinedDarf.lt(MIN_DARF_VALUE)) {
            carryDarfCripto = combinedDarf;
            status = 'ACCUMULATED_UNDER_10';
          } else if (combinedDarf.gte(MIN_DARF_VALUE)) {
            darfPayable = combinedDarf;
            carryDarfCripto = new Decimal(0);
            totalDarfCripto = totalDarfCripto.plus(darfPayable);
            status = 'DARF_TO_PAY';
          }
        }
      }

      criptoNacionalRows.push({
        month,
        year,
        category: 'CRIPTO_NACIONAL',
        grossSalesVolume: cryptoGross.toDecimalPlaces(2),
        netResult: cryptoNet.toDecimalPlaces(2),
        exemptProfit: exemptProfit.toDecimalPlaces(2),
        lossCompensated: new Decimal(0),
        remainingLossBalance: new Decimal(0),
        taxableProfit: taxableProfit.toDecimalPlaces(2),
        taxRate: effectiveRate,
        grossTax,
        irrfDeducted: new Decimal(0),
        monthDarfComputed,
        accumulatedDarfCarryIn: carryIn,
        darfPayable,
        accumulatedDarfCarryOut: carryDarfCripto,
        darfCode: '4600',
        dueDate: due.br,
        dueDateIso: due.iso,
        status,
        sales: cryptoNatSales,
      });
    }
  }

  /* ---- 4. CRIPTO CORRETORA EXTERIOR (LEI 14.754/2023 — ANUAL NA DAA) ---- */
  const foreignCryptoSales = allSales.filter(
    (s) => s.classType === 'CRIPTO' && s.isForeignExchange
  );
  const foreignGross = foreignCryptoSales.reduce(
    (acc, s) => acc.plus(s.grossProceeds),
    new Decimal(0)
  );
  const foreignNet = foreignCryptoSales.reduce(
    (acc, s) => acc.plus(s.netResult),
    new Decimal(0)
  );
  const estimatedAnnualTax15Pct = foreignNet.gt(0)
    ? foreignNet.mul(FOREIGN_LAW_14754_RATE).toDecimalPlaces(2)
    : new Decimal(0);

  if (foreignNet.gt(0)) {
    hasAnyTaxableOperation = true;
  }

  const totalDarfYear = totalDarfAcoes.plus(totalDarfFiis).plus(totalDarfCripto);
  const pendingDarfUnder10CarryOut = carry6015Acoes
    .plus(carry6015Fiis)
    .plus(carryDarfCripto);

  return {
    year,
    initialCarryoverAcoes,
    initialCarryoverFiis,
    endingLossAcoes: runningLossAcoes.toDecimalPlaces(2),
    endingLossFiis: runningLossFiis.toDecimalPlaces(2),
    acoes: acoesRows,
    fiis: fiisRows,
    criptoNacional: criptoNacionalRows,
    foreignCryptoAnnual: {
      grossSalesVolume: foreignGross.toDecimalPlaces(2),
      netAnnualResult: foreignNet.toDecimalPlaces(2),
      estimatedAnnualTax15Pct,
      sales: foreignCryptoSales,
    },
    totals: {
      totalB3GrossSalesYear: totalB3GrossSalesYear.toDecimalPlaces(2),
      totalExemptProfitAcoes: totalExemptProfitAcoes.toDecimalPlaces(2),
      totalExemptProfitCripto: totalExemptProfitCripto.toDecimalPlaces(2),
      totalDarfAcoes: totalDarfAcoes.toDecimalPlaces(2),
      totalDarfFiis: totalDarfFiis.toDecimalPlaces(2),
      totalDarfCripto: totalDarfCripto.toDecimalPlaces(2),
      totalDarfYear: totalDarfYear.toDecimalPlaces(2),
      pendingDarfUnder10CarryOut: pendingDarfUnder10CarryOut.toDecimalPlaces(2),
      hasAnyTaxableOperation,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3. ANNUAL INCOME & DIVIDENDS SUMMARY                                       */
/* -------------------------------------------------------------------------- */

export function calculateAnnualIncomeSummary(
  assets: IrpfAssetInput[],
  dividends: IrpfDividendInput[],
  capitalGains: MonthlyCapitalGainsResult,
  year: number
): AnnualIncomeSummaryResult {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const exemptMap = new Map<string, AnnualIncomeItem>();
  const exclusiveMap = new Map<string, AnnualIncomeItem>();

  const addEntry = (
    targetMap: Map<string, AnnualIncomeItem>,
    entry: {
      key: string;
      assetId: string | null;
      ticker: string;
      name: string;
      cnpj: string | null;
      rfbCode: string;
      categoryLabel: string;
      amount: Decimal;
    }
  ) => {
    const existing = targetMap.get(entry.key);
    if (existing) {
      existing.totalAmount = existing.totalAmount.plus(entry.amount);
      existing.entriesCount += 1;
    } else {
      targetMap.set(entry.key, {
        key: entry.key,
        assetId: entry.assetId,
        ticker: entry.ticker,
        name: entry.name,
        cnpj: entry.cnpj,
        rfbCode: entry.rfbCode,
        categoryLabel: entry.categoryLabel,
        totalAmount: entry.amount,
        entriesCount: 1,
      });
    }
  };

  for (const div of dividends) {
    const dateKey = toIsoDateKey(div.paymentDate);
    if (dateKey < yearStart || dateKey > yearEnd) continue;

    const amount = new Decimal(div.netAmount || 0);
    if (amount.lte(0)) continue;

    const asset = assetMap.get(div.assetId);
    if (!asset) continue;

    if (div.type === 'DIVIDENDO') {
      addEntry(exemptMap, {
        key: `${asset.id}:DIVIDENDO`,
        assetId: asset.id,
        ticker: asset.ticker,
        name: asset.name,
        cnpj: asset.cnpj ?? null,
        rfbCode: '09',
        categoryLabel: 'Lucros e dividendos recebidos',
        amount,
      });
    } else if (div.type === 'RENDIMENTO_FII') {
      addEntry(exemptMap, {
        key: `${asset.id}:RENDIMENTO_FII`,
        assetId: asset.id,
        ticker: asset.ticker,
        name: asset.name,
        cnpj: asset.cnpj ?? null,
        rfbCode: '26',
        categoryLabel: 'Rendimentos de Fundos Imobiliários (FII)',
        amount,
      });
    } else if (div.type === 'CUPOM_RF' && asset.isTaxExempt) {
      addEntry(exemptMap, {
        key: `${asset.id}:CUPOM_RF_ISENTO`,
        assetId: asset.id,
        ticker: asset.ticker,
        name: asset.name,
        cnpj: asset.cnpj ?? null,
        rfbCode: '12',
        categoryLabel: 'Rendimentos de Renda Fixa Isenta (LCI/LCA/CRI/CRA)',
        amount,
      });
    } else if (div.type === 'JCP') {
      addEntry(exclusiveMap, {
        key: `${asset.id}:JCP`,
        assetId: asset.id,
        ticker: asset.ticker,
        name: asset.name,
        cnpj: asset.cnpj ?? null,
        rfbCode: '10',
        categoryLabel: 'Juros sobre Capital Próprio (JCP)',
        amount,
      });
    } else if (div.type === 'CUPOM_RF') {
      addEntry(exclusiveMap, {
        key: `${asset.id}:CUPOM_RF_TRIB`,
        assetId: asset.id,
        ticker: asset.ticker,
        name: asset.name,
        cnpj: asset.cnpj ?? null,
        rfbCode: '06',
        categoryLabel: 'Rendimentos de Aplicações Financeiras (Renda Fixa Tributável)',
        amount,
      });
    }
  }

  // Include exempt capital gains from Ações (<= R$ 20k/month) & Cripto Nacional (<= R$ 35k/month)
  if (capitalGains.totals.totalExemptProfitAcoes.gt(0)) {
    addEntry(exemptMap, {
      key: 'EXEMPT_SALES_ACOES',
      assetId: null,
      ticker: 'VENDAS AÇÕES',
      name: 'Ganhos líquidos em ações (vendas ≤ R$ 20 mil/mês)',
      cnpj: null,
      rfbCode: '20',
      categoryLabel: 'Ganhos líquidos em operações no mercado à vista de ações (≤ R$ 20k/mês)',
      amount: capitalGains.totals.totalExemptProfitAcoes,
    });
  }

  if (capitalGains.totals.totalExemptProfitCripto.gt(0)) {
    addEntry(exemptMap, {
      key: 'EXEMPT_SALES_CRIPTO',
      assetId: null,
      ticker: 'VENDAS CRIPTO',
      name: 'Ganhos de capital em cripto nacional (vendas ≤ R$ 35 mil/mês)',
      cnpj: null,
      rfbCode: '05',
      categoryLabel: 'Ganho de capital na alienação de criptoativos em corretora nacional (≤ R$ 35k/mês)',
      amount: capitalGains.totals.totalExemptProfitCripto,
    });
  }

  const exemptItems = Array.from(exemptMap.values())
    .map((item) => ({ ...item, totalAmount: item.totalAmount.toDecimalPlaces(2) }))
    .sort((a, b) => b.totalAmount.minus(a.totalAmount).toNumber());

  const exclusiveItems = Array.from(exclusiveMap.values())
    .map((item) => ({ ...item, totalAmount: item.totalAmount.toDecimalPlaces(2) }))
    .sort((a, b) => b.totalAmount.minus(a.totalAmount).toNumber());

  const totalExempt = exemptItems.reduce(
    (acc, i) => acc.plus(i.totalAmount),
    new Decimal(0)
  );
  const totalExclusive = exclusiveItems.reduce(
    (acc, i) => acc.plus(i.totalAmount),
    new Decimal(0)
  );

  return {
    year,
    exemptItems,
    exclusiveItems,
    totalExempt: totalExempt.toDecimalPlaces(2),
    totalExclusive: totalExclusive.toDecimalPlaces(2),
  };
}

/* -------------------------------------------------------------------------- */
/* 4. PORTFOLIO OBLIGATION TRIGGERS CHECKLIST (IN RFB)                        */
/* -------------------------------------------------------------------------- */

export function calculateObligationTriggers(
  bens: BensEDireitosResult,
  capitalGains: MonthlyCapitalGainsResult,
  income: AnnualIncomeSummaryResult
): ObligationTrigger[] {
  const b3Limit = new Decimal('40000');
  const assetsLimit = new Decimal('800000');
  const exemptExclusiveLimit = new Decimal('200000');

  const combinedExemptExclusive = income.totalExempt.plus(income.totalExclusive);
  const hasForeignAssets = bens.items.some((i) => i.rfb.isForeignAsset);

  return [
    {
      id: 'b3_volume',
      label: 'Vendas em Bolsa (Ações + FIIs) no ano',
      thresholdLabel: '> R$ 40.000,00',
      currentValueLabel: formatBRL(capitalGains.totals.totalB3GrossSalesYear),
      triggered: capitalGains.totals.totalB3GrossSalesYear.gt(b3Limit),
      detail:
        'Soma bruta de vendas em bolsa acima de R$ 40 mil no ano-calendário obriga a declaração.',
    },
    {
      id: 'taxable_gain',
      label: 'Operação com lucro sujeito à incidência de IR',
      thresholdLabel: 'Qualquer ganho tributável (FII, Ações > 20k, Cripto > 35k)',
      currentValueLabel: capitalGains.totals.hasAnyTaxableOperation
        ? `Sim (DARF ${formatBRL(capitalGains.totals.totalDarfYear)})`
        : 'Não identificado',
      triggered: capitalGains.totals.hasAnyTaxableOperation,
      detail:
        'Qualquer ganho líquido tributável em FIIs, ações acima de R$ 20k/mês ou cripto acima de R$ 35k/mês obriga a declaração.',
    },
    {
      id: 'patrimony_cost',
      label: `Custo patrimonial em 31/12/${bens.year} (nesta carteira)`,
      thresholdLabel: '> R$ 800.000,00',
      currentValueLabel: formatBRL(bens.totalSituationCurrentYear),
      triggered: bens.totalSituationCurrentYear.gt(assetsLimit),
      detail:
        'Lembre-se de somar imóveis, veículos, contas e demais bens fora desta carteira ao limite de R$ 800 mil.',
    },
    {
      id: 'exempt_exclusive_income',
      label: 'Rendimentos isentos + tributação exclusiva (carteira)',
      thresholdLabel: '> R$ 200.000,00',
      currentValueLabel: formatBRL(combinedExemptExclusive),
      triggered: combinedExemptExclusive.gt(exemptExclusiveLimit),
      detail:
        'Inclui dividendos, rendimentos de FIIs, JCP e vendas isentas. Somar demais fontes fora do app.',
    },
    ...(hasForeignAssets
      ? [
          {
            id: 'foreign_assets',
            label: 'Ativos ou cripto em corretora no exterior (Lei 14.754/2023)',
            thresholdLabel: 'Apuração anual na DAA (15%)',
            currentValueLabel: 'Presente na carteira',
            triggered: true,
            detail:
              'Ativos custodiados no exterior devem ser informados em Bens e Direitos no Exterior e ganhos apurados na DAA.',
          },
        ]
      : []),
  ];
}
