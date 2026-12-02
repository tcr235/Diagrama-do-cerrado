import { NextResponse } from 'next/server';
import { normalizeTicker } from '@/lib/domain/market-utils';
import {
  findB3RegistryEntry,
  searchB3Registry,
  searchBrazilianBanks,
  searchCryptoCatalog,
} from '@/lib/domain/cnpj-registry';
import { searchTesouroDireto } from '@/lib/tesouro-direto';
import { resolveMarketQuote } from '@/lib/market-data';
import type { AssetClassType } from '@/lib/domain/types';

export const dynamic = 'force-dynamic';

const VALID_CLASSES: AssetClassType[] = [
  'RENDA_FIXA',
  'ACOES_NACIONAIS',
  'FIIS',
  'CRIPTO',
  'INTERNACIONAL',
];

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') ?? '').trim();
    const classParam = (searchParams.get('classType') ?? 'ACOES_NACIONAIS') as AssetClassType;
    const classType: AssetClassType = VALID_CLASSES.includes(classParam)
      ? classParam
      : 'ACOES_NACIONAIS';

    if (classType === 'RENDA_FIXA') {
      const [tesouroBonds, bankIssuers] = await Promise.all([
        searchTesouroDireto(q, 15),
        Promise.resolve(searchBrazilianBanks(q, 12)),
      ]);

      return NextResponse.json({
        classType,
        query: q,
        tesouroBonds,
        bankIssuers,
      });
    }

    if (classType === 'CRIPTO') {
      const suggestions = searchCryptoCatalog(q, 8);
      const norm = normalizeTicker(q, 'CRIPTO');
      const exactCatalog = suggestions.find((c) => c.ticker === norm.ticker);

      let exactMatch = null;
      if (q.length >= 2 && (exactCatalog || norm.coinGeckoId)) {
        const quote = await resolveMarketQuote({
          ticker: norm.ticker,
          classType: 'CRIPTO',
        });
        if (quote.price.gt(0) || exactCatalog) {
          exactMatch = {
            ticker: norm.ticker,
            name: exactCatalog?.name ?? quote.name ?? norm.ticker,
            cnpj: null,
            price: quote.price.gt(0) ? quote.price.toDecimalPlaces(2).toNumber() : null,
            dividendYield12m: null,
            quoteSource: quote.price.gt(0) ? quote.source : null,
            isStale: quote.isStale,
            updatedAt: quote.updatedAt ? quote.updatedAt.toISOString() : null,
          };
        }
      }

      return NextResponse.json({
        classType,
        query: q,
        exactMatch,
        suggestions,
      });
    }

    // ACOES_NACIONAIS, FIIS, INTERNACIONAL
    const norm = normalizeTicker(q, classType);
    const suggestions = searchB3Registry(q, classType, 8);
    const registryMatch = findB3RegistryEntry(norm.ticker);

    const isLikelyB3Ticker = /^[A-Z]{4}\d{1,2}$/.test(norm.ticker);
    const isLikelyIntlTicker =
      classType === 'INTERNACIONAL' && /^[A-Z][A-Z0-9.-]{1,8}$/.test(norm.ticker);

    let exactMatch = null;

    if (q.length >= 3 && (isLikelyB3Ticker || isLikelyIntlTicker)) {
      const quote = await resolveMarketQuote({
        ticker: norm.ticker,
        classType,
      });

      const hasQuote = quote.price.gt(0);
      if (hasQuote || registryMatch) {
        exactMatch = {
          ticker: norm.ticker,
          name: registryMatch?.name ?? quote.name ?? null,
          cnpj: registryMatch?.cnpj ?? null,
          price: hasQuote ? quote.price.toDecimalPlaces(4).toNumber() : null,
          dividendYield12m: quote.dividendYield12m
            ? quote.dividendYield12m.toDecimalPlaces(6).toNumber()
            : null,
          quoteSource: hasQuote ? quote.source : null,
          isStale: quote.isStale,
          updatedAt: quote.updatedAt ? quote.updatedAt.toISOString() : null,
        };
      }
    }

    return NextResponse.json({
      classType,
      query: q,
      normalizedTicker: norm.ticker,
      exactMatch,
      suggestions,
    });
  } catch (error) {
    console.error('GET /api/market/lookup error:', error);
    return NextResponse.json(
      { error: 'Não foi possível consultar dados do ativo.' },
      { status: 500 }
    );
  }
}
