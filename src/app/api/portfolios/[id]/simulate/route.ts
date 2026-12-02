import { NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { safeParseJson } from '@/lib/api-helpers';
import { getPortfolioDashboard } from '@/lib/portfolio-service';
import { simulateContribution } from '@/lib/domain/rebalancer';

const simulateSchema = z.object({
  contributionAmount: z.number().min(0),
  brokerBalance: z.number().min(0).default(0),
});

export async function POST(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = simulateSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Informe um valor de aporte válido.' },
        { status: 400 }
      );
    }

    const dashboard = await getPortfolioDashboard(context.params.id, {
      skipExternalFetch: true,
    });

    if (!dashboard) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    const totalAporte = new Decimal(parsed.data.contributionAmount).plus(
      new Decimal(parsed.data.brokerBalance)
    );

    const simulation = simulateContribution({
      contributionAmount: totalAporte,
      classTargets: dashboard.classBreakdown.map((c) => ({
        classType: c.classType,
        targetPercentage: c.targetPercentage,
      })),
      assets: dashboard.assets.map((a) => ({
        id: a.id,
        ticker: a.ticker,
        name: a.name,
        classType: a.classType,
        currentValue: a.currentValue,
        currentPrice: a.currentPrice,
        score: a.score,
      })),
    });

    return NextResponse.json({
      contributionAmount: simulation.contributionAmount.toDecimalPlaces(2).toNumber(),
      currentTotalValue: simulation.currentTotalValue.toDecimalPlaces(2).toNumber(),
      projectedTotalValue: simulation.projectedTotalValue.toDecimalPlaces(2).toNumber(),
      totalAllocatedToOrders: simulation.totalAllocatedToOrders.toDecimalPlaces(2).toNumber(),
      totalLeftoverChange: simulation.totalLeftoverChange.toDecimalPlaces(2).toNumber(),
      classPlans: simulation.classPlans.map((c) => ({
        classType: c.classType,
        label: c.label,
        targetPercentage: c.targetPercentage.toDecimalPlaces(2).toNumber(),
        currentValue: c.currentValue.toDecimalPlaces(2).toNumber(),
        currentPercentage: c.currentPercentage.toDecimalPlaces(2).toNumber(),
        idealValueAfterContribution: c.idealValueAfterContribution
          .toDecimalPlaces(2)
          .toNumber(),
        deficit: c.deficit.toDecimalPlaces(2).toNumber(),
        allocatedBudget: c.allocatedBudget.toDecimalPlaces(2).toNumber(),
        projectedValue: c.projectedValue.toDecimalPlaces(2).toNumber(),
        projectedPercentage: c.projectedPercentage.toDecimalPlaces(2).toNumber(),
      })),
      suggestions: simulation.suggestions.map((s) => ({
        assetId: s.assetId,
        ticker: s.ticker,
        name: s.name,
        classType: s.classType,
        score: s.score,
        targetWeightInClassPct: s.targetWeightInClassPct.toDecimalPlaces(2).toNumber(),
        currentValue: s.currentValue.toDecimalPlaces(2).toNumber(),
        idealValueInClass: s.idealValueInClass.toDecimalPlaces(2).toNumber(),
        deficit: s.deficit.toDecimalPlaces(2).toNumber(),
        suggestedAmount: s.suggestedAmount.toDecimalPlaces(2).toNumber(),
        currentPrice: s.currentPrice.toDecimalPlaces(4).toNumber(),
        suggestedQuantity: s.suggestedQuantity ? s.suggestedQuantity.toNumber() : null,
        estimatedCryptoQuantity: s.estimatedCryptoQuantity
          ? s.estimatedCryptoQuantity.toFixed(8)
          : null,
        actualPurchaseValue: s.actualPurchaseValue.toDecimalPlaces(2).toNumber(),
        leftoverChange: s.leftoverChange.toDecimalPlaces(2).toNumber(),
        note: s.note ?? null,
      })),
    });
  } catch (error) {
    console.error('POST /api/portfolios/[id]/simulate error:', error);
    return NextResponse.json(
      { error: 'Erro ao simular rebalanceamento.' },
      { status: 500 }
    );
  }
}
