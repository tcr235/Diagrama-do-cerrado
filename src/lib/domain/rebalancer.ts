import Decimal from 'decimal.js';
import { ASSET_CLASS_META, type AssetClassType } from './types';

export interface RebalanceClassTargetInput {
  classType: AssetClassType;
  targetPercentage: Decimal.Value; // 0..100
}

export interface RebalanceAssetInput {
  id: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  currentValue: Decimal.Value;
  currentPrice: Decimal.Value;
  score: number;
}

export interface ClassAllocationPlan {
  classType: AssetClassType;
  label: string;
  targetPercentage: Decimal;
  currentValue: Decimal;
  currentPercentage: Decimal;
  idealValueAfterContribution: Decimal;
  deficit: Decimal;
  allocatedBudget: Decimal;
  projectedValue: Decimal;
  projectedPercentage: Decimal;
}

export interface AssetPurchaseSuggestion {
  assetId: string;
  ticker: string;
  name: string;
  classType: AssetClassType;
  score: number;
  targetWeightInClassPct: Decimal;
  currentValue: Decimal;
  idealValueInClass: Decimal;
  deficit: Decimal;
  suggestedAmount: Decimal;
  currentPrice: Decimal;
  /** Integer shares for Ações and FIIs; null for Renda Fixa / Cripto / Internacional */
  suggestedQuantity: Decimal | null;
  /** Estimated crypto quantity with 8 decimals if applicable */
  estimatedCryptoQuantity: Decimal | null;
  /** Actual R$ spent (suggestedQuantity * currentPrice for integer share classes, else suggestedAmount) */
  actualPurchaseValue: Decimal;
  /** Leftover cash from integer rounding ("troco") */
  leftoverChange: Decimal;
  note?: string;
}

export interface RebalanceSimulationResult {
  contributionAmount: Decimal;
  currentTotalValue: Decimal;
  projectedTotalValue: Decimal;
  totalAllocatedToOrders: Decimal;
  totalLeftoverChange: Decimal;
  classPlans: ClassAllocationPlan[];
  suggestions: AssetPurchaseSuggestion[];
}

/**
 * Buy-Only Portfolio Rebalancing Engine ("Diagrama do Cerrado").
 * - Never suggests selling assets.
 * - Emergency Reserve MUST NOT be included in inputs.
 * - Step 1: Computes projected total (currentTotal + contribution).
 * - Step 2: Allocates contribution across under-allocated Asset Classes proportionally to deficit.
 *           Over-allocated classes receive R$ 0.00.
 * - Step 3: Within each class, computes ideal asset weight = score / sum(scores in class).
 *           Allocates class budget prioritizing under-allocated assets proportionally to deficit.
 * - Step 4: Converts Ações and FIIs into integer share counts using floor() and tracks leftover change ("troco").
 *           Keeps Renda Fixa / Cripto / Internacional as monetary R$ suggestions.
 */
