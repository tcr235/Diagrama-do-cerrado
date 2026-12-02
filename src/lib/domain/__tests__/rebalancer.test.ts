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
});
