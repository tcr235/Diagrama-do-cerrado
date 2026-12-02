import Decimal from 'decimal.js';
import type { AssetClassType } from './types';

export const COINGECKO_ID_MAP: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  USDT: 'tether',
  USDC: 'usd-coin',
  BNB: 'binancecoin',
  ADA: 'cardano',
  XRP: 'ripple',
  LINK: 'chainlink',
  DOT: 'polkadot',
  MATIC: 'matic-network',
  POL: 'polygon-ecosystem-token',
};

export interface NormalizedTickerInfo {
  ticker: string;
  yahooSymbol: string | null;
  coinGeckoId: string | null;
  brapiSymbol: string | null;
}

/**
 * Normalizes Brazilian B3 tickers (including removing fractional suffix 'F'),
 * crypto tickers, and international tickers strictly respecting classType.
 */
export function normalizeTicker(
  rawTicker: string,
  classType: AssetClassType
): NormalizedTickerInfo {
  const cleaned = rawTicker.trim().toUpperCase();

  if (classType === 'RENDA_FIXA') {
    return {
      ticker: cleaned,
      yahooSymbol: null,
      coinGeckoId: null,
      brapiSymbol: null,
    };
  }

  if (classType === 'ACOES_NACIONAIS' || classType === 'FIIS') {
    // Strip trailing '.SA' if user typed it
    const withoutSa = cleaned.endsWith('.SA') ? cleaned.slice(0, -3) : cleaned;
    // Strip B3 fractional market suffix 'F' (e.g. BBAS3F -> BBAS3, WEGE3F -> WEGE3, TAEE11F -> TAEE11)
    const standardTicker = withoutSa.replace(/^([A-Z]{4}\d{1,2})F$/, '$1');
    return {
      ticker: standardTicker,
      yahooSymbol: `${standardTicker}.SA`,
      coinGeckoId: null,
      brapiSymbol: standardTicker,
    };
  }

  if (classType === 'CRIPTO') {
    const baseTicker = cleaned.replace(/-BRL$|-USD$/, '');
    return {
      ticker: baseTicker,
      yahooSymbol: `${baseTicker}-BRL`,
      coinGeckoId: COINGECKO_ID_MAP[baseTicker] ?? null,
      brapiSymbol: null,
    };
  }

  // INTERNACIONAL: can be B3 ETF like IVVB11 or US stock like AAPL / VOO
  if (/^[A-Z]{4}\d{1,2}$/.test(cleaned)) {
    return {
      ticker: cleaned,
      yahooSymbol: `${cleaned}.SA`,
      coinGeckoId: null,
      brapiSymbol: cleaned,
    };
  }

  return {
    ticker: cleaned,
    yahooSymbol: cleaned,
    coinGeckoId: null,
    brapiSymbol: null,
  };
}

/**
 * Checks whether B3 trading session is open in America/Sao_Paulo timezone
 * (Monday to Friday, 10:00 to 18:00 BRT).
 */
export function isB3MarketOpen(now: Date = new Date()): boolean {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');

  if (weekday === 'Sat' || weekday === 'Sun') {
    return false;
  }

  return hour >= 10 && hour < 18;
}

/**
 * Returns cache TTL in milliseconds according to asset class and B3 trading hours.
 */
export function getQuoteTtlMs(
  classType: AssetClassType,
  now: Date = new Date()
): number {
  const FIFTEEN_MINUTES = 15 * 60 * 1000;
  const SIXTY_MINUTES = 60 * 60 * 1000;

  if (classType === 'CRIPTO') {
    return FIFTEEN_MINUTES;
  }

  return isB3MarketOpen(now) ? FIFTEEN_MINUTES : SIXTY_MINUTES;
}

export interface DividendEventInput {
  /** Unix timestamp in seconds (as returned by Yahoo v8 chart) or Date/ms */
  date: number | Date;
  amount: Decimal.Value;
}

/**
 * Sums actual dividend events paid within the trailing 365 days using decimal.js.
 * Works accurately for both Brazilian stocks and FIIs where trailingAnnualDividendYield is often null/broken.
 */
