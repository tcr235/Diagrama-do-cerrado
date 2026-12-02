import Decimal from 'decimal.js';
import { prisma } from './prisma';
import { calculateLedgerPosition } from './domain/ledger';
import { estimateFixedIncomeReturn } from './domain/fixed-income';
import {
  normalizeTicker,
  resolveAssetEffectivePrice,
  resolveDividendYield,
} from './domain/market-utils';
import { fetchMarketQuotesBatch } from './market-data';
import {
  ASSET_CLASS_LIST,
  ASSET_CLASS_META,
  parseFixedIncomeDetails,
  type AssetClassType,
  type EnrichedAssetDTO,
  type PortfolioDashboardDTO,
} from './domain/types';

export async function getOrCreateSystemSettings() {
  return prisma.systemSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      cdiRateAnnual: '0.1325',
      ipcaRateAnnual: '0.045',
      useRealIpcaForIncome: false,
    },
  });
}

export async function getPortfolioDashboard(
  portfolioId: string,
  options?: { forceRefreshQuotes?: boolean; skipExternalFetch?: boolean }
): Promise<PortfolioDashboardDTO | null> {
  const [portfolio, settings, criteriaCounts] = await Promise.all([
    prisma.portfolio.findUnique({
      where: { id: portfolioId },
      include: {
        targets: true,
        assets: {
          include: {
            transactions: {
              orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
            },
            answers: true,
          },
          orderBy: [{ classType: 'asc' }, { ticker: 'asc' }],
        },
      },
    }),
    getOrCreateSystemSettings(),
    prisma.criterion.groupBy({
      by: ['classType'],
      where: { active: true },
      _count: { id: true },
    }),
  ]);

  if (!portfolio) return null;

  const maxScoreByClass = new Map<string, number>();
  for (const row of criteriaCounts) {
    maxScoreByClass.set(row.classType, row._count.id);
  }

  const macroRates = {
    cdiRateAnnual: new Decimal(settings.cdiRateAnnual.toString()),
    ipcaRateAnnual: new Decimal(settings.ipcaRateAnnual.toString()),
    useRealIpcaForIncome: settings.useRealIpcaForIncome,
  };

  // Pre-compute ledger positions for each asset
  const ledgerByAssetId = new Map<
    string,
    {
      position: ReturnType<typeof calculateLedgerPosition>;
      lastUnitPrice: Decimal | null;
    }
  >();

  for (const asset of portfolio.assets) {
    const position = calculateLedgerPosition(
      asset.transactions.map((t) => ({
        type: t.type,
        date: t.date,
        quantity: t.quantity.toString(),
        unitPrice: t.unitPrice.toString(),
        fees: t.fees.toString(),
        createdAt: t.createdAt,
      }))
    );

    const lastBuyOrSell = [...asset.transactions]
      .reverse()
      .find((t) => (t.type === 'BUY' || t.type === 'SELL') && Number(t.unitPrice) > 0);

    ledgerByAssetId.set(asset.id, {
      position,
      lastUnitPrice: lastBuyOrSell ? new Decimal(lastBuyOrSell.unitPrice.toString()) : null,
    });
  }

  // Fetch market quotes in batch (for non-RF assets)
  const quoteRequests = portfolio.assets
    .filter((a) => a.classType !== 'RENDA_FIXA')
    .map((a) => {
      const ledgerInfo = ledgerByAssetId.get(a.id);
      return {
        ticker: a.ticker,
        classType: a.classType as AssetClassType,
        manualPrice: a.manualPrice ? a.manualPrice.toString() : null,
        lastLedgerUnitPrice: ledgerInfo?.lastUnitPrice?.toString() ?? null,
      };
    });

  const quotesMap = await fetchMarketQuotesBatch(quoteRequests, {
    forceRefresh: options?.forceRefreshQuotes,
    skipExternalFetch: options?.skipExternalFetch,
  });

  // Target percentage map
  const targetPctMap = new Map<AssetClassType, Decimal>();
  for (const cls of ASSET_CLASS_LIST) {
    targetPctMap.set(cls, new Decimal(0));
  }
  for (const t of portfolio.targets) {
    targetPctMap.set(t.classType as AssetClassType, new Decimal(t.targetPercentage.toString()));
  }

  // Score sum per class
  const scoreSumByClass = new Map<AssetClassType, Decimal>();
  for (const asset of portfolio.assets) {
    const cls = asset.classType as AssetClassType;
    const prev = scoreSumByClass.get(cls) ?? new Decimal(0);
    scoreSumByClass.set(cls, prev.plus(Math.max(0, asset.score)));
  }

  let totalInvested = new Decimal(0);
  let totalMarketValue = new Decimal(0);
  let totalEstimatedMonthlyIncome = new Decimal(0);
  let assetsMissingDYCount = 0;
  let lastQuoteSyncAtMs: number | null = null;

  // First pass: calculate asset values and incomes
  const intermediateAssets = portfolio.assets.map((asset) => {
    const cls = asset.classType as AssetClassType;
    const ledgerInfo = ledgerByAssetId.get(asset.id)!;
    const { quantity, averagePrice, totalInvested: assetInvested, firstBuyDate } =
      ledgerInfo.position;
    const fixedIncomeDetails = parseFixedIncomeDetails(asset.fixedIncomeDetails);

    let currentPrice = new Decimal(0);
    let currentValue = new Decimal(0);
    let quoteSource = 'MANUAL';
    let quoteIsStale = false;
    let quoteUpdatedAt: Date | null = null;
    let autoPrice: Decimal | null = null;
    let autoDY: Decimal | null = null;
    let autoQuoteSource: string | null = null;
    let effectiveDY: Decimal | null = null;
    let dySource: EnrichedAssetDTO['dySource'] = 'UNAVAILABLE';
    let estimatedMonthlyIncome = new Decimal(0);

    if (cls === 'RENDA_FIXA') {
      // Fixed income uses updated currentValue from fixedIncomeDetails or totalInvested
      currentValue =
        fixedIncomeDetails?.currentValue !== undefined && fixedIncomeDetails.currentValue > 0
          ? new Decimal(fixedIncomeDetails.currentValue)
          : assetInvested;
      currentPrice = quantity.gt(0) ? currentValue.div(quantity) : currentValue;
      quoteSource = 'FIXED_INCOME';

      const fiEstimate = estimateFixedIncomeReturn({
        details: fixedIncomeDetails,
        currentValue,
        isTaxExempt: asset.isTaxExempt,
        macroRates,
        fallbackApplicationDate: firstBuyDate,
      });

      effectiveDY = fiEstimate.netAnnualRate;
      dySource = 'FIXED_INCOME';
      estimatedMonthlyIncome = fiEstimate.estimatedMonthlyIncome;
    } else {
      const normTicker = normalizeTicker(asset.ticker, cls).ticker;
      const quote = quotesMap.get(`${cls}:${normTicker}`);

      if (quote && quote.price.gt(0) && quote.source !== 'MANUAL' && quote.source !== 'LEDGER_FALLBACK') {
        autoPrice = quote.price;
        autoDY = quote.dividendYield12m;
        autoQuoteSource = quote.source;
      }

      // Priority for currentPrice:
      // 1. Explicit asset.manualPrice override (takes absolute priority; clearing restores API)
      // 2. Market quote (Yahoo / CoinGecko / Brapi / Cache)
      // 3. Last ledger unitPrice fallback
      const resolvedPrice = resolveAssetEffectivePrice({
        manualPrice: asset.manualPrice ? asset.manualPrice.toString() : null,
        marketQuote: quote
          ? {
              price: quote.price,
              source: quote.source,
              isStale: quote.isStale,
            }
          : null,
        lastLedgerUnitPrice: ledgerInfo.lastUnitPrice,
      });
      currentPrice = resolvedPrice.price;
      quoteSource = resolvedPrice.source;
      quoteIsStale = resolvedPrice.isStale;
      quoteUpdatedAt = quote?.updatedAt ?? null;

      if (
        quoteUpdatedAt &&
        (lastQuoteSyncAtMs === null || quoteUpdatedAt.getTime() > lastQuoteSyncAtMs)
      ) {
        lastQuoteSyncAtMs = quoteUpdatedAt.getTime();
      }

      currentValue = quantity.mul(currentPrice);

      // Dividend Yield resolution (priority: manualDY > market DY 12m > null)
      if (cls === 'ACOES_NACIONAIS' || cls === 'FIIS' || cls === 'INTERNACIONAL') {
        const resolved = resolveDividendYield({
          manualDY: asset.manualDY ? asset.manualDY.toString() : null,
          providerDY: quote?.dividendYield12m ?? null,
        });
        effectiveDY = resolved.value;
        dySource = resolved.source;

        if (effectiveDY !== null) {
          estimatedMonthlyIncome = currentValue.mul(effectiveDY).div(12);
        } else if (
          (cls === 'ACOES_NACIONAIS' || cls === 'FIIS') &&
          currentValue.gt(0)
        ) {
          assetsMissingDYCount += 1;
        }
      } else {
        // CRIPTO does not pay traditional dividends
        effectiveDY = null;
        dySource = 'UNAVAILABLE';
      }
    }

    totalInvested = totalInvested.plus(assetInvested);
    totalMarketValue = totalMarketValue.plus(currentValue);
    totalEstimatedMonthlyIncome = totalEstimatedMonthlyIncome.plus(estimatedMonthlyIncome);

    const maxScore = asset.useManualScore
      ? 10
      : (maxScoreByClass.get(cls) ?? 10);

    return {
      asset,
      cls,
      fixedIncomeDetails,
      quantity,
      averagePrice,
      assetInvested,
      currentPrice,
      currentValue,
      autoPrice,
      autoDY,
      autoQuoteSource,
      effectiveDY,
      dySource,
      estimatedMonthlyIncome,
      quoteSource,
      quoteIsStale,
      quoteUpdatedAt,
      maxScore,
    };
  });

  // Second pass: weights & class breakdown
  const classValuesMap = new Map<AssetClassType, Decimal>();
  const classCountsMap = new Map<AssetClassType, number>();
  const classIncomeMap = new Map<AssetClassType, Decimal>();

  for (const cls of ASSET_CLASS_LIST) {
    classValuesMap.set(cls, new Decimal(0));
    classCountsMap.set(cls, 0);
    classIncomeMap.set(cls, new Decimal(0));
  }

  const enrichedAssets: EnrichedAssetDTO[] = intermediateAssets.map((item) => {
    const classTargetPct = targetPctMap.get(item.cls) ?? new Decimal(0);
    const classScoreSum = scoreSumByClass.get(item.cls) ?? new Decimal(0);

    const targetWeightInClassPct =
      classScoreSum.gt(0) && item.asset.score > 0
        ? new Decimal(item.asset.score).div(classScoreSum).mul(100)
        : new Decimal(0);

    const targetWeightPortfolioPct = classTargetPct.mul(targetWeightInClassPct).div(100);
    const currentWeightPortfolioPct = totalMarketValue.gt(0)
      ? item.currentValue.div(totalMarketValue).mul(100)
      : new Decimal(0);

    const gainValue = item.currentValue.minus(item.assetInvested);
    const returnPct = item.assetInvested.gt(0)
      ? gainValue.div(item.assetInvested).mul(100)
      : new Decimal(0);

    classValuesMap.set(
      item.cls,
      (classValuesMap.get(item.cls) ?? new Decimal(0)).plus(item.currentValue)
    );
    classCountsMap.set(item.cls, (classCountsMap.get(item.cls) ?? 0) + 1);
    classIncomeMap.set(
      item.cls,
      (classIncomeMap.get(item.cls) ?? new Decimal(0)).plus(item.estimatedMonthlyIncome)
    );

    return {
      id: item.asset.id,
      portfolioId: item.asset.portfolioId,
      classType: item.cls,
      ticker: item.asset.ticker,
      name: item.asset.name,
      cnpj: item.asset.cnpj,
      broker: item.asset.broker,
      isTaxExempt: item.asset.isTaxExempt,
      isForeignExchange: item.asset.isForeignExchange,
      fixedIncomeDetails: item.fixedIncomeDetails,
      score: item.asset.score,
      maxScore: item.maxScore,
      useManualScore: item.asset.useManualScore,
      quantity: item.quantity.toString(),
      averagePrice: item.averagePrice.toDecimalPlaces(4).toNumber(),
      totalInvested: item.assetInvested.toDecimalPlaces(2).toNumber(),
      currentPrice: item.currentPrice.toDecimalPlaces(4).toNumber(),
      currentValue: item.currentValue.toDecimalPlaces(2).toNumber(),
      gainValue: gainValue.toDecimalPlaces(2).toNumber(),
      returnPct: returnPct.toDecimalPlaces(2).toNumber(),
      currentWeightPortfolioPct: currentWeightPortfolioPct.toDecimalPlaces(2).toNumber(),
      targetWeightPortfolioPct: targetWeightPortfolioPct.toDecimalPlaces(2).toNumber(),
      targetWeightInClassPct: targetWeightInClassPct.toDecimalPlaces(2).toNumber(),
      manualPrice: item.asset.manualPrice ? Number(item.asset.manualPrice) : null,
      manualDY: item.asset.manualDY ? Number(item.asset.manualDY) : null,
      autoPrice: item.autoPrice ? item.autoPrice.toDecimalPlaces(4).toNumber() : null,
      autoDY: item.autoDY ? item.autoDY.toDecimalPlaces(6).toNumber() : null,
      autoQuoteSource: item.autoQuoteSource,
      effectiveDY: item.effectiveDY ? item.effectiveDY.toDecimalPlaces(6).toNumber() : null,
      dySource: item.dySource,
      estimatedMonthlyIncome: item.estimatedMonthlyIncome.toDecimalPlaces(2).toNumber(),
      quoteSource: item.quoteSource,
      quoteIsStale: item.quoteIsStale,
      quoteUpdatedAt: item.quoteUpdatedAt ? item.quoteUpdatedAt.toISOString() : null,
      transactionsCount: item.asset.transactions.length,
    };
  });

  const classBreakdown = ASSET_CLASS_LIST.map((cls) => {
    const meta = ASSET_CLASS_META[cls];
    const targetPct = targetPctMap.get(cls) ?? new Decimal(0);
    const curVal = classValuesMap.get(cls) ?? new Decimal(0);
    const curPct = totalMarketValue.gt(0)
      ? curVal.div(totalMarketValue).mul(100)
      : new Decimal(0);
    const diffPct = curPct.minus(targetPct);
    const monthlyInc = classIncomeMap.get(cls) ?? new Decimal(0);

    return {
      classType: cls,
      label: meta.label,
      color: meta.color,
      targetPercentage: targetPct.toDecimalPlaces(2).toNumber(),
      currentPercentage: curPct.toDecimalPlaces(2).toNumber(),
      currentValue: curVal.toDecimalPlaces(2).toNumber(),
      diffPercentage: diffPct.toDecimalPlaces(2).toNumber(),
      assetCount: classCountsMap.get(cls) ?? 0,
      estimatedMonthlyIncome: monthlyInc.toDecimalPlaces(2).toNumber(),
    };
  });

  const totalGain = totalMarketValue.minus(totalInvested);
  const totalReturnPct = totalInvested.gt(0)
    ? totalGain.div(totalInvested).mul(100)
    : new Decimal(0);

  const emergencyReserve = new Decimal(portfolio.emergencyReserveBalance.toString());
  const targetMonthlyIncome = new Decimal(portfolio.targetMonthlyIncome.toString());
  const incomeGoalProgressPct = targetMonthlyIncome.gt(0)
    ? totalEstimatedMonthlyIncome.div(targetMonthlyIncome).mul(100)
    : new Decimal(0);

  return {
    portfolio: {
      id: portfolio.id,
      name: portfolio.name,
      description: portfolio.description,
      targetMonthlyIncome: targetMonthlyIncome.toDecimalPlaces(2).toNumber(),
      emergencyReserveBalance: emergencyReserve.toDecimalPlaces(2).toNumber(),
    },
    settings: {
      cdiRateAnnual: macroRates.cdiRateAnnual.toNumber(),
      ipcaRateAnnual: macroRates.ipcaRateAnnual.toNumber(),
      useRealIpcaForIncome: macroRates.useRealIpcaForIncome,
    },
    summary: {
      totalInvested: totalInvested.toDecimalPlaces(2).toNumber(),
      totalMarketValue: totalMarketValue.toDecimalPlaces(2).toNumber(),
      totalGain: totalGain.toDecimalPlaces(2).toNumber(),
      totalReturnPct: totalReturnPct.toDecimalPlaces(2).toNumber(),
      emergencyReserveBalance: emergencyReserve.toDecimalPlaces(2).toNumber(),
      totalPatrimonyWithReserve: totalMarketValue.plus(emergencyReserve).toDecimalPlaces(2).toNumber(),
      estimatedMonthlyIncome: totalEstimatedMonthlyIncome.toDecimalPlaces(2).toNumber(),
      estimatedAnnualIncome: totalEstimatedMonthlyIncome.mul(12).toDecimalPlaces(2).toNumber(),
      incomeGoalProgressPct: incomeGoalProgressPct.toDecimalPlaces(2).toNumber(),
      assetsMissingDYCount,
    },
    classBreakdown,
    assets: enrichedAssets,
    lastQuoteSyncAt:
      lastQuoteSyncAtMs !== null ? new Date(lastQuoteSyncAtMs).toISOString() : null,
  };
}
