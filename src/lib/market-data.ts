import Decimal from 'decimal.js';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import {
  getQuoteTtlMs,
  normalizeTicker,
  resolveDividendYield,
  sumTrailing12mDividends,
  type DividendEventInput,
} from './domain/market-utils';
import type { AssetClassType } from './domain/types';

export interface MarketQuoteResult {
  ticker: string;
  name?: string | null;
  price: Decimal;
  dividendYield12m: Decimal | null;
  source: 'YAHOO' | 'COINGECKO' | 'BRAPI' | 'CACHE' | 'MANUAL' | 'LEDGER_FALLBACK';
  isStale: boolean;
  updatedAt: Date | null;
}

export interface QuoteFetchRequest {
  ticker: string;
  classType: AssetClassType;
  manualPrice?: Decimal.Value | null;
  lastLedgerUnitPrice?: Decimal.Value | null;
}

export interface ExternalQuotePayload {
  price: Decimal;
  dividendYield12m: Decimal | null;
  name?: string | null;
  source: 'YAHOO' | 'COINGECKO' | 'BRAPI';
}

export interface MarketProviderAdapter {
  fetchYahooQuote: (symbol: string) => Promise<ExternalQuotePayload | null>;
  fetchCoinGeckoPrice: (coinGeckoId: string) => Promise<ExternalQuotePayload | null>;
  fetchBrapiQuote: (symbol: string, token: string) => Promise<ExternalQuotePayload | null>;
}

const REQUEST_TIMEOUT_MS = 5000;
const MAX_CONCURRENCY = 5;

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// In-memory deduplication map for concurrent requests to the same ticker
const inFlightRequests = new Map<string, Promise<MarketQuoteResult>>();

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        previousClose?: number;
        chartPreviousClose?: number;
        longName?: string;
        shortName?: string;
        currency?: string;
      };
      events?: {
        dividends?: Record<string, { amount?: number; date?: number }>;
      };
    }>;
    error?: { code?: string; description?: string } | null;
  };
}

/**
 * Pure parser for Yahoo Finance v8 chart JSON payload.
 * Extracts regularMarketPrice, longName/shortName, and trailing 12m Dividend Yield
 * computed from real `events.dividends` using decimal.js.
 */
export function parseYahooChartPayload(
  json: YahooChartResponse,
  now: Date = new Date()
): ExternalQuotePayload | null {
  const result = json?.chart?.result?.[0];
  if (!result?.meta) return null;

  const rawPrice =
    result.meta.regularMarketPrice ??
    result.meta.previousClose ??
    result.meta.chartPreviousClose;

  if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice) || rawPrice <= 0) {
    return null;
  }

  const price = new Decimal(rawPrice);
  const rawDivMap = result.events?.dividends;
  const dividendEvents: DividendEventInput[] = rawDivMap
    ? Object.values(rawDivMap)
        .filter((d) => typeof d?.date === 'number' && typeof d?.amount === 'number')
        .map((d) => ({
          date: d.date as number,
          amount: d.amount as number,
        }))
    : [];

  const trailing12mSum = sumTrailing12mDividends(dividendEvents, now);
  const resolvedDY = resolveDividendYield({
    trailing12mSum,
    currentPrice: price,
  });

  return {
    price,
    dividendYield12m: resolvedDY.value,
    name: result.meta.longName || result.meta.shortName || null,
    source: 'YAHOO',
  };
}

async function fetchYahooChartDirect(
  symbol: string,
  includeDividends = true
): Promise<ExternalQuotePayload | null> {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  const query = includeDividends
    ? 'range=1y&interval=1d&events=div'
    : 'range=5d&interval=1d';

  let lastReason = '';

  for (const host of hosts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'application/json',
        },
        cache: 'no-store',
      });

      if (!res.ok) {
        lastReason = `HTTP ${res.status} (${host})`;
        continue;
      }

      const json = (await res.json()) as YahooChartResponse;
      const parsed = parseYahooChartPayload(json);
      if (parsed) {
        return parsed;
      }
      lastReason = `Resposta vazia/inválida (${host})`;
    } catch (err) {
      lastReason = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timer);
    }
  }

  console.warn(`[market-data] Yahoo v8 chart falhou para ${symbol}: ${lastReason}`);
  return null;
}

