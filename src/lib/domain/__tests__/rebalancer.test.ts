import { describe, expect, it } from 'vitest';
import { simulateContribution } from '../rebalancer';

describe('Buy-Only Rebalancing Engine (simulateContribution)', () => {
  it('allocates R$ 0.00 to over-allocated classes and prioritizes under-allocated assets by score', () => {
    const result = simulateContribution({
      contributionAmount: '1000.00',
      classTargets: [
        { classType: 'ACOES_NACIONAIS', targetPercentage: '50' },
        { classType: 'FIIS', targetPercentage: '50' },
      ],
      assets: [
        // Ações currently R$ 8000 (80% > 50% target -> over-allocated!)
        {
          id: 'a1',
          ticker: 'BBAS3',
          name: 'Banco do Brasil',
          classType: 'ACOES_NACIONAIS',
          currentValue: '8000',
          currentPrice: '28',
          score: 10,
        },
        // FIIs currently R$ 2000 (20% < 50% target -> deficit!)
        {
          id: 'f1',
          ticker: 'BTLG11',
          name: 'BTG Log',
          classType: 'FIIS',
          currentValue: '1500',
          currentPrice: '100',
          score: 5,
        },
        {
          id: 'f2',
          ticker: 'HGLG11',
          name: 'Patria Log',
          classType: 'FIIS',
          currentValue: '500',
          currentPrice: '150',
          score: 5,
        },
      ],
    });

    const acoesPlan = result.classPlans.find((c) => c.classType === 'ACOES_NACIONAIS')!;
    const fiisPlan = result.classPlans.find((c) => c.classType === 'FIIS')!;

    expect(acoesPlan.allocatedBudget.toNumber()).toBe(0);
    expect(fiisPlan.allocatedBudget.toNumber()).toBe(1000);

    // Within FIIs: projected class total = 2000 + 1000 = 3000.
    // Both have score 5 -> ideal = 1500 each.
    // BTLG11 already has 1500 (deficit 0 -> gets R$ 0).
    // HGLG11 has 500 (deficit 1000 -> gets full R$ 1000).
    // At R$ 150/share: floor(1000 / 150) = 6 shares = R$ 900, leftover change = R$ 100.
    expect(result.suggestions).toHaveLength(1);
    const s = result.suggestions[0];
    expect(s.ticker).toBe('HGLG11');
    expect(s.suggestedQuantity?.toNumber()).toBe(6);
    expect(s.actualPurchaseValue.toNumber()).toBe(900);
    expect(s.leftoverChange.toNumber()).toBe(100);
    expect(result.totalAllocatedToOrders.toNumber()).toBe(900);
    expect(result.totalLeftoverChange.toNumber()).toBe(100);
  });

  it('outputs monetary R$ values for Renda Fixa and Cripto (with 8-decimal crypto estimate) without integer rounding', () => {
    const result = simulateContribution({
      contributionAmount: '1000.00',
      classTargets: [
        { classType: 'RENDA_FIXA', targetPercentage: '60' },
        { classType: 'CRIPTO', targetPercentage: '40' },
      ],
      assets: [
        {
          id: 'rf1',
          ticker: 'CDB-110',
          name: 'CDB 110% CDI',
          classType: 'RENDA_FIXA',
          currentValue: '0',
          currentPrice: '1',
          score: 8,
        },
        {
          id: 'c1',
          ticker: 'BTC',
          name: 'Bitcoin',
          classType: 'CRIPTO',
          currentValue: '0',
          currentPrice: '500000',
          score: 9,
        },
      ],
    });

    const rf = result.suggestions.find((s) => s.ticker === 'CDB-110')!;
    const btc = result.suggestions.find((s) => s.ticker === 'BTC')!;

    expect(rf.suggestedQuantity).toBeNull();
    expect(rf.actualPurchaseValue.toNumber()).toBe(600);
    expect(rf.leftoverChange.toNumber()).toBe(0);

    expect(btc.suggestedQuantity).toBeNull();
    expect(btc.actualPurchaseValue.toNumber()).toBe(400);
    // 400 / 500000 = 0.0008 BTC
    expect(btc.estimatedCryptoQuantity?.toFixed(8)).toBe('0.00080000');
  });

  it('handles empty portfolio, score-0 assets (no NaN), tiny aporte < share price, and strict cent conservation on mixed portfolio', () => {
    // 1. Empty portfolio (0 assets)
    const empty = simulateContribution({
      contributionAmount: '1000',
      classTargets: [
        { classType: 'ACOES_NACIONAIS', targetPercentage: '50' },
        { classType: 'RENDA_FIXA', targetPercentage: '50' },
      ],
      assets: [],
    });
    expect(empty.currentTotalValue.toNumber()).toBe(0);
    expect(empty.suggestions).toHaveLength(0);
    expect(empty.totalAllocatedToOrders.toNumber()).toBe(0);
    expect(empty.totalLeftoverChange.toNumber()).toBe(1000);

    // 2. All assets score 0 -> no division by zero / NaN; money safely in leftover
    const allZeroScore = simulateContribution({
      contributionAmount: '500',
      classTargets: [{ classType: 'ACOES_NACIONAIS', targetPercentage: '100' }],
      assets: [
        {
          id: 'a0',
          ticker: 'OIBR3',
          name: 'Oi',
          classType: 'ACOES_NACIONAIS',
          currentValue: '0',
          currentPrice: '5',
          score: 0,
        },
      ],
    });
    expect(allZeroScore.suggestions).toHaveLength(0);
    expect(Number.isNaN(allZeroScore.totalLeftoverChange.toNumber())).toBe(false);
    expect(allZeroScore.totalLeftoverChange.toNumber()).toBe(500);

    // 3. Tiny aporte (R$ 5.00) smaller than cheapest share (R$ 28.00) -> 0 shares, 100% leftover
    const tiny = simulateContribution({
      contributionAmount: '5.00',
      classTargets: [{ classType: 'ACOES_NACIONAIS', targetPercentage: '100' }],
      assets: [
        {
          id: 'a1',
          ticker: 'BBAS3',
          name: 'BB',
          classType: 'ACOES_NACIONAIS',
          currentValue: '100',
          currentPrice: '28',
          score: 9,
        },
      ],
    });
    expect(tiny.suggestions[0].suggestedQuantity?.toNumber()).toBe(0);
    expect(tiny.totalAllocatedToOrders.toNumber()).toBe(0);
    expect(tiny.totalLeftoverChange.toNumber()).toBe(5);

    // 4. Mixed portfolio (RF + FII + Ações + Cripto + Internacional) with repeating thirds (1000 / 3)
    const mixed = simulateContribution({
      contributionAmount: '1000.00',
      classTargets: [
        { classType: 'RENDA_FIXA', targetPercentage: '25' },
        { classType: 'FIIS', targetPercentage: '25' },
        { classType: 'ACOES_NACIONAIS', targetPercentage: '25' },
        { classType: 'CRIPTO', targetPercentage: '15' },
        { classType: 'INTERNACIONAL', targetPercentage: '10' },
      ],
      assets: [
        { id: 'rf1', ticker: 'CDB1', name: 'CDB 1', classType: 'RENDA_FIXA', currentValue: '0', currentPrice: '1', score: 1 },
        { id: 'rf2', ticker: 'CDB2', name: 'CDB 2', classType: 'RENDA_FIXA', currentValue: '0', currentPrice: '1', score: 1 },
        { id: 'rf3', ticker: 'CDB3', name: 'CDB 3', classType: 'RENDA_FIXA', currentValue: '0', currentPrice: '1', score: 1 },
        { id: 'f1', ticker: 'BTLG11', name: 'BTLG', classType: 'FIIS', currentValue: '0', currentPrice: '98.50', score: 8 },
        { id: 'a1', ticker: 'BBAS3', name: 'BB', classType: 'ACOES_NACIONAIS', currentValue: '0', currentPrice: '27.30', score: 9 },
        { id: 'c1', ticker: 'BTC', name: 'Bitcoin', classType: 'CRIPTO', currentValue: '0', currentPrice: '512345.67', score: 10 },
        { id: 'i1', ticker: 'IVVB11', name: 'IVVB11', classType: 'INTERNACIONAL', currentValue: '0', currentPrice: '340.00', score: 7 },
      ],
    });

    for (const s of mixed.suggestions) {
      expect(s.suggestedAmount.gte(0)).toBe(true);
      expect(s.actualPurchaseValue.gte(0)).toBe(true);
    }
    expect(mixed.totalAllocatedToOrders.plus(mixed.totalLeftoverChange).toNumber()).toBe(1000);
    const btcSuggestion = mixed.suggestions.find((s) => s.ticker === 'BTC')!;
    expect(btcSuggestion.estimatedCryptoQuantity?.toFixed(8)).toBe('0.00029277');
  });

  it('allocates proportionately to target when all classes are already over-allocated or 0% classes excluded', () => {
    const res = simulateContribution({
      contributionAmount: '100.00',
      classTargets: [
        { classType: 'ACOES_NACIONAIS', targetPercentage: '0' },
        { classType: 'RENDA_FIXA', targetPercentage: '100' },
      ],
      assets: [
        { id: 'a1', ticker: 'BBAS3', name: 'BB', classType: 'ACOES_NACIONAIS', currentValue: '5000', currentPrice: '25', score: 10 },
        { id: 'rf1', ticker: 'TESOURO', name: 'Tesouro', classType: 'RENDA_FIXA', currentValue: '5000', currentPrice: '1', score: 8 },
      ],
    });
    expect(res.suggestions.some((s) => s.ticker === 'BBAS3')).toBe(false);
    expect(res.suggestions.find((s) => s.ticker === 'TESOURO')?.actualPurchaseValue.toNumber()).toBe(100);
  });
});
