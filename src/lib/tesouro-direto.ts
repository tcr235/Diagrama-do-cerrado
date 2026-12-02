import type { FixedIncomeIndexer } from './domain/types';

export interface TesouroDiretoBond {
  code: string;
  name: string;
  indexer: FixedIncomeIndexer;
  contractedRate: number;
  maturityDate: string; // YYYY-MM-DD
  isTaxExempt: false;
  cnpj: string;
  source: 'TESOURO_API' | 'CATALOGO_LOCAL';
}

const TESOURO_NACIONAL_CNPJ = '00.394.460/0001-41';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

/**
 * Fallback catalog of active Tesouro Direto bonds with realistic market rates
 * (all fields remain freely editable by the user).
 */
export const EMBEDDED_TESOURO_BONDS: TesouroDiretoBond[] = [
  {
    code: 'TESOURO-SELIC-2028',
    name: 'Tesouro Selic 2028',
    indexer: 'SELIC',
    contractedRate: 0.05,
    maturityDate: '2028-03-01',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-SELIC-2031',
    name: 'Tesouro Selic 2031',
    indexer: 'SELIC',
    contractedRate: 0.11,
    maturityDate: '2031-03-01',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-PRE-2028',
    name: 'Tesouro Prefixado 2028',
    indexer: 'PRE',
    contractedRate: 13.85,
    maturityDate: '2028-01-01',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-PRE-2032',
    name: 'Tesouro Prefixado 2032',
    indexer: 'PRE',
    contractedRate: 14.1,
    maturityDate: '2032-01-01',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-PRE-JS-2035',
    name: 'Tesouro Prefixado com Juros Semestrais 2035',
    indexer: 'PRE',
    contractedRate: 14.2,
    maturityDate: '2035-01-01',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-IPCA-2029',
    name: 'Tesouro IPCA+ 2029',
    indexer: 'IPCA',
    contractedRate: 7.45,
    maturityDate: '2029-05-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-IPCA-2035',
    name: 'Tesouro IPCA+ 2035',
    indexer: 'IPCA',
    contractedRate: 7.25,
    maturityDate: '2035-05-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-IPCA-2040',
    name: 'Tesouro IPCA+ 2040',
    indexer: 'IPCA',
    contractedRate: 7.15,
    maturityDate: '2040-08-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-IPCA-2050',
    name: 'Tesouro IPCA+ 2050',
    indexer: 'IPCA',
    contractedRate: 7.05,
    maturityDate: '2050-08-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-IPCA-JS-2035',
    name: 'Tesouro IPCA+ com Juros Semestrais 2035',
    indexer: 'IPCA',
    contractedRate: 7.2,
    maturityDate: '2035-05-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-IPCA-JS-2045',
    name: 'Tesouro IPCA+ com Juros Semestrais 2045',
    indexer: 'IPCA',
    contractedRate: 7.1,
    maturityDate: '2045-05-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-IPCA-JS-2060',
    name: 'Tesouro IPCA+ com Juros Semestrais 2060',
    indexer: 'IPCA',
    contractedRate: 7.0,
    maturityDate: '2060-08-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-RENDA-2035',
    name: 'Tesouro Renda+ Aposentadoria Extra 2035',
    indexer: 'IPCA',
    contractedRate: 7.1,
    maturityDate: '2054-12-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-RENDA-2045',
    name: 'Tesouro Renda+ Aposentadoria Extra 2045',
    indexer: 'IPCA',
    contractedRate: 7.05,
    maturityDate: '2064-12-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
  {
    code: 'TESOURO-EDUCA-2030',
    name: 'Tesouro Educa+ 2030',
    indexer: 'IPCA',
    contractedRate: 7.3,
    maturityDate: '2034-12-15',
    isTaxExempt: false,
    cnpj: TESOURO_NACIONAL_CNPJ,
    source: 'CATALOGO_LOCAL',
  },
];

let cachedTesouro: { bonds: TesouroDiretoBond[]; fetchedAt: number } | null = null;

function inferTesouroIndexer(bondName: string, apiIndexer?: string): FixedIncomeIndexer {
  const upper = `${bondName} ${apiIndexer ?? ''}`.toUpperCase();
  if (upper.includes('SELIC')) return 'SELIC';
  if (upper.includes('IPCA') || upper.includes('RENDA+') || upper.includes('EDUCA+')) {
    return 'IPCA';
  }
  return 'PRE';
}

function makeTesouroCode(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/COM JUROS SEMESTRAIS/g, 'JS')
    .replace(/APOSENTADORIA EXTRA/g, '')
    .replace(/PREFIXADO/g, 'PRE')
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

async function fetchTesouroRemote(): Promise<TesouroDiretoBond[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const url =
      'https://www.tesourodireto.com.br/json/br/com/b3/tesourodireto/service/api/treasurybondsinfo.json';
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!res.ok) return null;

    const json = (await res.json()) as {
      response?: {
        TrsrBdTradgList?: Array<{
          TrsrBd?: {
            nm?: string;
            mtrtyDt?: string;
            anulInvstmtRate?: number;
            FinIndxs?: { nm?: string };
          };
        }>;
      };
    };

    const list = json?.response?.TrsrBdTradgList;
    if (!Array.isArray(list) || list.length === 0) return null;

    const bonds: TesouroDiretoBond[] = [];
    for (const item of list) {
      const bd = item?.TrsrBd;
      if (!bd?.nm || !bd?.mtrtyDt) continue;
      // Only active investable bonds (anulInvstmtRate > 0 or Selic)
      const rate = Number(bd.anulInvstmtRate ?? 0);
      if (rate <= 0 && !bd.nm.toUpperCase().includes('SELIC')) continue;

      bonds.push({
        code: makeTesouroCode(bd.nm),
        name: bd.nm,
        indexer: inferTesouroIndexer(bd.nm, bd.FinIndxs?.nm),
        contractedRate: rate,
        maturityDate: bd.mtrtyDt.slice(0, 10),
        isTaxExempt: false,
        cnpj: TESOURO_NACIONAL_CNPJ,
        source: 'TESOURO_API',
      });
    }

    return bonds.length > 0 ? bonds : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getTesouroDiretoCatalog(): Promise<TesouroDiretoBond[]> {
  const now = Date.now();
  if (cachedTesouro && now - cachedTesouro.fetchedAt < CACHE_TTL_MS) {
    return cachedTesouro.bonds;
  }

  const remote = await fetchTesouroRemote();
  const bonds = remote ?? EMBEDDED_TESOURO_BONDS;
  cachedTesouro = { bonds, fetchedAt: now };
  return bonds;
}

export async function searchTesouroDireto(
  query: string,
  limit = 12
): Promise<TesouroDiretoBond[]> {
  const catalog = await getTesouroDiretoCatalog();
  const q = query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (!q) return catalog.slice(0, limit);

  return catalog
    .filter(
      (b) =>
        b.name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .includes(q) ||
        b.code.toLowerCase().includes(q) ||
        b.indexer.toLowerCase().includes(q)
    )
    .slice(0, limit);
}