async function defaultFetchYahooQuote(symbol: string): Promise<ExternalQuotePayload | null> {
  // 1. Primary: direct Yahoo v8 chart API (single request returns regularMarketPrice + longName + 12m events.dividends)
  const direct = await fetchYahooChartDirect(symbol, !symbol.endsWith('-BRL') && !symbol.endsWith('-USD'));
  if (direct) return direct;

  // 2. If crypto ticker ending in -BRL failed on Yahoo, try {BASE}-USD * USDBRL=X
  if (symbol.endsWith('-BRL')) {
    const base = symbol.slice(0, -4);
    const [usdAsset, fx] = await Promise.all([
      fetchYahooChartDirect(`${base}-USD`, false),
      fetchYahooChartDirect('USDBRL=X', false),
    ]);
    if (usdAsset && fx) {
      return {
        price: usdAsset.price.mul(fx.price),
        dividendYield12m: null,
        name: usdAsset.name,
        source: 'YAHOO',
      };
    }
  }

  return null;
}

async function defaultFetchCoinGeckoPrice(
  coinGeckoId: string
): Promise<ExternalQuotePayload | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coinGeckoId)}&vs_currencies=brl`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      console.warn(`[market-data] CoinGecko falhou para ${coinGeckoId}: HTTP ${res.status}`);
      return null;
    }
    const data = (await res.json()) as Record<string, { brl?: number }>;
    const brlPrice = data?.[coinGeckoId]?.brl;
    if (typeof brlPrice !== 'number' || brlPrice <= 0) return null;
    return {
      price: new Decimal(brlPrice),
      dividendYield12m: null,
      source: 'COINGECKO',
    };
  } catch (err) {
    console.warn(
      `[market-data] Erro CoinGecko para ${coinGeckoId}:`,
      err instanceof Error ? err.message : err
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function defaultFetchBrapiQuote(
  symbol: string,
  token: string
): Promise<ExternalQuotePayload | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const url = `https://brapi.dev/api/quote/${encodeURIComponent(symbol)}?token=${encodeURIComponent(token)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      console.warn(`[market-data] Brapi falhou para ${symbol}: HTTP ${res.status}`);
      return null;
    }
    const data = (await res.json()) as {
      results?: {
        regularMarketPrice?: number;
        longName?: string;
        shortName?: string;
      }[];
    };
    const first = data?.results?.[0];
    if (!first || typeof first.regularMarketPrice !== 'number' || first.regularMarketPrice <= 0) {
      return null;
    }
    return {
      price: new Decimal(first.regularMarketPrice),
      dividendYield12m: null,
      name: first.longName || first.shortName || null,
      source: 'BRAPI',
    };
  } catch (err) {
    console.warn(
      `[market-data] Erro Brapi para ${symbol}:`,
      err instanceof Error ? err.message : err
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const defaultMarketProvider: MarketProviderAdapter = {
  fetchYahooQuote: defaultFetchYahooQuote,
  fetchCoinGeckoPrice: defaultFetchCoinGeckoPrice,
  fetchBrapiQuote: defaultFetchBrapiQuote,
};

export interface CacheRepository {
  get: (ticker: string) => Promise<{
    ticker: string;
    price: Decimal;
    dividendYield12m: Decimal | null;
    source: string;
    updatedAt: Date;
  } | null>;
  upsert: (data: {
    ticker: string;
    price: Decimal;
    dividendYield12m: Decimal | null;
    source: string;
  }) => Promise<Date>;
}

const prismaCacheRepo: CacheRepository = {
  async get(ticker) {
    const row = await prisma.marketQuoteCache.findUnique({ where: { ticker } });
    if (!row) return null;
    return {
      ticker: row.ticker,
      price: new Decimal(row.price.toString()),
      dividendYield12m: row.dividendYield12m
        ? new Decimal(row.dividendYield12m.toString())
        : null,
      source: row.source,
      updatedAt: row.updatedAt,
    };
  },
  async upsert(data) {
    const row = await prisma.marketQuoteCache.upsert({
      where: { ticker: data.ticker },
      create: {
        ticker: data.ticker,
        price: new Prisma.Decimal(data.price.toString()),
        dividendYield12m: data.dividendYield12m
          ? new Prisma.Decimal(data.dividendYield12m.toString())
          : null,
        currency: 'BRL',
        source: data.source,
      },
      update: {
        price: new Prisma.Decimal(data.price.toString()),
        dividendYield12m: data.dividendYield12m
          ? new Prisma.Decimal(data.dividendYield12m.toString())
          : null,
        source: data.source,
      },
    });
    return row.updatedAt;
  },
};

/**
 * Resolves a single asset quote using the strict fallback chain:
 * 1. Fresh cache (within TTL unless forceRefresh = true)
 * 2. Primary API (Yahoo v8 chart for B3/Intl, CoinGecko for Crypto)
 * 3. Secondary API (Brapi if BRAPI_TOKEN set; Yahoo for Crypto)
 * 4. Stale SQLite MarketQuoteCache (isStale: true)
 * 5. manualPrice (source: 'MANUAL')
 * 6. lastLedgerUnitPrice (source: 'LEDGER_FALLBACK')
 */
export async function resolveMarketQuote(
  req: QuoteFetchRequest,
  options?: {
    forceRefresh?: boolean;
    now?: Date;
    provider?: MarketProviderAdapter;
    cache?: CacheRepository;
    skipExternalFetch?: boolean;
  }
): Promise<MarketQuoteResult> {
  const now = options?.now ?? new Date();
  const provider = options?.provider ?? defaultMarketProvider;
  const cache = options?.cache ?? prismaCacheRepo;
  const normalized = normalizeTicker(req.ticker, req.classType);

  // Renda Fixa NEVER calls external APIs
  if (req.classType === 'RENDA_FIXA') {
    const fallbackPrice = req.manualPrice
      ? new Decimal(req.manualPrice)
      : req.lastLedgerUnitPrice
        ? new Decimal(req.lastLedgerUnitPrice)
        : new Decimal(0);
    return {
      ticker: normalized.ticker,
      price: fallbackPrice,
      dividendYield12m: null,
      source: 'MANUAL',
      isStale: false,
      updatedAt: null,
    };
  }

  const cached = await cache.get(normalized.ticker);
  const ttlMs = getQuoteTtlMs(req.classType, now);

  if (
    cached &&
    cached.source !== 'MANUAL' &&
    !options?.forceRefresh &&
    now.getTime() - cached.updatedAt.getTime() <= ttlMs
  ) {
    return {
      ticker: normalized.ticker,
      price: cached.price,
      dividendYield12m: cached.dividendYield12m,
      source:
        cached.source === 'YAHOO' ||
        cached.source === 'COINGECKO' ||
        cached.source === 'BRAPI'
          ? cached.source
          : 'CACHE',
      isStale: false,
      updatedAt: cached.updatedAt,
    };
  }

  // Try external APIs unless skipExternalFetch
  if (!options?.skipExternalFetch) {
    let fetched: ExternalQuotePayload | null = null;

    if (req.classType === 'CRIPTO') {
      if (normalized.coinGeckoId) {
        fetched = await provider.fetchCoinGeckoPrice(normalized.coinGeckoId);
      }
      if (!fetched && normalized.yahooSymbol) {
        fetched = await provider.fetchYahooQuote(normalized.yahooSymbol);
      }
    } else {
      if (normalized.yahooSymbol) {
        fetched = await provider.fetchYahooQuote(normalized.yahooSymbol);
      }
      const brapiToken = process.env.BRAPI_TOKEN;
      if (!fetched && brapiToken && normalized.brapiSymbol) {
        fetched = await provider.fetchBrapiQuote(normalized.brapiSymbol, brapiToken);
      }
    }

    if (fetched && fetched.price.gt(0)) {
      const updatedAt = await cache.upsert({
        ticker: normalized.ticker,
        price: fetched.price,
        dividendYield12m: fetched.dividendYield12m,
        source: fetched.source,
      });
      return {
        ticker: normalized.ticker,
        name: fetched.name ?? null,
        price: fetched.price,
        dividendYield12m: fetched.dividendYield12m,
        source: fetched.source,
        isStale: false,
        updatedAt,
      };
    }
  }

  // Fallback 3: Stale cache (only external API cached quotes)
  if (cached && cached.source !== 'MANUAL') {
    return {
      ticker: normalized.ticker,
      price: cached.price,
      dividendYield12m: cached.dividendYield12m,
      source: 'CACHE',
      isStale: true,
      updatedAt: cached.updatedAt,
    };
  }

  // Fallback 4: Manual price
  if (req.manualPrice !== null && req.manualPrice !== undefined) {
    const manual = new Decimal(req.manualPrice);
    if (manual.gt(0)) {
      return {
        ticker: normalized.ticker,
        price: manual,
        dividendYield12m: null,
        source: 'MANUAL',
        isStale: false,
        updatedAt: null,
      };
    }
  }

  // Fallback 5: Last ledger unitPrice
  if (req.lastLedgerUnitPrice !== null && req.lastLedgerUnitPrice !== undefined) {
    const ledgerPrice = new Decimal(req.lastLedgerUnitPrice);
    if (ledgerPrice.gt(0)) {
      return {
        ticker: normalized.ticker,
        price: ledgerPrice,
        dividendYield12m: null,
        source: 'LEDGER_FALLBACK',
        isStale: true,
        updatedAt: null,
      };
    }
  }

  return {
    ticker: normalized.ticker,
    price: new Decimal(0),
    dividendYield12m: null,
    source: 'MANUAL',
    isStale: true,
    updatedAt: null,
  };
}

/**
 * Batch market quote loader with in-memory request deduplication and bounded concurrency (max 5).
 */
export async function fetchMarketQuotesBatch(
  requests: QuoteFetchRequest[],
  options?: {
    forceRefresh?: boolean;
    skipExternalFetch?: boolean;
    provider?: MarketProviderAdapter;
    cache?: CacheRepository;
  }
): Promise<Map<string, MarketQuoteResult>> {
  const results = new Map<string, MarketQuoteResult>();

  const uniqueList: QuoteFetchRequest[] = [];
  const seenKeys = new Set<string>();
  for (const r of requests) {
    const norm = normalizeTicker(r.ticker, r.classType).ticker;
    const key = `${r.classType}:${norm}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueList.push({ ...r, ticker: norm });
    }
  }

  for (let i = 0; i < uniqueList.length; i += MAX_CONCURRENCY) {
    const chunk = uniqueList.slice(i, i + MAX_CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map((item) => {
        const dedupeKey = `${item.classType}:${item.ticker}:${options?.forceRefresh ? 'force' : 'normal'}`;
        if (!options?.provider && !options?.cache) {
          const existing = inFlightRequests.get(dedupeKey);
          if (existing) return existing;
        }

        const promise = resolveMarketQuote(item, options).finally(() => {
          inFlightRequests.delete(dedupeKey);
        });

        if (!options?.provider && !options?.cache) {
          inFlightRequests.set(dedupeKey, promise);
        }
        return promise;
      })
    );

    settled.forEach((outcome, idx) => {
      const req = chunk[idx];
      if (outcome.status === 'fulfilled') {
        results.set(`${req.classType}:${req.ticker}`, outcome.value);
      } else {
        console.warn(
          `[market-data] Erro no lote para ${req.ticker}:`,
          outcome.reason instanceof Error ? outcome.reason.message : outcome.reason
        );
        results.set(`${req.classType}:${req.ticker}`, {
          ticker: req.ticker,
          price: new Decimal(req.manualPrice ?? req.lastLedgerUnitPrice ?? 0),
          dividendYield12m: null,
          source: 'MANUAL',
          isStale: true,
          updatedAt: null,
        });
      }
    });
  }

  return results;
}
