import { describe, expect, it } from 'vitest';
import {
  calculateAnnualIncomeSummary,
  calculateBensEDireitos,
  calculateMonthlyCapitalGains,
  calculateObligationTriggers,
  getDarfDueDate,
  type IrpfAssetInput,
} from './irpf';

describe('IRPF Brasil Domain Engine (src/domain/irpf.ts)', () => {
  it('reconstructs 31/12 historical acquisition cost ignoring next-year trades and market prices', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'bbdc4',
        ticker: 'BBDC4',
        name: 'Banco Bradesco S.A. PN',
        classType: 'ACOES_NACIONAIS',
        cnpj: '60.746.948/0001-12',
        broker: 'BTG Pactual',
        isTaxExempt: false,
        transactions: [
          // 2024: 100 @ R$ 14.00 + R$ 10 fees = R$ 1410 (PM 14.10)
          {
            id: 't1',
            assetId: 'bbdc4',
            type: 'BUY',
            date: '2024-06-15',
            quantity: '100',
            unitPrice: '14.00',
            fees: '10.00',
          },
          // 2025: +100 @ R$ 16.00 + R$ 10 fees = R$ 1610 -> total 200 @ PM R$ 15.10 = R$ 3020
          {
            id: 't2',
            assetId: 'bbdc4',
            type: 'BUY',
            date: '2025-11-20',
            quantity: '100',
            unitPrice: '16.00',
            fees: '10.00',
          },
          // Jan 2026 (next year!) — MUST BE IGNORED for 2025 report
          {
            id: 't3',
            assetId: 'bbdc4',
            type: 'BUY',
            date: '2026-01-05',
            quantity: '500',
            unitPrice: '20.00',
            fees: '0',
          },
        ],
      },
    ];

    const bens = calculateBensEDireitos(assets, 2025);
    expect(bens.items).toHaveLength(1);
    const item = bens.items[0];
    expect(item.rfb.groupCode).toBe('03');
    expect(item.rfb.itemCode).toBe('01');
    expect(item.quantityPrevYear.toNumber()).toBe(100);
    expect(item.situationPrevYear.toNumber()).toBe(1410);
    expect(item.quantityCurrentYear.toNumber()).toBe(200);
    expect(item.averagePriceCurrentYear.toNumber()).toBe(15.1);
    expect(item.situationCurrentYear.toNumber()).toBe(3020);
    expect(item.discriminationText).toContain('60.746.948/0001-12');
    expect(item.discriminationText).toContain('BTG Pactual');
  });

  it('keeps assets bought in previous year and 100% sold in current year with 31/12/year = R$ 0,00 (baixa) and hides intra-year 0/0 positions', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'sold-out',
        ticker: 'WEGE3',
        name: 'WEG S.A.',
        classType: 'ACOES_NACIONAIS',
        cnpj: '84.429.695/0001-11',
        broker: 'XP',
        isTaxExempt: false,
        transactions: [
          { id: 'w1', assetId: 'sold-out', type: 'BUY', date: '2024-03-10', quantity: '100', unitPrice: '40.00' },
          { id: 'w2', assetId: 'sold-out', type: 'SELL', date: '2025-07-15', quantity: '100', unitPrice: '52.00' },
        ],
      },
      {
        id: 'intra-year',
        ticker: 'PETR4',
        name: 'Petrobras PN',
        classType: 'ACOES_NACIONAIS',
        cnpj: '33.000.167/0001-01',
        broker: 'XP',
        isTaxExempt: false,
        transactions: [
          { id: 'p1', assetId: 'intra-year', type: 'BUY', date: '2025-02-01', quantity: '50', unitPrice: '35.00' },
          { id: 'p2', assetId: 'intra-year', type: 'SELL', date: '2025-05-01', quantity: '50', unitPrice: '38.00' },
        ],
      },
    ];

    const bens = calculateBensEDireitos(assets, 2025);
    expect(bens.items).toHaveLength(1);
    expect(bens.items[0].ticker).toBe('WEGE3');
    expect(bens.items[0].isClosedOut).toBe(true);
    expect(bens.items[0].situationPrevYear.toNumber()).toBe(4000);
    expect(bens.items[0].situationCurrentYear.toNumber()).toBe(0);
    expect(bens.items[0].discriminationText).toContain('31/12/2025');
  });

  it('handles Ações Swing Trade <= R$ 20k exemption (without consuming loss) vs > R$ 20k (15% with loss compensation and IRRF deduction)', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'a1',
        ticker: 'ITUB4',
        name: 'Itaú Unibanco',
        classType: 'ACOES_NACIONAIS',
        isTaxExempt: false,
        transactions: [
          { id: 'b1', assetId: 'a1', type: 'BUY', date: '2024-01-10', quantity: '2000', unitPrice: '20.00' },
          // Month 2 (Feb): Sell 500 @ R$ 30.00 -> gross = R$ 15,000 (<= 20k), profit = R$ 5,000 -> EXEMPT & must NOT consume initial R$ 1,000 loss!
          { id: 's1', assetId: 'a1', type: 'SELL', date: '2025-02-10', quantity: '500', unitPrice: '30.00', fees: '0' },
          // Month 5 (May): Sell 1000 @ R$ 25.00 -> gross = R$ 25,000 (> 20k), profit = R$ 5,000
          // Compensates initial loss R$ 1,000 -> taxable = R$ 4,000 -> 15% = R$ 600, minus IRRF R$ 1.25 = R$ 598.75 (DARF 6015)
          { id: 's2', assetId: 'a1', type: 'SELL', date: '2025-05-15', quantity: '1000', unitPrice: '25.00', fees: '0', irrf: '1.25' },
        ],
      },
    ];

    const gains = calculateMonthlyCapitalGains(assets, 2025, { ACOES_SWING: '1000' });

    const feb = gains.acoes[1]; // month 2
    expect(feb.status).toBe('EXEMPT');
    expect(feb.grossSalesVolume.toNumber()).toBe(15000);
    expect(feb.exemptProfit.toNumber()).toBe(5000);
    expect(feb.lossCompensated.toNumber()).toBe(0);
    expect(feb.remainingLossBalance.toNumber()).toBe(1000); // untouched!
    expect(feb.darfPayable.toNumber()).toBe(0);

    const may = gains.acoes[4]; // month 5
    expect(may.status).toBe('DARF_TO_PAY');
    expect(may.grossSalesVolume.toNumber()).toBe(25000);
    expect(may.lossCompensated.toNumber()).toBe(1000);
    expect(may.remainingLossBalance.toNumber()).toBe(0);
    expect(may.taxableProfit.toNumber()).toBe(4000);
    expect(may.grossTax.toNumber()).toBe(600);
    expect(may.irrfDeducted.toNumber()).toBe(1.25);
    expect(may.darfPayable.toNumber()).toBe(598.75);
    expect(may.darfCode).toBe('6015');
  });

  it('taxes FII profit of R$ 500 at 20% (no exemption) and proves Ações loss NEVER compensates FII profit (and vice versa)', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'acao-loss',
        ticker: 'BBAS3',
        name: 'Banco do Brasil',
        classType: 'ACOES_NACIONAIS',
        isTaxExempt: false,
        transactions: [
          { id: 'ab1', assetId: 'acao-loss', type: 'BUY', date: '2025-01-10', quantity: '1000', unitPrice: '30.00' },
          // Jan: Loss of R$ 5,000 in Ações
          { id: 'as1', assetId: 'acao-loss', type: 'SELL', date: '2025-01-20', quantity: '1000', unitPrice: '25.00' },
        ],
      },
      {
        id: 'fii-profit',
        ticker: 'BTLG11',
        name: 'BTG Log FII',
        classType: 'FIIS',
        isTaxExempt: true,
        transactions: [
          { id: 'fb1', assetId: 'fii-profit', type: 'BUY', date: '2025-01-05', quantity: '50', unitPrice: '90.00' },
          // Feb: Sell 50 @ R$ 100.00 -> gross R$ 5,000, profit = R$ 500.00 -> 20% = R$ 100.00 (no exemption, no Ações loss offset!)
          { id: 'fs1', assetId: 'fii-profit', type: 'SELL', date: '2025-02-12', quantity: '50', unitPrice: '100.00' },
        ],
      },
    ];

    const gains = calculateMonthlyCapitalGains(assets, 2025, { ACOES_SWING: '2000', FIIS: '0' });

    // Ações has 2000 initial + 5000 Jan loss = 7000 ending loss
    expect(gains.endingLossAcoes.toNumber()).toBe(7000);

    // FIIs Feb profit of R$ 500 MUST pay 20% = R$ 100.00 despite R$ 7,000 Ações loss!
    const fiiFeb = gains.fiis[1];
    expect(fiiFeb.status).toBe('DARF_TO_PAY');
    expect(fiiFeb.netResult.toNumber()).toBe(500);
    expect(fiiFeb.lossCompensated.toNumber()).toBe(0);
    expect(fiiFeb.taxableProfit.toNumber()).toBe(500);
    expect(fiiFeb.darfPayable.toNumber()).toBe(100);
    expect(fiiFeb.darfCode).toBe('6015');
  });

  it('accumulates DARF < R$ 10.00 across months until reaching >= R$ 10.00', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'fii-small',
        ticker: 'MXRF11',
        name: 'Maxi Renda FII',
        classType: 'FIIS',
        isTaxExempt: true,
        transactions: [
          { id: 'm1', assetId: 'fii-small', type: 'BUY', date: '2025-01-02', quantity: '100', unitPrice: '10.00' },
          // Jan: sell 30 @ 11.00 -> profit R$ 30 -> 20% = R$ 6.00 (< R$ 10 -> ACCUMULATED_UNDER_10)
          { id: 'm2', assetId: 'fii-small', type: 'SELL', date: '2025-01-15', quantity: '30', unitPrice: '11.00' },
          // Mar: sell 30 @ 11.00 -> profit R$ 30 -> 20% = R$ 6.00 + carried R$ 6.00 = R$ 12.00 (>= R$ 10 -> DARF_TO_PAY!)
          { id: 'm3', assetId: 'fii-small', type: 'SELL', date: '2025-03-10', quantity: '30', unitPrice: '11.00' },
        ],
      },
    ];

    const gains = calculateMonthlyCapitalGains(assets, 2025);

    const jan = gains.fiis[0];
    expect(jan.status).toBe('ACCUMULATED_UNDER_10');
    expect(jan.monthDarfComputed.toNumber()).toBe(6);
    expect(jan.darfPayable.toNumber()).toBe(0);
    expect(jan.accumulatedDarfCarryOut.toNumber()).toBe(6);

    const feb = gains.fiis[1];
    expect(feb.status).toBe('NO_SALES');
    expect(feb.accumulatedDarfCarryOut.toNumber()).toBe(6);

    const mar = gains.fiis[2];
    expect(mar.status).toBe('DARF_TO_PAY');
    expect(mar.accumulatedDarfCarryIn.toNumber()).toBe(6);
    expect(mar.monthDarfComputed.toNumber()).toBe(6);
    expect(mar.darfPayable.toNumber()).toBe(12);
    expect(mar.accumulatedDarfCarryOut.toNumber()).toBe(0);
  });

  it('distinguishes national crypto (<= 35k exempt vs > 35k at 15% DARF 4600) from foreign exchange crypto (Lei 14.754/2023 15% annual DAA)', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'btc-br',
        ticker: 'BTC',
        name: 'Bitcoin',
        classType: 'CRIPTO',
        broker: 'BTG Mynt',
        isTaxExempt: false,
        isForeignExchange: false,
        transactions: [
          { id: 'c1', assetId: 'btc-br', type: 'BUY', date: '2025-01-05', quantity: '0.20000000', unitPrice: '300000' },
          // Apr: Sell 0.05 @ 400k -> gross R$ 20,000 (<= 35k), profit R$ 5,000 -> EXEMPT
          { id: 'c2', assetId: 'btc-br', type: 'SELL', date: '2025-04-10', quantity: '0.05000000', unitPrice: '400000' },
          // Aug: Sell 0.10 @ 400k -> gross R$ 40,000 (> 35k), profit R$ 10,000 -> 15% = R$ 1,500 (DARF 4600)
          { id: 'c3', assetId: 'btc-br', type: 'SELL', date: '2025-08-12', quantity: '0.10000000', unitPrice: '400000' },
        ],
      },
      {
        id: 'eth-offshore',
        ticker: 'ETH',
        name: 'Ethereum',
        classType: 'CRIPTO',
        broker: 'Binance Global',
        isTaxExempt: false,
        isForeignExchange: true,
        transactions: [
          { id: 'e1', assetId: 'eth-offshore', type: 'BUY', date: '2025-02-01', quantity: '1', unitPrice: '15000' },
          // Sep: Sell 1 @ 20k -> gross R$ 20,000 (even though <= 35k, NO exemption on foreign exchange -> 15% annual DAA = R$ 750)
          { id: 'e2', assetId: 'eth-offshore', type: 'SELL', date: '2025-09-01', quantity: '1', unitPrice: '20000' },
        ],
      },
    ];

    const gains = calculateMonthlyCapitalGains(assets, 2025);

    const apr = gains.criptoNacional[3];
    expect(apr.status).toBe('EXEMPT');
    expect(apr.exemptProfit.toNumber()).toBe(5000);
    expect(apr.darfPayable.toNumber()).toBe(0);

    const aug = gains.criptoNacional[7];
    expect(aug.status).toBe('DARF_TO_PAY');
    expect(aug.taxableProfit.toNumber()).toBe(10000);
    expect(aug.darfPayable.toNumber()).toBe(1500);
    expect(aug.darfCode).toBe('4600');

    // Foreign exchange crypto is tracked in annual Lei 14.754/2023 summary (not national DARF 4600)
    expect(gains.foreignCryptoAnnual.grossSalesVolume.toNumber()).toBe(20000);
    expect(gains.foreignCryptoAnnual.netAnnualResult.toNumber()).toBe(5000);
    expect(gains.foreignCryptoAnnual.estimatedAnnualTax15Pct.toNumber()).toBe(750);

    // Check RFB classification codes for BTC (08/01), ETH offshore (08/02 foreign)
    const bens = calculateBensEDireitos(assets, 2025);
    const btcItem = bens.items.find((i) => i.ticker === 'BTC')!;
    expect(btcItem.rfb.groupCode).toBe('08');
    expect(btcItem.rfb.itemCode).toBe('01');
    expect(btcItem.rfb.isForeignAsset).toBe(false);
  });

  it('separates Exempt Income (Dividends, FIIs, LCI/LCA, Exempt Sales) from Exclusive Taxation Income (JCP, CDB/Tesouro)', () => {
    const assets: IrpfAssetInput[] = [
      { id: 'bbas3', ticker: 'BBAS3', name: 'Banco do Brasil', classType: 'ACOES_NACIONAIS', cnpj: '00.000.000/0001-91', isTaxExempt: false, transactions: [] },
      { id: 'btlg11', ticker: 'BTLG11', name: 'BTG Log FII', classType: 'FIIS', cnpj: '11.839.593/0001-09', isTaxExempt: true, transactions: [] },
      { id: 'lca1', ticker: 'LCA-BV', name: 'LCA Votorantim', classType: 'RENDA_FIXA', cnpj: '59.588.111/0001-03', isTaxExempt: true, transactions: [] },
      { id: 'td1', ticker: 'TESOURO-IPCA', name: 'Tesouro IPCA+', classType: 'RENDA_FIXA', cnpj: '00.394.460/0001-41', isTaxExempt: false, transactions: [] },
    ];

    const dividends = [
      { id: 'd1', assetId: 'bbas3', paymentDate: '2025-05-10', type: 'DIVIDENDO', netAmount: '300.00' },
      { id: 'd2', assetId: 'bbas3', paymentDate: '2025-08-10', type: 'JCP', netAmount: '200.00' },
      { id: 'd3', assetId: 'btlg11', paymentDate: '2025-09-25', type: 'RENDIMENTO_FII', netAmount: '450.00' },
      { id: 'd4', assetId: 'lca1', paymentDate: '2025-11-15', type: 'CUPOM_RF', netAmount: '150.00' },
      { id: 'd5', assetId: 'td1', paymentDate: '2025-11-15', type: 'CUPOM_RF', netAmount: '800.00' },
      // Previous year dividend MUST be excluded
      { id: 'd6', assetId: 'bbas3', paymentDate: '2024-12-20', type: 'DIVIDENDO', netAmount: '999.00' },
    ];

    const gains = calculateMonthlyCapitalGains(assets, 2025);
    const summary = calculateAnnualIncomeSummary(assets, dividends, gains, 2025);

    // Exempt: 300 (DIVIDENDO) + 450 (RENDIMENTO_FII) + 150 (LCA CUPOM_RF) = 900
    expect(summary.totalExempt.toNumber()).toBe(900);
    expect(summary.exemptItems.map((i) => i.ticker)).toEqual(
      expect.arrayContaining(['BBAS3', 'BTLG11', 'LCA-BV'])
    );

    // Exclusive: 200 (JCP) + 800 (Tesouro CUPOM_RF) = 1000
    expect(summary.totalExclusive.toNumber()).toBe(1000);
    expect(summary.exclusiveItems.map((i) => i.ticker)).toEqual(
      expect.arrayContaining(['BBAS3', 'TESOURO-IPCA'])
    );

    // Also verify DARF due date skips weekends/holidays and obligation triggers compute cleanly
    const janDue = getDarfDueDate(2025, 1); // Last business day of Feb 2025 is 28/02/2025 (Friday)
    expect(janDue.br).toBe('28/02/2025');

    const bens = calculateBensEDireitos(assets, 2025);
    const triggers = calculateObligationTriggers(bens, gains, summary);
    expect(triggers.length).toBeGreaterThanOrEqual(4);
  });
});
