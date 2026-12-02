import { describe, expect, it } from 'vitest';
import { buildIrpfCsv } from '@/components/IrpfTab';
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

  it('prevents UTC/BRT year-boundary leaks on 31/12 22:30 BRT, legacy midnight UTC, and 01/01 00:10 BRT', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'tz-asset',
        ticker: 'VALE3',
        name: 'Vale S.A.',
        classType: 'ACOES_NACIONAIS',
        cnpj: '33.592.510/0001-54',
        broker: 'XP',
        isTaxExempt: false,
        transactions: [
          // Legacy midnight UTC on 31/12/2025 -> stays 2025-12-31
          { id: 'tz1', assetId: 'tz-asset', type: 'BUY', date: new Date('2025-12-31T00:00:00.000Z'), quantity: '100', unitPrice: '50.00' },
          // Trade at 2025-12-31 22:30 BRT (which is 2026-01-01T01:30:00.000Z in UTC!) -> MUST belong to 2025!
          { id: 'tz2', assetId: 'tz-asset', type: 'BUY', date: new Date('2026-01-01T01:30:00.000Z'), quantity: '100', unitPrice: '60.00' },
          // Trade at 2026-01-01 00:10 BRT (2026-01-01T03:10:00.000Z) -> MUST belong strictly to 2026!
          { id: 'tz3', assetId: 'tz-asset', type: 'BUY', date: new Date('2026-01-01T03:10:00.000Z'), quantity: '50', unitPrice: '70.00' },
        ],
      },
    ];

    const bens2025 = calculateBensEDireitos(assets, 2025);
    expect(bens2025.items).toHaveLength(1);
    expect(bens2025.items[0].quantityCurrentYear.toNumber()).toBe(200);
    expect(bens2025.items[0].situationCurrentYear.toNumber()).toBe(11000);

    const bens2026 = calculateBensEDireitos(assets, 2026);
    expect(bens2026.items[0].quantityPrevYear.toNumber()).toBe(200);
    expect(bens2026.items[0].situationPrevYear.toNumber()).toBe(11000);
    expect(bens2026.items[0].quantityCurrentYear.toNumber()).toBe(250);
    expect(bens2026.items[0].situationCurrentYear.toNumber()).toBe(14500);
  });

  it('handles full multi-month IRPF chain (Jan loss -> Feb exempt -> Mar offset -> Apr R$ 6.50 accum -> May R$ 8.00 = R$ 14.50 DARF) and shared 6015 minimum', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'acao-chain',
        ticker: 'PETR4',
        name: 'Petrobras',
        classType: 'ACOES_NACIONAIS',
        isTaxExempt: false,
        transactions: [
          // Initial position: 1000 @ R$ 30.00
          { id: 'b0', assetId: 'acao-chain', type: 'BUY', date: '2024-06-01', quantity: '1000', unitPrice: '30.00' },
          // Jan: Sell 1000 @ 25.00 -> Loss of R$ 5,000
          { id: 'sJan', assetId: 'acao-chain', type: 'SELL', date: '2025-01-15', quantity: '1000', unitPrice: '25.00' },
          // Rebuy 3000 @ 20.00 -> fresh PM = R$ 20.00
          { id: 'bJan', assetId: 'acao-chain', type: 'BUY', date: '2025-01-20', quantity: '3000', unitPrice: '20.00' },
          // Feb: Sell 500 @ 30.00 -> gross = R$ 15,000 (<= 20k), profit = R$ 5,000 -> EXEMPT & preserves R$ 5,000 loss!
          { id: 'sFeb', assetId: 'acao-chain', type: 'SELL', date: '2025-02-10', quantity: '500', unitPrice: '30.00' },
          // Mar: Sell 1200 @ 25.00 -> gross = R$ 30,000 (> 20k), profit = R$ 6,000.
          // Consumes R$ 5,000 loss -> taxable = R$ 1,000 -> DARF = R$ 150.00!
          { id: 'sMar', assetId: 'acao-chain', type: 'SELL', date: '2025-03-10', quantity: '1200', unitPrice: '25.00' },
        ],
      },
      {
        id: 'fii-chain',
        ticker: 'KNRI11',
        name: 'Kinea Renda FII',
        classType: 'FIIS',
        isTaxExempt: true,
        transactions: [
          { id: 'fb1', assetId: 'fii-chain', type: 'BUY', date: '2025-03-01', quantity: '100', unitPrice: '100.00' },
          // Apr: Sell 20 @ 101.625 -> profit = 32.50 -> 20% = R$ 6.50 (< 10 -> ACCUMULATED_UNDER_10)
          { id: 'fsApr', assetId: 'fii-chain', type: 'SELL', date: '2025-04-10', quantity: '20', unitPrice: '101.625' },
          // May: Sell 20 @ 102.00 -> profit = 40.00 -> 20% = R$ 8.00 + 6.50 carry = R$ 14.50 (DARF_TO_PAY!)
          { id: 'fsMay', assetId: 'fii-chain', type: 'SELL', date: '2025-05-10', quantity: '20', unitPrice: '102.00' },
        ],
      },
    ];

    const gains = calculateMonthlyCapitalGains(assets, 2025);

    // Jan: R$ 5,000 loss
    expect(gains.acoes[0].status).toBe('LOSS');
    expect(gains.acoes[0].remainingLossBalance.toNumber()).toBe(5000);

    // Feb: Exempt profit, loss untouched!
    expect(gains.acoes[1].status).toBe('EXEMPT');
    expect(gains.acoes[1].exemptProfit.toNumber()).toBe(5000);
    expect(gains.acoes[1].remainingLossBalance.toNumber()).toBe(5000);

    // Mar: Consumes R$ 5,000 loss, taxes remaining R$ 1,000 at 15% = R$ 150.00
    expect(gains.acoes[2].status).toBe('DARF_TO_PAY');
    expect(gains.acoes[2].lossCompensated.toNumber()).toBe(5000);
    expect(gains.acoes[2].remainingLossBalance.toNumber()).toBe(0);
    expect(gains.acoes[2].darfPayable.toNumber()).toBe(150);

    // Apr: FII DARF = R$ 6.50 < R$ 10 -> ACCUMULATED_UNDER_10
    expect(gains.fiis[3].status).toBe('ACCUMULATED_UNDER_10');
    expect(gains.fiis[3].monthDarfComputed.toNumber()).toBe(6.5);
    expect(gains.fiis[3].darfPayable.toNumber()).toBe(0);
    expect(gains.fiis[3].accumulatedDarfCarryOut.toNumber()).toBe(6.5);

    // May: FII DARF = R$ 8.00 + R$ 6.50 = R$ 14.50 -> DARF_TO_PAY
    expect(gains.fiis[4].status).toBe('DARF_TO_PAY');
    expect(gains.fiis[4].accumulatedDarfCarryIn.toNumber()).toBe(6.5);
    expect(gains.fiis[4].monthDarfComputed.toNumber()).toBe(8);
    expect(gains.fiis[4].darfPayable.toNumber()).toBe(14.5);
    expect(gains.fiis[4].accumulatedDarfCarryOut.toNumber()).toBe(0);

    expect(gains.totals.totalDarfYear.toNumber()).toBe(164.5);
    expect(gains.totals.pendingDarfUnder10CarryOut.toNumber()).toBe(0);
  });

  it('consolidates DARF 6015 across Ações + FIIs (>= R$ 10) while keeping Cripto 4600 separate and clamping IRRF safely', () => {
    const assets: IrpfAssetInput[] = [
      {
        id: 'ac6015',
        ticker: 'ITUB4',
        name: 'Itaú',
        classType: 'ACOES_NACIONAIS',
        isTaxExempt: false,
        transactions: [
          { id: 'ab', assetId: 'ac6015', type: 'BUY', date: '2025-01-01', quantity: '1000', unitPrice: '24.96' },
          // Sell 1000 @ 25.00 -> gross 25,000 (> 20k), profit = 40.00 -> 15% = R$ 6.00 (code 6015)
          { id: 'as', assetId: 'ac6015', type: 'SELL', date: '2025-06-15', quantity: '1000', unitPrice: '25.00' },
          // Month 7: IRRF > grossTax should never produce negative DARF
          { id: 'ab2', assetId: 'ac6015', type: 'BUY', date: '2025-07-01', quantity: '1000', unitPrice: '24.99' },
          { id: 'as2', assetId: 'ac6015', type: 'SELL', date: '2025-07-10', quantity: '1000', unitPrice: '25.00', irrf: '15.00' },
        ],
      },
      {
        id: 'fii6015',
        ticker: 'HGLG11',
        name: 'Pátria Log',
        classType: 'FIIS',
        isTaxExempt: true,
        transactions: [
          { id: 'fb', assetId: 'fii6015', type: 'BUY', date: '2025-01-01', quantity: '10', unitPrice: '100.00' },
          // June: Sell 10 @ 103.00 -> profit = R$ 30.00 -> 20% = R$ 6.00 (code 6015)
          { id: 'fs', assetId: 'fii6015', type: 'SELL', date: '2025-06-20', quantity: '10', unitPrice: '103.00' },
        ],
      },
      {
        id: 'btc4600',
        ticker: 'BTC',
        name: 'Bitcoin',
        classType: 'CRIPTO',
        isTaxExempt: false,
        isForeignExchange: false,
        transactions: [
          { id: 'cb', assetId: 'btc4600', type: 'BUY', date: '2025-01-01', quantity: '0.10000005', unitPrice: '399600' },
          // June: Sell 0.10000000 @ 400,000 -> gross 40,000 (> 35k), profit = 40.00 -> 15% = R$ 6.00 (DARF 4600, separate from 6015!)
          { id: 'cs', assetId: 'btc4600', type: 'SELL', date: '2025-06-25', quantity: '0.10000000', unitPrice: '400000' },
        ],
      },
    ];

    const gains = calculateMonthlyCapitalGains(assets, 2025);

    // June DARF 6015: 6.00 (Ações) + 6.00 (FIIs) = 12.00 (>= 10) -> BOTH payable!
    expect(gains.acoes[5].status).toBe('DARF_TO_PAY');
    expect(gains.acoes[5].darfPayable.toNumber()).toBe(6);
    expect(gains.fiis[5].status).toBe('DARF_TO_PAY');
    expect(gains.fiis[5].darfPayable.toNumber()).toBe(6);

    // June Cripto 4600: R$ 6.00 stays accumulated (< R$ 10)
    expect(gains.criptoNacional[5].status).toBe('ACCUMULATED_UNDER_10');
    expect(gains.criptoNacional[5].darfPayable.toNumber()).toBe(0);
    expect(gains.criptoNacional[5].accumulatedDarfCarryOut.toNumber()).toBe(6);

    // July Ações: IRRF clamped cleanly, zero negative DARF
    expect(gains.acoes[6].darfPayable.toNumber()).toBe(0);

    // Remaining 0.00000005 BTC in Bens e Direitos without scientific notation
    const bens = calculateBensEDireitos(assets, 2025);
    const btcItem = bens.items.find((i) => i.ticker === 'BTC')!;
    expect(btcItem.quantityCurrentYear.toString()).toBe('0.00000005');
  });

  it('builds a valid BOM-prefixed semicolon CSV with foreign crypto section and zero NaN/undefined', () => {
    const csv = buildIrpfCsv({
      portfolio: { id: 'p1', name: 'Carteira QA' },
      year: 2025,
      prevYear: 2024,
      availableYears: [2025],
      bensEDireitos: {
        year: 2025,
        prevYear: 2024,
        totalSituationPrevYear: 0,
        totalSituationCurrentYear: 1200.5,
        assetsMissingCnpjCount: 0,
        items: [
          {
            assetId: 'a1',
            ticker: 'BTC',
            name: 'Bitcoin',
            classType: 'CRIPTO',
            cnpj: null,
            broker: 'BTG Mynt',
            isTaxExempt: false,
            isForeignExchange: false,
            rfb: {
              groupCode: '08',
              itemCode: '01',
              groupLabel: 'Criptoativos',
              itemLabel: 'BTC',
              isForeignAsset: false,
            },
            quantityPrevYear: '0',
            averagePricePrevYear: 0,
            situationPrevYear: 0,
            quantityCurrentYear: '0.00123456',
            averagePriceCurrentYear: 500000,
            situationCurrentYear: 617.28,
            isClosedOut: false,
            discriminationText: '0.00123456 BTC',
          },
        ],
      },
      capitalGains: {
        year: 2025,
        initialCarryoverAcoes: 0,
        initialCarryoverFiis: 50,
        endingLossAcoes: 0,
        endingLossFiis: 100,
        acoes: [],
        fiis: [
          {
            month: 7,
            year: 2025,
            category: 'FIIS',
            grossSalesVolume: 2200,
            netResult: 250,
            exemptProfit: 0,
            lossCompensated: 50,
            remainingLossBalance: 0,
            taxableProfit: 200,
            taxRate: 0.2,
            grossTax: 40,
            irrfDeducted: 0.11,
            monthDarfComputed: 39.89,
            accumulatedDarfCarryIn: 0,
            darfPayable: 39.89,
            accumulatedDarfCarryOut: 0,
            darfCode: '6015',
            dueDate: '29/08/2025',
            dueDateIso: '2025-08-29',
            status: 'DARF_TO_PAY',
            sales: [],
          },
        ],
        criptoNacional: [],
        foreignCryptoAnnual: {
          grossSalesVolume: 20000,
          netAnnualResult: 5000,
          estimatedAnnualTax15Pct: 750,
          sales: [
            {
              transactionId: 's1',
              date: '2025-09-01',
              assetId: 'eth',
              ticker: 'ETH',
              name: 'Ethereum',
              classType: 'CRIPTO',
              isForeignExchange: true,
              quantity: '1',
              unitPrice: 20000,
              averagePriceAtSale: 15000,
              grossProceeds: 20000,
              fees: 0,
              irrf: 0,
              costBasis: 15000,
              netResult: 5000,
            },
          ],
        },
        totals: {
          totalB3GrossSalesYear: 2200,
          totalExemptProfitAcoes: 0,
          totalExemptProfitCripto: 0,
          totalDarfAcoes: 0,
          totalDarfFiis: 39.89,
          totalDarfCripto: 0,
          totalDarfYear: 39.89,
          pendingDarfUnder10CarryOut: 0,
          hasAnyTaxableOperation: true,
        },
      },
      incomeSummary: {
        year: 2025,
        totalExempt: 150,
        totalExclusive: 100,
        exemptItems: [
          {
            key: 'k1',
            assetId: 'b1',
            ticker: 'BBAS3',
            name: 'Banco do Brasil',
            cnpj: '00.000.000/0001-91',
            rfbCode: '09',
            categoryLabel: 'Dividendos',
            totalAmount: 150,
            entriesCount: 1,
          },
        ],
        exclusiveItems: [
          {
            key: 'k2',
            assetId: 'b1',
            ticker: 'BBAS3',
            name: 'Banco do Brasil',
            cnpj: '00.000.000/0001-91',
            rfbCode: '10',
            categoryLabel: 'JCP',
            totalAmount: 100,
            entriesCount: 1,
          },
        ],
      },
      obligationTriggers: [],
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).not.toContain('NaN');
    expect(csv).not.toContain('undefined');
    expect(csv).toContain('0.00123456');
    expect(csv).toContain('617,28');
    expect(csv).toContain('39,89');
    expect(csv).toContain('2B. CRIPTO EXTERIOR - LEI 14.754/2023');
    expect(csv).toContain('750,00');
  });
});
