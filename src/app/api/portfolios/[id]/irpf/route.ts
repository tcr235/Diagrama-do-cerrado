import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  calculateAnnualIncomeSummary,
  calculateBensEDireitos,
  calculateMonthlyCapitalGains,
  calculateObligationTriggers,
  type IrpfAssetInput,
  type IrpfDividendInput,
  type MonthlyCategoryResult,
} from '@/domain/irpf';
import { toBrazilCalendarDateKey, type AssetClassType } from '@/lib/domain/types';

export const dynamic = 'force-dynamic';

function serializeMonthlyRow(row: MonthlyCategoryResult) {
  return {
    month: row.month,
    year: row.year,
    category: row.category,
    grossSalesVolume: row.grossSalesVolume.toNumber(),
    netResult: row.netResult.toNumber(),
    exemptProfit: row.exemptProfit.toNumber(),
    lossCompensated: row.lossCompensated.toNumber(),
    remainingLossBalance: row.remainingLossBalance.toNumber(),
    taxableProfit: row.taxableProfit.toNumber(),
    taxRate: row.taxRate.toNumber(),
    grossTax: row.grossTax.toNumber(),
    irrfDeducted: row.irrfDeducted.toNumber(),
    monthDarfComputed: row.monthDarfComputed.toNumber(),
    accumulatedDarfCarryIn: row.accumulatedDarfCarryIn.toNumber(),
    darfPayable: row.darfPayable.toNumber(),
    accumulatedDarfCarryOut: row.accumulatedDarfCarryOut.toNumber(),
    darfCode: row.darfCode,
    dueDate: row.dueDate,
    dueDateIso: row.dueDateIso,
    status: row.status,
    sales: row.sales.map((s) => ({
      transactionId: s.transactionId,
      date: s.date,
      assetId: s.assetId,
      ticker: s.ticker,
      name: s.name,
      classType: s.classType,
      isForeignExchange: s.isForeignExchange,
      quantity: s.quantity.toString(),
      unitPrice: s.unitPrice.toDecimalPlaces(4).toNumber(),
      averagePriceAtSale: s.averagePriceAtSale.toDecimalPlaces(4).toNumber(),
      grossProceeds: s.grossProceeds.toDecimalPlaces(2).toNumber(),
      fees: s.fees.toDecimalPlaces(2).toNumber(),
      irrf: s.irrf.toDecimalPlaces(2).toNumber(),
      costBasis: s.costBasis.toDecimalPlaces(2).toNumber(),
      netResult: s.netResult.toDecimalPlaces(2).toNumber(),
    })),
  };
}

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { searchParams } = new URL(request.url);
    const currentCalendarYear = new Date().getFullYear();
    const yearParam = Number(searchParams.get('year'));
    const year =
      Number.isInteger(yearParam) && yearParam >= 2000 && yearParam <= 2100
        ? yearParam
        : currentCalendarYear;

    const portfolio = await prisma.portfolio.findUnique({
      where: { id: context.params.id },
      include: {
        assets: {
          include: {
            transactions: {
              orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
            },
            dividends: {
              orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
            },
          },
          orderBy: [{ classType: 'asc' }, { ticker: 'asc' }],
        },
        taxLossCarryovers: {
          where: { year },
        },
      },
    });

    if (!portfolio) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    // Collect available years from portfolio data + default recent years (Brazilian calendar)
    const yearSet = new Set<number>([currentCalendarYear, currentCalendarYear - 1, year]);
    for (const asset of portfolio.assets) {
      for (const tx of asset.transactions) {
        const key = toBrazilCalendarDateKey(tx.date);
        if (key) yearSet.add(Number(key.slice(0, 4)));
      }
      for (const div of asset.dividends) {
        const key = toBrazilCalendarDateKey(div.paymentDate);
        if (key) yearSet.add(Number(key.slice(0, 4)));
      }
    }
    const availableYears = Array.from(yearSet).sort((a, b) => b - a);

    const irpfAssets: IrpfAssetInput[] = portfolio.assets.map((a) => ({
      id: a.id,
      ticker: a.ticker,
      name: a.name,
      classType: a.classType as AssetClassType,
      cnpj: a.cnpj,
      broker: a.broker,
      isTaxExempt: a.isTaxExempt,
      isForeignExchange: a.isForeignExchange,
      fixedIncomeDetails: a.fixedIncomeDetails,
      transactions: a.transactions.map((t) => ({
        id: t.id,
        assetId: t.assetId,
        type: t.type,
        date: t.date,
        quantity: t.quantity.toString(),
        unitPrice: t.unitPrice.toString(),
        fees: t.fees.toString(),
        irrf: t.irrf.toString(),
        notes: t.notes,
        createdAt: t.createdAt,
      })),
    }));

    const irpfDividends: IrpfDividendInput[] = portfolio.assets.flatMap((a) =>
      a.dividends.map((d) => ({
        id: d.id,
        assetId: d.assetId,
        paymentDate: d.paymentDate,
        type: d.type,
        netAmount: d.netAmount.toString(),
        notes: d.notes,
      }))
    );

    const acoesCarryRow = portfolio.taxLossCarryovers.find(
      (c) => c.category === 'ACOES_SWING'
    );
    const fiisCarryRow = portfolio.taxLossCarryovers.find(
      (c) => c.category === 'FIIS'
    );

    const bens = calculateBensEDireitos(irpfAssets, year);
    const capitalGains = calculateMonthlyCapitalGains(irpfAssets, year, {
      ACOES_SWING: acoesCarryRow ? acoesCarryRow.initialLossBalance.toString() : '0',
      FIIS: fiisCarryRow ? fiisCarryRow.initialLossBalance.toString() : '0',
    });
    const incomeSummary = calculateAnnualIncomeSummary(
      irpfAssets,
      irpfDividends,
      capitalGains,
      year
    );
    const obligationTriggers = calculateObligationTriggers(
      bens,
      capitalGains,
      incomeSummary
    );

    return NextResponse.json({
      portfolio: {
        id: portfolio.id,
        name: portfolio.name,
      },
      year,
      prevYear: year - 1,
      availableYears,
      bensEDireitos: {
        year: bens.year,
        prevYear: bens.prevYear,
        totalSituationPrevYear: bens.totalSituationPrevYear.toNumber(),
        totalSituationCurrentYear: bens.totalSituationCurrentYear.toNumber(),
        assetsMissingCnpjCount: bens.assetsMissingCnpjCount,
        items: bens.items.map((item) => ({
          assetId: item.assetId,
          ticker: item.ticker,
          name: item.name,
          classType: item.classType,
          cnpj: item.cnpj,
          broker: item.broker,
          isTaxExempt: item.isTaxExempt,
          isForeignExchange: item.isForeignExchange,
          rfb: item.rfb,
          quantityPrevYear: item.quantityPrevYear.toString(),
          averagePricePrevYear: item.averagePricePrevYear.toDecimalPlaces(4).toNumber(),
          situationPrevYear: item.situationPrevYear.toNumber(),
          quantityCurrentYear: item.quantityCurrentYear.toString(),
          averagePriceCurrentYear: item.averagePriceCurrentYear.toDecimalPlaces(4).toNumber(),
          situationCurrentYear: item.situationCurrentYear.toNumber(),
          isClosedOut: item.isClosedOut,
          discriminationText: item.discriminationText,
        })),
      },
      capitalGains: {
        year: capitalGains.year,
        initialCarryoverAcoes: capitalGains.initialCarryoverAcoes.toNumber(),
        initialCarryoverFiis: capitalGains.initialCarryoverFiis.toNumber(),
        endingLossAcoes: capitalGains.endingLossAcoes.toNumber(),
        endingLossFiis: capitalGains.endingLossFiis.toNumber(),
        acoes: capitalGains.acoes.map(serializeMonthlyRow),
        fiis: capitalGains.fiis.map(serializeMonthlyRow),
        criptoNacional: capitalGains.criptoNacional.map(serializeMonthlyRow),
        foreignCryptoAnnual: {
          grossSalesVolume: capitalGains.foreignCryptoAnnual.grossSalesVolume.toNumber(),
          netAnnualResult: capitalGains.foreignCryptoAnnual.netAnnualResult.toNumber(),
          estimatedAnnualTax15Pct:
            capitalGains.foreignCryptoAnnual.estimatedAnnualTax15Pct.toNumber(),
          sales: capitalGains.foreignCryptoAnnual.sales.map((s) => ({
            transactionId: s.transactionId,
            date: s.date,
            assetId: s.assetId,
            ticker: s.ticker,
            name: s.name,
            classType: s.classType,
            isForeignExchange: s.isForeignExchange,
            quantity: s.quantity.toString(),
            unitPrice: s.unitPrice.toDecimalPlaces(4).toNumber(),
            averagePriceAtSale: s.averagePriceAtSale.toDecimalPlaces(4).toNumber(),
            grossProceeds: s.grossProceeds.toDecimalPlaces(2).toNumber(),
            fees: s.fees.toDecimalPlaces(2).toNumber(),
            irrf: s.irrf.toDecimalPlaces(2).toNumber(),
            costBasis: s.costBasis.toDecimalPlaces(2).toNumber(),
            netResult: s.netResult.toDecimalPlaces(2).toNumber(),
          })),
        },
        totals: {
          totalB3GrossSalesYear: capitalGains.totals.totalB3GrossSalesYear.toNumber(),
          totalExemptProfitAcoes: capitalGains.totals.totalExemptProfitAcoes.toNumber(),
          totalExemptProfitCripto: capitalGains.totals.totalExemptProfitCripto.toNumber(),
          totalDarfAcoes: capitalGains.totals.totalDarfAcoes.toNumber(),
          totalDarfFiis: capitalGains.totals.totalDarfFiis.toNumber(),
          totalDarfCripto: capitalGains.totals.totalDarfCripto.toNumber(),
          totalDarfYear: capitalGains.totals.totalDarfYear.toNumber(),
          pendingDarfUnder10CarryOut:
            capitalGains.totals.pendingDarfUnder10CarryOut.toNumber(),
          hasAnyTaxableOperation: capitalGains.totals.hasAnyTaxableOperation,
        },
      },
      incomeSummary: {
        year: incomeSummary.year,
        totalExempt: incomeSummary.totalExempt.toNumber(),
        totalExclusive: incomeSummary.totalExclusive.toNumber(),
        exemptItems: incomeSummary.exemptItems.map((i) => ({
          ...i,
          totalAmount: i.totalAmount.toNumber(),
        })),
        exclusiveItems: incomeSummary.exclusiveItems.map((i) => ({
          ...i,
          totalAmount: i.totalAmount.toNumber(),
        })),
      },
      obligationTriggers,
    });
  } catch (error) {
    console.error('GET /api/portfolios/[id]/irpf error:', error);
    return NextResponse.json(
      { error: 'Não foi possível gerar o relatório auxiliar de IRPF.' },
      { status: 500 }
    );
  }
}
