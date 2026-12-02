import { describe, expect, it, vi } from 'vitest';
import Decimal from 'decimal.js';
import {
  annualToMonthlyCompoundRate,
  estimateFixedIncomeReturn,
  getFixedIncomeIRRate,
} from '../fixed-income';
import {
  normalizeTicker,
  resolveAssetEffectivePrice,
  resolveDividendYield,
  sumTrailing12mDividends,
} from '../market-utils';
import {
  composeFixedIncomeName,
  findB3RegistryEntry,
  isFixedIncomeSubtypeTaxExempt,
  searchBrazilianBanks,
} from '../cnpj-registry';
import {
  parseYahooChartPayload,
  resolveMarketQuote,
  type CacheRepository,
  type MarketProviderAdapter,
} from '../../market-data';

describe('B3 Market Data & Fixed Income Rules (b3-market-data skill)', () => {
  it('normalizes bbas3f to internal ticker BBAS3 and Yahoo symbol BBAS3.SA', () => {
    const result = normalizeTicker('  bbas3f ', 'ACOES_NACIONAIS');
    expect(result.ticker).toBe('BBAS3');
    expect(result.yahooSymbol).toBe('BBAS3.SA');
    expect(result.brapiSymbol).toBe('BBAS3');

    // Never infer class from ticker ending in 11
    const unitResult = normalizeTicker('TAEE11F', 'ACOES_NACIONAIS');
    expect(unitResult.ticker).toBe('TAEE11');
    expect(unitResult.yahooSymbol).toBe('TAEE11.SA');

    const btcResult = normalizeTicker('btc', 'CRIPTO');
    expect(btcResult.ticker).toBe('BTC');
    expect(btcResult.coinGeckoId).toBe('bitcoin');
    expect(btcResult.yahooSymbol).toBe('BTC-BRL');
  });

  it('calculates trailing 12m DY for FIIs and Stocks from Yahoo v8 events.dividends using decimal.js', () => {
    const now = new Date('2026-12-02T14:00:00Z');
    const nowSec = Math.floor(now.getTime() / 1000);

    // Mock 12 monthly FII dividends of R$ 0.80 each + 1 old dividend (> 1 year ago that must be ignored)
    const dividends: Record<string, { amount: number; date: number }> = {};
    for (let m = 1; m <= 12; m++) {
      const ts = nowSec - m * 29 * 24 * 3600;
      dividends[String(ts)] = { amount: 0.8, date: ts };
    }
    const oldTs = nowSec - 400 * 24 * 3600;
    dividends[String(oldTs)] = { amount: 0.8, date: oldTs };

    const parsedFii = parseYahooChartPayload(
      {
        chart: {
          result: [
            {
              meta: {
                regularMarketPrice: 98.0,
                longName: 'BTG Pactual Logística FII',
              },
              events: { dividends },
            },
          ],
        },
      },
      now
    );

    expect(parsedFii).not.toBeNull();
    expect(parsedFii?.price.toNumber()).toBe(98);
    expect(parsedFii?.name).toBe('BTG Pactual Logística FII');
    // 12 * 0.80 = 9.60 / 98.00 = 0.097959... (~9.80%)
    expect(parsedFii?.dividendYield12m?.toNumber()).toBeCloseTo(9.6 / 98, 6);

    // Stock with 4 quarterly dividends
    const stockSum = sumTrailing12mDividends(
      [
        { date: nowSec - 30 * 86400, amount: 0.45 },
        { date: nowSec - 120 * 86400, amount: 0.45 },
        { date: nowSec - 210 * 86400, amount: 0.45 },
        { date: nowSec - 300 * 86400, amount: 0.45 },
      ],
      now
    );
    expect(stockSum?.toNumber()).toBeCloseTo(1.8, 6);
  });

  it('returns graceful fallback with isStale: true when external provider fails or times out', async () => {
    const staleDate = new Date('2026-11-01T12:00:00Z');
    const mockCache: CacheRepository = {
      async get(ticker) {
        if (ticker === 'BBAS3') {
          return {
            ticker: 'BBAS3',
            price: new Decimal('28.45'),
            dividendYield12m: new Decimal('0.095'),
            source: 'YAHOO',
            updatedAt: staleDate,
          };
        }
        return null;
      },
      async upsert() {
        return new Date();
      },
    };

    const failingProvider: MarketProviderAdapter = {
      async fetchYahooQuote() {
        return null; // simulates timeout/failure
      },
      async fetchCoinGeckoPrice() {
        return null;
      },
      async fetchBrapiQuote() {
        return null;
      },
    };

    const quote = await resolveMarketQuote(
      { ticker: 'bbas3f', classType: 'ACOES_NACIONAIS' },
      {
        forceRefresh: true,
        now: new Date('2026-12-01T15:00:00Z'),
        provider: failingProvider,
        cache: mockCache,
      }
    );

    expect(quote.ticker).toBe('BBAS3');
    expect(quote.price.toNumber()).toBe(28.45);
    expect(quote.isStale).toBe(true);
    expect(quote.source).toBe('CACHE');
    expect(quote.updatedAt).toEqual(staleDate);
  });

  it('bypasses fresh cache TTL when forceRefresh is true and persists new Yahoo quote', async () => {
    const now = new Date('2026-12-02T14:00:00Z');
    const recentDate = new Date(now.getTime() - 2 * 60 * 1000); // 2 mins ago (within 15m TTL)
    let cachedRow: {
      ticker: string;
      price: Decimal;
      dividendYield12m: Decimal | null;
      source: string;
      updatedAt: Date;
    } = {
      ticker: 'BTLG11',
      price: new Decimal('95.00'),
      dividendYield12m: new Decimal('0.09'),
      source: 'BRAPI',
      updatedAt: recentDate,
    };

    const mockCache: CacheRepository = {
      async get() {
        return cachedRow;
      },
      async upsert(data) {
        cachedRow = {
          ticker: data.ticker,
          price: data.price,
          dividendYield12m: data.dividendYield12m,
          source: data.source,
          updatedAt: now,
        };
        return now;
      },
    };

    const fetchYahooQuote = vi.fn(async () => ({
      price: new Decimal('98.50'),
      dividendYield12m: new Decimal('0.0985'),
      name: 'BTG Pactual Logística FII',
      source: 'YAHOO' as const,
    }));

    const provider: MarketProviderAdapter = {
      fetchYahooQuote,
      fetchCoinGeckoPrice: async () => null,
      fetchBrapiQuote: async () => null,
    };

    // Without forceRefresh -> serves fresh cache without hitting API
    const fromCache = await resolveMarketQuote(
      { ticker: 'BTLG11', classType: 'FIIS' },
      { forceRefresh: false, now, provider, cache: mockCache }
    );
    expect(fromCache.price.toNumber()).toBe(95);
    expect(fetchYahooQuote).not.toHaveBeenCalled();

    // With forceRefresh -> bypasses TTL and fetches fresh Yahoo quote + DY 12m
    const refreshed = await resolveMarketQuote(
      { ticker: 'BTLG11', classType: 'FIIS' },
      { forceRefresh: true, now, provider, cache: mockCache }
    );
    expect(fetchYahooQuote).toHaveBeenCalledWith('BTLG11.SA');
    expect(refreshed.price.toNumber()).toBe(98.5);
    expect(refreshed.dividendYield12m?.toNumber()).toBe(0.0985);
    expect(refreshed.source).toBe('YAHOO');
  });

  it('gives absolute priority to manualPrice and manualDY over API values and restores automatic values when cleared', () => {
    // 1. Manual Price set -> takes priority over Yahoo quote
    const manualPriceActive = resolveAssetEffectivePrice({
      manualPrice: '101.50',
      marketQuote: { price: new Decimal('98.00'), source: 'YAHOO', isStale: false },
      lastLedgerUnitPrice: '96.20',
    });
    expect(manualPriceActive.source).toBe('MANUAL');
    expect(manualPriceActive.price.toNumber()).toBe(101.5);

    // 2. Manual Price cleared (null) -> immediately restores Yahoo automatic price
    const restoredPrice = resolveAssetEffectivePrice({
      manualPrice: null,
      marketQuote: { price: new Decimal('98.00'), source: 'YAHOO', isStale: false },
      lastLedgerUnitPrice: '96.20',
    });
    expect(restoredPrice.source).toBe('YAHOO');
    expect(restoredPrice.price.toNumber()).toBe(98);

    // 3. Manual DY set -> takes priority
    const manualActive = resolveDividendYield({
      manualDY: '0.105',
      trailing12mSum: '2.50',
      currentPrice: '28.00',
      providerDY: '0.08',
    });
    expect(manualActive.source).toBe('MANUAL');
    expect(manualActive.value?.toNumber()).toBe(0.105);

    // 4. Manual DY cleared (null) -> restores automatic API DY immediately
    const restoredAuto = resolveDividendYield({
      manualDY: null,
      providerDY: '0.0985',
    });
    expect(restoredAuto.source).toBe('MARKET');
    expect(restoredAuto.value?.toNumber()).toBe(0.0985);

    // 5. Sanity check rejects > 50% (e.g. Yahoo scaling bug returning 9.5 instead of 0.095)
    const absurd = resolveDividendYield({
      manualDY: null,
      providerDY: '9.5',
    });
    expect(absurd.value).toBeNull();
    expect(absurd.source).toBe('UNAVAILABLE');
  });

  it('resolves Brazilian B3 CNPJ registry, bank issuers, LCA tax exemption, and composed Fixed Income names', () => {
    const bbdc = findB3RegistryEntry('bbdc4f');
    expect(bbdc?.ticker).toBe('BBDC4');
    expect(bbdc?.cnpj).toBe('60.746.948/0001-12');

    const btlg = findB3RegistryEntry('BTLG11');
    expect(btlg?.cnpj).toBe('11.839.593/0001-09');
    expect(btlg?.classType).toBe('FIIS');

    expect(isFixedIncomeSubtypeTaxExempt('LCA')).toBe(true);
    expect(isFixedIncomeSubtypeTaxExempt('LCI')).toBe(true);
    expect(isFixedIncomeSubtypeTaxExempt('CDB')).toBe(false);
    expect(isFixedIncomeSubtypeTaxExempt('TESOURO')).toBe(false);

    const banks = searchBrazilianBanks('votorantim');
    expect(banks[0]?.name).toBe('Banco Votorantim');
    expect(banks[0]?.cnpj).toBe('59.588.111/0001-03');

    const composed = composeFixedIncomeName({
      subtype: 'LCA',
      issuerName: 'Banco Votorantim',
      indexer: 'PRE',
      contractedRate: 14.42,
      maturityDate: '2030-11-18',
    });
    expect(composed).toBe('LCA Banco Votorantim 14,42% Pré (18/11/2030)');
  });

  it('converts annual fixed income rate to compound monthly rate (12% a.a. -> ~0.9489% a.m., never 1.00%)', () => {
    const monthly = annualToMonthlyCompoundRate('0.12');
    expect(monthly.toNumber()).toBeCloseTo(0.00948879, 6);
    expect(monthly.toNumber()).not.toBeCloseTo(0.01, 3);
  });

  it('differentiates tax-exempt titles (LCI/LCA 0% IR) from taxable titles (CDB & Tesouro Selic regressive IR)', () => {
    expect(getFixedIncomeIRRate(true, 100).toNumber()).toBe(0);
    expect(getFixedIncomeIRRate(false, 100).toNumber()).toBe(0.225);
    expect(getFixedIncomeIRRate(false, 250).toNumber()).toBe(0.2);
    expect(getFixedIncomeIRRate(false, 500).toNumber()).toBe(0.175);
    expect(getFixedIncomeIRRate(false, 800).toNumber()).toBe(0.15);

    const macro = { cdiRateAnnual: '0.12', ipcaRateAnnual: '0.045', useRealIpcaForIncome: false };
    const refDate = new Date('2026-12-01');

    // LCI 100% CDI (isenta): gross = 12%, IR = 0%, net = 12% -> ~0.9489% a.m.
    const lci = estimateFixedIncomeReturn({
      details: { indexer: 'CDI', contractedRate: 100, applicationDate: '2026-10-01' },
      currentValue: '10000',
      isTaxExempt: true,
      macroRates: macro,
      referenceDate: refDate,
    });
    expect(lci.irRate.toNumber()).toBe(0);
    expect(lci.netAnnualRate.toNumber()).toBeCloseTo(0.12, 6);
    expect(lci.estimatedMonthlyIncome.toNumber()).toBeCloseTo(94.89, 2);

    // CDB 100% CDI with 61 days (<=180d -> 22.5% IR): gross = 12%, net = 9.3%
    const cdbShort = estimateFixedIncomeReturn({
      details: { indexer: 'CDI', contractedRate: 100, applicationDate: '2026-10-01' },
      currentValue: '10000',
      isTaxExempt: false,
      macroRates: macro,
      referenceDate: refDate,
    });
    expect(cdbShort.irRate.toNumber()).toBe(0.225);
    expect(cdbShort.netAnnualRate.toNumber()).toBeCloseTo(0.093, 6);
    expect(cdbShort.estimatedMonthlyIncome.toNumber()).toBeLessThan(lci.estimatedMonthlyIncome.toNumber());

    // Tesouro Selic + 0.05% (taxable, >720d -> 15% IR)
    const selic = estimateFixedIncomeReturn({
      details: { indexer: 'SELIC', contractedRate: 0.05, applicationDate: '2024-01-01' },
      currentValue: '10000',
      isTaxExempt: false,
      macroRates: macro,
      referenceDate: refDate,
    });
    expect(selic.irRate.toNumber()).toBe(0.15);
    expect(selic.grossAnnualRate.toNumber()).toBeGreaterThan(0.12);
    expect(selic.estimatedMonthlyIncome.toNumber()).toBeGreaterThan(80);
  });

  it('respects exact regressive IR day boundaries (180/181/360/361/720/721) and IPCA nominal vs real toggle', () => {
    expect(getFixedIncomeIRRate(false, 180).toNumber()).toBe(0.225);
    expect(getFixedIncomeIRRate(false, 181).toNumber()).toBe(0.2);
    expect(getFixedIncomeIRRate(false, 360).toNumber()).toBe(0.2);
    expect(getFixedIncomeIRRate(false, 361).toNumber()).toBe(0.175);
    expect(getFixedIncomeIRRate(false, 720).toNumber()).toBe(0.175);
    expect(getFixedIncomeIRRate(false, 721).toNumber()).toBe(0.15);

    // Calendar-date day count immunity (2026-01-01 to 2026-06-30 = 180d -> 22.5%; 2026-07-01 = 181d -> 20%)
    const cdbDay180 = estimateFixedIncomeReturn({
      details: { indexer: 'PRE', contractedRate: 12, applicationDate: '2026-01-01' },
      currentValue: '10000',
      isTaxExempt: false,
      macroRates: { cdiRateAnnual: '0.1325', ipcaRateAnnual: '0.045', useRealIpcaForIncome: false },
      referenceDate: new Date('2026-06-30T22:00:00-03:00'),
    });
    expect(cdbDay180.irRate.toNumber()).toBe(0.225);

    const cdbDay181 = estimateFixedIncomeReturn({
      details: { indexer: 'PRE', contractedRate: 12, applicationDate: '2026-01-01' },
      currentValue: '10000',
      isTaxExempt: false,
      macroRates: { cdiRateAnnual: '0.1325', ipcaRateAnnual: '0.045', useRealIpcaForIncome: false },
      referenceDate: new Date('2026-07-01T00:05:00-03:00'),
    });
    expect(cdbDay181.irRate.toNumber()).toBe(0.2);

    // IPCA + 6% nominal vs real
    const ipcaNominal = estimateFixedIncomeReturn({
      details: { indexer: 'IPCA', contractedRate: 6, applicationDate: '2020-01-01' },
      currentValue: '10000',
      isTaxExempt: false,
      macroRates: { cdiRateAnnual: '0.1325', ipcaRateAnnual: '0.05', useRealIpcaForIncome: false },
      referenceDate: new Date('2026-01-01'),
    });
    // (1.05 * 1.06) - 1 = 0.113
    expect(ipcaNominal.grossAnnualRate.toNumber()).toBeCloseTo(0.113, 6);

    const ipcaReal = estimateFixedIncomeReturn({
      details: { indexer: 'IPCA', contractedRate: 6, applicationDate: '2020-01-01' },
      currentValue: '10000',
      isTaxExempt: false,
      macroRates: { cdiRateAnnual: '0.1325', ipcaRateAnnual: '0.05', useRealIpcaForIncome: true },
      referenceDate: new Date('2026-01-01'),
    });
    expect(ipcaReal.grossAnnualRate.toNumber()).toBeCloseTo(0.06, 6);
  });
});
