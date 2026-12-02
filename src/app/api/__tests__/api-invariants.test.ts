import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { POST as createPortfolio } from '../portfolios/route';
import {
  GET as getPortfolioDashboardRoute,
  PATCH as patchPortfolio,
  DELETE as deletePortfolio,
} from '../portfolios/[id]/route';
import { POST as simulatePortfolio } from '../portfolios/[id]/simulate/route';
import { GET as getIrpfRoute } from '../portfolios/[id]/irpf/route';
import { PUT as putCarryover } from '../portfolios/[id]/irpf/carryover/route';
import { POST as createAsset } from '../assets/route';
import { DELETE as deleteAsset } from '../assets/[id]/route';
import { PUT as putAnswers } from '../assets/[id]/answers/route';
import {
  GET as getTransactions,
  POST as createTransaction,
} from '../transactions/route';
import { DELETE as deleteTransaction } from '../transactions/[id]/route';
import {
  GET as getDividends,
  POST as createDividend,
} from '../dividends/route';
import { DELETE as deleteDividend } from '../dividends/[id]/route';

function jsonReq(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('API Route Invariants, Validation & Multi-Portfolio Isolation', () => {
  const createdPortfolioIds: string[] = [];
  let portfolioAId = '';
  let portfolioBId = '';
  let assetABBASId = '';
  let assetABTCId = '';
  let assetBBBASId = '';
  let txABuyId = '';

  beforeAll(async () => {
    const resA = await createPortfolio(
      jsonReq('http://localhost/api/portfolios', 'POST', {
        name: 'VITEST_ISO_A',
        targetMonthlyIncome: 3000,
        emergencyReserveBalance: 15000,
      })
    );
    const dataA = await resA.json();
    portfolioAId = dataA.id;
    createdPortfolioIds.push(portfolioAId);

    const resB = await createPortfolio(
      jsonReq('http://localhost/api/portfolios', 'POST', {
        name: 'VITEST_ISO_B',
        targetMonthlyIncome: 6000,
        emergencyReserveBalance: 30000,
      })
    );
    const dataB = await resB.json();
    portfolioBId = dataB.id;
    createdPortfolioIds.push(portfolioBId);
  });

  afterAll(async () => {
    for (const id of createdPortfolioIds) {
      await prisma.portfolio.deleteMany({ where: { id } });
    }
  });

  it('rejects malformed JSON, negative values, non-numeric strings, invalid dates, and non-100% targets with 400/404 (never 500)', async () => {
    // Malformed JSON
    const badJson = await createTransaction(
      new Request('http://localhost/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      })
    );
    expect(badJson.status).toBe(400);

    // Non-existent portfolio on createAsset -> 404
    const missingPortfolio = await createAsset(
      jsonReq('http://localhost/api/assets', 'POST', {
        portfolioId: 'non-existent-portfolio-id',
        classType: 'ACOES_NACIONAIS',
        ticker: 'PETR4',
        name: 'Petrobras',
      })
    );
    expect(missingPortfolio.status).toBe(404);

    // Target percentages not summing to 100% -> 400
    const badTargets = await patchPortfolio(
      jsonReq(`http://localhost/api/portfolios/${portfolioAId}`, 'PATCH', {
        targets: [
          { classType: 'RENDA_FIXA', targetPercentage: 50 },
          { classType: 'ACOES_NACIONAIS', targetPercentage: 45 },
          { classType: 'FIIS', targetPercentage: 0 },
          { classType: 'CRIPTO', targetPercentage: 0 },
          { classType: 'INTERNACIONAL', targetPercentage: 0 },
        ],
      }),
      { params: { id: portfolioAId } }
    );
    expect(badTargets.status).toBe(400);

    // Non-numeric quantity string & bad date -> 400
    const badNum = await createTransaction(
      jsonReq('http://localhost/api/transactions', 'POST', {
        assetId: 'any-id',
        type: 'BUY',
        date: '2025-05-10',
        quantity: 'abc',
        unitPrice: '20',
      })
    );
    expect(badNum.status).toBe(400);

    const badDate = await createTransaction(
      jsonReq('http://localhost/api/transactions', 'POST', {
        assetId: 'any-id',
        type: 'BUY',
        date: '2025-02-31',
        quantity: '10',
        unitPrice: '20',
      })
    );
    expect(badDate.status).toBe(400);

    // Delete non-existent records -> 404 (never 500)
    expect(
      (await deleteTransaction(new Request('http://localhost'), { params: { id: 'missing-id' } })).status
    ).toBe(404);
    expect(
      (await deleteAsset(new Request('http://localhost'), { params: { id: 'missing-id' } })).status
    ).toBe(404);
    expect(
      (await deleteDividend(new Request('http://localhost'), { params: { id: 'missing-id' } })).status
    ).toBe(404);
    expect(
      (await deletePortfolio(new Request('http://localhost'), { params: { id: 'missing-id' } })).status
    ).toBe(404);
  });

  it('blocks overselling and deleting a BUY that leaves a future SELL negative, and preserves 8-decimal BTC precision end-to-end', async () => {
    // Create BBAS3 in Portfolio A with 0 initial position
    const resAssetA = await createAsset(
      jsonReq('http://localhost/api/assets', 'POST', {
        portfolioId: portfolioAId,
        classType: 'ACOES_NACIONAIS',
        ticker: 'bbas3f',
        name: 'Banco do Brasil',
        manualPrice: 28,
      })
    );
    expect(resAssetA.status).toBe(201);
    const createdA = await resAssetA.json();
    expect(createdA.ticker).toBe('BBAS3');
    assetABBASId = createdA.id;

    // 1. Oversell when balance is 0 -> 400
    const oversellZero = await createTransaction(
      jsonReq('http://localhost/api/transactions', 'POST', {
        assetId: assetABBASId,
        type: 'SELL',
        date: '2025-03-10',
        quantity: '10',
        unitPrice: '30',
      })
    );
    expect(oversellZero.status).toBe(400);

    // 2. Buy 10 shares, then sell 6 shares
    const buyRes = await createTransaction(
      jsonReq('http://localhost/api/transactions', 'POST', {
        assetId: assetABBASId,
        type: 'BUY',
        date: '2025-02-10',
        quantity: '10',
        unitPrice: '25',
        fees: '5',
      })
    );
    expect(buyRes.status).toBe(201);
    txABuyId = (await buyRes.json()).id;

    // Attempt to sell 12 when balance is 10 -> 400
    const oversellExcess = await createTransaction(
      jsonReq('http://localhost/api/transactions', 'POST', {
        assetId: assetABBASId,
        type: 'SELL',
        date: '2025-03-10',
        quantity: '12',
        unitPrice: '30',
      })
    );
    expect(oversellExcess.status).toBe(400);

    // Valid sell of 6 shares
    const validSell = await createTransaction(
      jsonReq('http://localhost/api/transactions', 'POST', {
        assetId: assetABBASId,
        type: 'SELL',
        date: '2025-03-10',
        quantity: '6',
        unitPrice: '30',
        fees: '2',
        irrf: '0.10',
      })
    );
    expect(validSell.status).toBe(201);

    // Attempt to delete the BUY -> blocked (400) because the SELL of 6 depends on it!
    const badDeleteBuy = await deleteTransaction(new Request('http://localhost'), {
      params: { id: txABuyId },
    });
    expect(badDeleteBuy.status).toBe(400);

    // 3. Verify GET /api/transactions computes SELL net total correctly (6*30 - 2 - 0.10 = 177.90)
    const txListRes = await getTransactions(
      new Request(`http://localhost/api/transactions?assetId=${assetABBASId}`)
    );
    const txList = await txListRes.json();
    const sellRow = txList.find((t: { type: string }) => t.type === 'SELL');
    expect(sellRow.totalValue).toBe(177.9);

    // 4. Reject criterion belonging to wrong asset class in PUT /api/assets/[id]/answers
    const fiiCriterion = await prisma.criterion.findFirst({ where: { classType: 'FIIS' } });
    if (fiiCriterion) {
      const wrongClassAns = await putAnswers(
        jsonReq(`http://localhost/api/assets/${assetABBASId}/answers`, 'PUT', {
          answers: [{ criterionId: fiiCriterion.id, answer: true }],
        }),
        { params: { id: assetABBASId } }
      );
      expect(wrongClassAns.status).toBe(400);
    }

    // 5. Create BTC with 0.00000005 initial quantity (satoshis) -> no scientific notation anywhere
    const resBtc = await createAsset(
      jsonReq('http://localhost/api/assets', 'POST', {
        portfolioId: portfolioAId,
        classType: 'CRIPTO',
        ticker: 'BTC',
        name: 'Bitcoin',
        manualPrice: 500000,
        initialTransaction: {
          quantity: '0.00000005',
          unitPrice: '400000',
          date: '2025-01-10',
        },
      })
    );
    expect(resBtc.status).toBe(201);
    assetABTCId = (await resBtc.json()).id;

    const dashA = await (
      await getPortfolioDashboardRoute(
        new Request(`http://localhost/api/portfolios/${portfolioAId}?fast=true`),
        { params: { id: portfolioAId } }
      )
    ).json();
    const btcAssetA = dashA.assets.find((a: { id: string }) => a.id === assetABTCId);
    expect(btcAssetA.quantity).toBe('0.00000005');
  });

  it('enforces strict multi-portfolio isolation across Dashboard, Simulate, Transactions, Dividends, Carryover & IRPF', async () => {
    // Create BBAS3 in Portfolio B with completely different data
    const resAssetB = await createAsset(
      jsonReq('http://localhost/api/assets', 'POST', {
        portfolioId: portfolioBId,
        classType: 'ACOES_NACIONAIS',
        ticker: 'BBAS3',
        name: 'Banco do Brasil',
        manualPrice: 28,
        initialTransaction: {
          quantity: '1000',
          unitPrice: '20',
          date: '2025-01-05',
        },
      })
    );
    expect(resAssetB.status).toBe(201);
    assetBBBASId = (await resAssetB.json()).id;

    // Portfolio B records huge sale & dividend & carryover
    const sellB = await createTransaction(
      jsonReq('http://localhost/api/transactions', 'POST', {
        assetId: assetBBBASId,
        type: 'SELL',
        date: '2025-04-10',
        quantity: '1000',
        unitPrice: '30',
      })
    );
    expect(sellB.status).toBe(201);

    const divB = await createDividend(
      jsonReq('http://localhost/api/dividends', 'POST', {
        assetId: assetBBBASId,
        paymentDate: '2025-05-10',
        type: 'DIVIDENDO',
        netAmount: 9999,
      })
    );
    expect(divB.status).toBe(201);

    await putCarryover(
      jsonReq(`http://localhost/api/portfolios/${portfolioBId}/irpf/carryover`, 'PUT', {
        year: 2025,
        acoesSwingLoss: 1500,
        fiisLoss: 300,
      }),
      { params: { id: portfolioBId } }
    );

    // Check Portfolio A endpoints: zero contamination from Portfolio B!
    const txA = await (
      await getTransactions(new Request(`http://localhost/api/transactions?portfolioId=${portfolioAId}`))
    ).json();
    expect(txA.every((t: { assetId: string }) => t.assetId !== assetBBBASId)).toBe(true);

    const divA = await (
      await getDividends(new Request(`http://localhost/api/dividends?portfolioId=${portfolioAId}`))
    ).json();
    expect(divA.logs).toHaveLength(0);

    const irpfA = await (
      await getIrpfRoute(new Request(`http://localhost/api/portfolios/${portfolioAId}/irpf?year=2025`), {
        params: { id: portfolioAId },
      })
    ).json();
    expect(irpfA.capitalGains.initialCarryoverAcoes).toBe(0);
    expect(irpfA.capitalGains.initialCarryoverFiis).toBe(0);
    expect(irpfA.incomeSummary.totalExempt).toBe(25); // Only Portfolio A's exempt gain on 6 shares (178 - 153 = 25)
    expect(irpfA.capitalGains.totals.totalDarfYear).toBe(0);

    // Check Portfolio B IRPF has its own isolated figures:
    // Profit = 30,000 - 20,000 = 10,000; - 1,500 carryover = 8,500 taxable; 15% = R$ 1,275 DARF!
    const irpfB = await (
      await getIrpfRoute(new Request(`http://localhost/api/portfolios/${portfolioBId}/irpf?year=2025`), {
        params: { id: portfolioBId },
      })
    ).json();
    expect(irpfB.capitalGains.initialCarryoverAcoes).toBe(1500);
    expect(irpfB.capitalGains.totals.totalDarfAcoes).toBe(1275);
    expect(irpfB.incomeSummary.totalExempt).toBe(9999);

    // Check Simulator keeps emergency reserve isolated from Portfolio A
    const simA = await (
      await simulatePortfolio(
        jsonReq(`http://localhost/api/portfolios/${portfolioAId}/simulate`, 'POST', {
          contributionAmount: 1000,
          brokerBalance: 50,
        }),
        { params: { id: portfolioAId } }
      )
    ).json();
    expect(simA.contributionAmount).toBe(1050);
    // Remaining in Portfolio A: 4 BBAS3 @ 28 = 112 + 0.00000005 BTC @ 500k = 0.025 -> total ~112.025 (Emergency Reserve 15000 excluded!)
    expect(simA.currentTotalValue).toBeLessThan(200);
  });
});