export function sumTrailing12mDividends(
  events: DividendEventInput[],
  now: Date = new Date()
): Decimal | null {
  if (!events || events.length === 0) return null;

  const nowMs = now.getTime();
  // Use 366 days window to avoid losing the 12th monthly FII dividend due to timezone/leap boundaries
  const windowStartMs = nowMs - 366 * 24 * 60 * 60 * 1000;

  let total = new Decimal(0);
  let matchedCount = 0;

  for (const ev of events) {
    const evMs =
      ev.date instanceof Date
        ? ev.date.getTime()
        : ev.date < 1e12
          ? ev.date * 1000
          : ev.date;

    if (evMs >= windowStartMs && evMs <= nowMs + 24 * 60 * 60 * 1000) {
      const amt = new Decimal(ev.amount || 0);
      if (amt.gt(0)) {
        total = total.plus(amt);
        matchedCount += 1;
      }
    }
  }

  return matchedCount > 0 ? total : null;
}

export interface ResolvedAssetPrice {
  price: Decimal;
  source: string;
  isStale: boolean;
}

/**
 * Resolves effective unit price for a variable-income / crypto asset:
 * 1. Explicit manualPrice override (if > 0) takes absolute priority (source: 'MANUAL')
 * 2. External market quote (Yahoo / Brapi / CoinGecko / Cache) — restored automatically when manualPrice is null
 * 3. Last ledger unitPrice fallback
 */
export function resolveAssetEffectivePrice(params: {
  manualPrice?: Decimal.Value | null;
  marketQuote?: {
    price: Decimal;
    source: string;
    isStale: boolean;
  } | null;
  lastLedgerUnitPrice?: Decimal.Value | null;
}): ResolvedAssetPrice {
  if (params.manualPrice !== null && params.manualPrice !== undefined) {
    const manual = new Decimal(params.manualPrice);
    if (manual.gt(0)) {
      return {
        price: manual,
        source: 'MANUAL',
        isStale: false,
      };
    }
  }

  if (params.marketQuote && params.marketQuote.price.gt(0)) {
    return {
      price: params.marketQuote.price,
      source: params.marketQuote.source,
      isStale: params.marketQuote.isStale,
    };
  }

  if (params.lastLedgerUnitPrice !== null && params.lastLedgerUnitPrice !== undefined) {
    const ledger = new Decimal(params.lastLedgerUnitPrice);
    if (ledger.gt(0)) {
      return {
        price: ledger,
        source: 'LEDGER_FALLBACK',
        isStale: true,
      };
    }
  }

  return {
    price: new Decimal(0),
    source: 'MANUAL',
    isStale: true,
  };
}

export interface ResolvedDividendYield {
  value: Decimal | null;
  source: 'MANUAL' | 'MARKET' | 'UNAVAILABLE';
}

/**
 * Safely resolves annual Dividend Yield (stored as decimal fraction, e.g. 0.095 = 9.5%).
 * Priority:
 * 1. manualDY (absolute precedence)
 * 2. trailing12mSum / currentPrice (real dividend events sum)
 * 3. providerDY (sanity checked: 0 <= dy <= 0.50)
 * 4. null (explicitly unavailable, never silently coerced to 0)
 */
export function resolveDividendYield(params: {
  manualDY?: Decimal.Value | null;
  trailing12mSum?: Decimal.Value | null;
  currentPrice?: Decimal.Value | null;
  providerDY?: Decimal.Value | null;
}): ResolvedDividendYield {
  if (params.manualDY !== null && params.manualDY !== undefined) {
    const manual = new Decimal(params.manualDY);
    if (manual.gte(0)) {
      return { value: manual, source: 'MANUAL' };
    }
  }

  if (
    params.trailing12mSum !== null &&
    params.trailing12mSum !== undefined &&
    params.currentPrice !== null &&
    params.currentPrice !== undefined
  ) {
    const sum = new Decimal(params.trailing12mSum);
    const price = new Decimal(params.currentPrice);
    if (sum.gt(0) && price.gt(0)) {
      const computed = sum.div(price);
      if (computed.lte('0.50')) {
        return { value: computed, source: 'MARKET' };
      }
    }
  }

  if (params.providerDY !== null && params.providerDY !== undefined) {
    const provider = new Decimal(params.providerDY);
    // Sanity check: Yahoo Finance sometimes returns 9.5 instead of 0.095 or extreme distortions > 50%
    if (provider.gte(0) && provider.lte('0.50')) {
      return { value: provider, source: 'MARKET' };
    }
  }

  return { value: null, source: 'UNAVAILABLE' };
}