export function simulateContribution(params: {
  contributionAmount: Decimal.Value;
  classTargets: RebalanceClassTargetInput[];
  assets: RebalanceAssetInput[];
}): RebalanceSimulationResult {
  const contribution = Decimal.max(0, new Decimal(params.contributionAmount || 0));

  const currentTotalValue = params.assets.reduce(
    (acc, a) => acc.plus(new Decimal(a.currentValue || 0)),
    new Decimal(0)
  );
  const projectedTotalValue = currentTotalValue.plus(contribution);

  // Build current value per class
  const classCurrentMap = new Map<AssetClassType, Decimal>();
  for (const target of params.classTargets) {
    classCurrentMap.set(target.classType, new Decimal(0));
  }
  for (const asset of params.assets) {
    const prev = classCurrentMap.get(asset.classType) ?? new Decimal(0);
    classCurrentMap.set(asset.classType, prev.plus(new Decimal(asset.currentValue || 0)));
  }

  // Step 2: Compute class deficits
  const classDrafts = params.classTargets.map((t) => {
    const targetPct = new Decimal(t.targetPercentage || 0);
    const currentValue = classCurrentMap.get(t.classType) ?? new Decimal(0);
    const currentPercentage = currentTotalValue.gt(0)
      ? currentValue.div(currentTotalValue).mul(100)
      : new Decimal(0);
    const idealValueAfterContribution = projectedTotalValue.mul(targetPct).div(100);
    const deficit = Decimal.max(0, idealValueAfterContribution.minus(currentValue));
    return {
      classType: t.classType,
      targetPct,
      currentValue,
      currentPercentage,
      idealValueAfterContribution,
      deficit,
    };
  });

  // Only allocate budget to classes that actually have assets with score > 0?
  // Wait: show class budget truthfully per target, and if a class has no assets, still reflect its plan!
  const totalClassDeficit = classDrafts.reduce(
    (acc, item) => acc.plus(item.deficit),
    new Decimal(0)
  );
  const totalTargetPct = classDrafts.reduce(
    (acc, item) => acc.plus(item.targetPct),
    new Decimal(0)
  );

  const classPlans: ClassAllocationPlan[] = classDrafts.map((item) => {
    let allocatedBudget = new Decimal(0);
    if (contribution.gt(0)) {
      if (totalClassDeficit.gt(0)) {
        allocatedBudget = contribution.mul(item.deficit).div(totalClassDeficit);
      } else if (totalTargetPct.gt(0)) {
        allocatedBudget = contribution.mul(item.targetPct).div(totalTargetPct);
      }
    }

    const projectedValue = item.currentValue.plus(allocatedBudget);
    const projectedPercentage = projectedTotalValue.gt(0)
      ? projectedValue.div(projectedTotalValue).mul(100)
      : new Decimal(0);

    return {
      classType: item.classType,
      label: ASSET_CLASS_META[item.classType].label,
      targetPercentage: item.targetPct,
      currentValue: item.currentValue,
      currentPercentage: item.currentPercentage,
      idealValueAfterContribution: item.idealValueAfterContribution,
      deficit: item.deficit,
      allocatedBudget,
      projectedValue,
      projectedPercentage,
    };
  });

  // Step 3 & 4: Allocate within each class by asset score
  const suggestions: AssetPurchaseSuggestion[] = [];
  let totalAllocatedToOrders = new Decimal(0);
  let totalLeftoverChange = new Decimal(0);

  for (const plan of classPlans) {
    if (plan.allocatedBudget.lte(0)) continue;

    const classAssets = params.assets.filter((a) => a.classType === plan.classType);
    const eligibleAssets = classAssets.filter((a) => a.score > 0);

    if (eligibleAssets.length === 0) {
      // No eligible assets in this class; budget remains unallocated (leftover)
      totalLeftoverChange = totalLeftoverChange.plus(plan.allocatedBudget);
      continue;
    }

    const totalScore = eligibleAssets.reduce(
      (acc, a) => acc.plus(a.score),
      new Decimal(0)
    );

    const eligibleCurrentTotal = eligibleAssets.reduce(
      (acc, a) => acc.plus(new Decimal(a.currentValue || 0)),
      new Decimal(0)
    );
    const projectedClassEligibleTotal = eligibleCurrentTotal.plus(plan.allocatedBudget);

    const assetDrafts = eligibleAssets.map((a) => {
      const currentVal = new Decimal(a.currentValue || 0);
      const weight = new Decimal(a.score).div(totalScore);
      const idealValueInClass = projectedClassEligibleTotal.mul(weight);
      const deficit = Decimal.max(0, idealValueInClass.minus(currentVal));
      return {
        asset: a,
        currentVal,
        weight,
        idealValueInClass,
        deficit,
      };
    });

    const totalAssetDeficit = assetDrafts.reduce(
      (acc, d) => acc.plus(d.deficit),
      new Decimal(0)
    );

    const meta = ASSET_CLASS_META[plan.classType];

    for (const draft of assetDrafts) {
      const suggestedAmount = totalAssetDeficit.gt(0)
        ? plan.allocatedBudget.mul(draft.deficit).div(totalAssetDeficit)
        : plan.allocatedBudget.mul(draft.weight);

      if (suggestedAmount.lt('0.01')) {
        totalLeftoverChange = totalLeftoverChange.plus(suggestedAmount);
        continue;
      }

      const price = new Decimal(draft.asset.currentPrice || 0);
      let suggestedQuantity: Decimal | null = null;
      let estimatedCryptoQuantity: Decimal | null = null;
      let actualPurchaseValue = suggestedAmount.toDecimalPlaces(2, Decimal.ROUND_DOWN);
      let leftoverChange = suggestedAmount.minus(actualPurchaseValue);
      let note: string | undefined;

      if (meta.integerSharesOnly) {
        if (price.gt(0)) {
          suggestedQuantity = suggestedAmount.div(price).floor();
          actualPurchaseValue = suggestedQuantity.mul(price).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          leftoverChange = Decimal.max(0, suggestedAmount.minus(actualPurchaseValue));
          if (suggestedQuantity.eq(0)) {
            note = `Valor sugerido menor que 1 cota (${price.toFixed(2)}). Acumular no troco.`;
          }
        } else {
          suggestedQuantity = new Decimal(0);
          actualPurchaseValue = new Decimal(0);
          leftoverChange = suggestedAmount;
          note = 'Cotação indisponível — informe o preço manual para calcular cotas.';
        }
      } else if (plan.classType === 'CRIPTO' && price.gt(0)) {
        estimatedCryptoQuantity = actualPurchaseValue.div(price).toDecimalPlaces(8, Decimal.ROUND_DOWN);
      }

      totalAllocatedToOrders = totalAllocatedToOrders.plus(actualPurchaseValue);
      totalLeftoverChange = totalLeftoverChange.plus(leftoverChange);

      suggestions.push({
        assetId: draft.asset.id,
        ticker: draft.asset.ticker,
        name: draft.asset.name,
        classType: plan.classType,
        score: draft.asset.score,
        targetWeightInClassPct: draft.weight.mul(100),
        currentValue: draft.currentVal,
        idealValueInClass: draft.idealValueInClass,
        deficit: draft.deficit,
        suggestedAmount,
        currentPrice: price,
        suggestedQuantity,
        estimatedCryptoQuantity,
        actualPurchaseValue,
        leftoverChange,
        note,
      });
    }
  }

  // Ensure exact cent conservation even if targets sum to 0% or rounding dust occurred
  const totalBudgetAllocatedAcrossClasses = classPlans.reduce(
    (acc, p) => acc.plus(p.allocatedBudget),
    new Decimal(0)
  );
  if (contribution.gt(totalBudgetAllocatedAcrossClasses)) {
    totalLeftoverChange = totalLeftoverChange.plus(
      contribution.minus(totalBudgetAllocatedAcrossClasses)
    );
  }
  totalAllocatedToOrders = totalAllocatedToOrders.toDecimalPlaces(2);
  totalLeftoverChange = contribution.minus(totalAllocatedToOrders).toDecimalPlaces(2);

  // Sort suggestions by largest actual purchase value (then suggestedAmount) descending
  suggestions.sort((a, b) => {
    const diff = b.actualPurchaseValue.minus(a.actualPurchaseValue);
    if (!diff.eq(0)) return diff.gt(0) ? 1 : -1;
    return b.suggestedAmount.minus(a.suggestedAmount).gt(0) ? 1 : -1;
  });

  return {
    contributionAmount: contribution,
    currentTotalValue,
    projectedTotalValue,
    totalAllocatedToOrders,
    totalLeftoverChange,
    classPlans,
    suggestions,
  };
}
