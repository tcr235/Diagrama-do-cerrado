import type {
  AssetClassType,
  FixedIncomeIndexer,
  FixedIncomeSubtype,
} from './types';

export interface B3RegistryEntry {
  ticker: string;
  name: string;
  cnpj: string;
  classType: 'ACOES_NACIONAIS' | 'FIIS' | 'INTERNACIONAL';
}

export interface BrazilianBankIssuer {
  id: string;
  shortCode: string;
  name: string;
  cnpj: string;
}

export interface CryptoCatalogEntry {
  ticker: string;
  name: string;
  coinGeckoId: string;
}

/**
 * Curated Brazilian B3 Registry (IBOV + Dividend Leaders + IFIX FIIs + Major B3 ETFs)
 * with official CVM/Receita Federal CNPJs for instant autofill and Phase 2 IRPF readiness.
 */
export const B3_ASSETS_CATALOG: B3RegistryEntry[] = [
  // Ações Nacionais (IBOV & Pagadoras de Dividendos)
  { ticker: 'BBAS3', name: 'Banco do Brasil S.A.', cnpj: '00.000.000/0001-91', classType: 'ACOES_NACIONAIS' },
  { ticker: 'BBDC4', name: 'Banco Bradesco S.A. PN', cnpj: '60.746.948/0001-12', classType: 'ACOES_NACIONAIS' },
  { ticker: 'BBDC3', name: 'Banco Bradesco S.A. ON', cnpj: '60.746.948/0001-12', classType: 'ACOES_NACIONAIS' },
  { ticker: 'WEGE3', name: 'WEG S.A.', cnpj: '84.429.695/0001-11', classType: 'ACOES_NACIONAIS' },
  { ticker: 'TIMS3', name: 'TIM S.A.', cnpj: '02.421.421/0001-11', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ITUB4', name: 'Itaú Unibanco Holding S.A. PN', cnpj: '60.872.504/0001-23', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ITUB3', name: 'Itaú Unibanco Holding S.A. ON', cnpj: '60.872.504/0001-23', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ITSA4', name: 'Itaúsa S.A.', cnpj: '61.532.644/0001-15', classType: 'ACOES_NACIONAIS' },
  { ticker: 'PETR4', name: 'Petróleo Brasileiro S.A. - Petrobras PN', cnpj: '33.000.167/0001-01', classType: 'ACOES_NACIONAIS' },
  { ticker: 'PETR3', name: 'Petróleo Brasileiro S.A. - Petrobras ON', cnpj: '33.000.167/0001-01', classType: 'ACOES_NACIONAIS' },
  { ticker: 'VALE3', name: 'Vale S.A.', cnpj: '33.592.510/0001-54', classType: 'ACOES_NACIONAIS' },
  { ticker: 'TAEE11', name: 'Transmissora Aliança de Energia Elétrica S.A. (Taesa)', cnpj: '07.859.971/0001-30', classType: 'ACOES_NACIONAIS' },
  { ticker: 'TAEE4', name: 'Transmissora Aliança de Energia Elétrica S.A. PN', cnpj: '07.859.971/0001-30', classType: 'ACOES_NACIONAIS' },
  { ticker: 'EGIE3', name: 'Engie Brasil Energia S.A.', cnpj: '02.474.103/0001-19', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ELET3', name: 'Centrais Elétricas Brasileiras S.A. - Eletrobras ON', cnpj: '00.001.180/0001-26', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ELET6', name: 'Centrais Elétricas Brasileiras S.A. - Eletrobras PNB', cnpj: '00.001.180/0001-26', classType: 'ACOES_NACIONAIS' },
  { ticker: 'CPLE6', name: 'Companhia Paranaense de Energia - Copel PNB', cnpj: '76.483.817/0001-20', classType: 'ACOES_NACIONAIS' },
  { ticker: 'CMIG4', name: 'Companhia Energética de Minas Gerais - Cemig PN', cnpj: '17.155.730/0001-64', classType: 'ACOES_NACIONAIS' },
  { ticker: 'SBSP3', name: 'Companhia de Saneamento Básico do Estado de São Paulo - Sabesp', cnpj: '43.776.517/0001-80', classType: 'ACOES_NACIONAIS' },
  { ticker: 'SAPR11', name: 'Companhia de Saneamento do Paraná - Sanepar', cnpj: '76.484.013/0001-45', classType: 'ACOES_NACIONAIS' },
  { ticker: 'CSMG3', name: 'Companhia de Saneamento de Minas Gerais - Copasa', cnpj: '17.281.106/0001-03', classType: 'ACOES_NACIONAIS' },
  { ticker: 'SANB11', name: 'Banco Santander (Brasil) S.A.', cnpj: '90.400.888/0001-42', classType: 'ACOES_NACIONAIS' },
  { ticker: 'BPAC11', name: 'Banco BTG Pactual S.A.', cnpj: '30.306.294/0001-45', classType: 'ACOES_NACIONAIS' },
  { ticker: 'BBSE3', name: 'BB Seguridade Participações S.A.', cnpj: '17.344.597/0001-94', classType: 'ACOES_NACIONAIS' },
  { ticker: 'CXSE3', name: 'Caixa Seguridade Participações S.A.', cnpj: '22.543.331/0001-00', classType: 'ACOES_NACIONAIS' },
  { ticker: 'PSSA3', name: 'Porto Seguro S.A.', cnpj: '02.149.205/0001-69', classType: 'ACOES_NACIONAIS' },
  { ticker: 'B3SA3', name: 'B3 S.A. - Brasil, Bolsa, Balcão', cnpj: '09.346.601/0001-25', classType: 'ACOES_NACIONAIS' },
  { ticker: 'KLBN11', name: 'Klabin S.A.', cnpj: '89.637.490/0001-45', classType: 'ACOES_NACIONAIS' },
  { ticker: 'SUZB3', name: 'Suzano S.A.', cnpj: '16.404.287/0001-55', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ABEV3', name: 'Ambev S.A.', cnpj: '07.526.557/0001-00', classType: 'ACOES_NACIONAIS' },
  { ticker: 'VIVT3', name: 'Telefônica Brasil S.A. (Vivo)', cnpj: '02.558.157/0001-62', classType: 'ACOES_NACIONAIS' },
  { ticker: 'EQTL3', name: 'Equatorial Energia S.A.', cnpj: '03.220.438/0001-73', classType: 'ACOES_NACIONAIS' },
  { ticker: 'CPFE3', name: 'CPFL Energia S.A.', cnpj: '02.429.144/0001-93', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ISAE4', name: 'ISA Energia Brasil S.A. PN', cnpj: '02.998.611/0001-04', classType: 'ACOES_NACIONAIS' },
  { ticker: 'TRPL4', name: 'ISA CTEEP / ISA Energia Brasil PN', cnpj: '02.998.611/0001-04', classType: 'ACOES_NACIONAIS' },
  { ticker: 'ALUP11', name: 'Alupar Investimento S.A.', cnpj: '08.364.948/0001-38', classType: 'ACOES_NACIONAIS' },
  { ticker: 'AURE3', name: 'Auren Energia S.A.', cnpj: '28.594.234/0001-23', classType: 'ACOES_NACIONAIS' },
  { ticker: 'PRIO3', name: 'PRIO S.A.', cnpj: '10.629.105/0001-68', classType: 'ACOES_NACIONAIS' },
  { ticker: 'GGBR4', name: 'Gerdau S.A. PN', cnpj: '33.611.500/0001-19', classType: 'ACOES_NACIONAIS' },
  { ticker: 'RADL3', name: 'Raia Drogasil S.A.', cnpj: '61.585.865/0001-51', classType: 'ACOES_NACIONAIS' },
  { ticker: 'RENT3', name: 'Localiza Rent a Car S.A.', cnpj: '16.670.085/0001-55', classType: 'ACOES_NACIONAIS' },
  { ticker: 'TOTS3', name: 'TOTVS S.A.', cnpj: '53.113.791/0001-22', classType: 'ACOES_NACIONAIS' },
  { ticker: 'EMBR3', name: 'Embraer S.A.', cnpj: '07.689.002/0001-89', classType: 'ACOES_NACIONAIS' },
  { ticker: 'FLRY3', name: 'Fleury S.A.', cnpj: '60.840.055/0001-31', classType: 'ACOES_NACIONAIS' },
  { ticker: 'MULT3', name: 'Multiplan Empreendimentos Imobiliários S.A.', cnpj: '07.816.890/0001-53', classType: 'ACOES_NACIONAIS' },
  { ticker: 'LREN3', name: 'Lojas Renner S.A.', cnpj: '92.754.738/0001-62', classType: 'ACOES_NACIONAIS' },
  { ticker: 'CSAN3', name: 'Cosan S.A.', cnpj: '50.746.577/0001-15', classType: 'ACOES_NACIONAIS' },
  { ticker: 'JBSS3', name: 'JBS S.A.', cnpj: '02.916.265/0001-60', classType: 'ACOES_NACIONAIS' },
  { ticker: 'LEVE3', name: 'MAHLE Metal Leve S.A.', cnpj: '60.476.884/0001-87', classType: 'ACOES_NACIONAIS' },
  { ticker: 'SLCE3', name: 'SLC Agrícola S.A.', cnpj: '89.096.457/0001-55', classType: 'ACOES_NACIONAIS' },

  // Fundos Imobiliários (Principais IFIX)
  { ticker: 'BTLG11', name: 'BTG Pactual Logística FII', cnpj: '11.839.593/0001-09', classType: 'FIIS' },
  { ticker: 'HGLG11', name: 'Patria Log FII (antigo CSHG Logística)', cnpj: '11.728.688/0001-47', classType: 'FIIS' },
  { ticker: 'MXRF11', name: 'Maxi Renda FII', cnpj: '97.521.225/0001-25', classType: 'FIIS' },
  { ticker: 'XPML11', name: 'XP Malls FII', cnpj: '28.757.546/0001-00', classType: 'FIIS' },
  { ticker: 'KNRI11', name: 'Kinea Renda Imobiliária FII', cnpj: '12.005.956/0001-65', classType: 'FIIS' },
  { ticker: 'VISC11', name: 'Vinci Shopping Centers FII', cnpj: '17.554.274/0001-25', classType: 'FIIS' },
  { ticker: 'XPLG11', name: 'XP Log FII', cnpj: '26.502.794/0001-85', classType: 'FIIS' },
  { ticker: 'HGRU11', name: 'Patria Renda Urbana FII', cnpj: '29.641.226/0001-53', classType: 'FIIS' },
  { ticker: 'KNCR11', name: 'Kinea Rendimentos Imobiliários FII', cnpj: '16.706.958/0001-32', classType: 'FIIS' },
  { ticker: 'KNIP11', name: 'Kinea Índices de Preços FII', cnpj: '24.960.430/0001-13', classType: 'FIIS' },
  { ticker: 'KNSC11', name: 'Kinea Securities FII', cnpj: '35.864.448/0001-38', classType: 'FIIS' },
  { ticker: 'CPTS11', name: 'Capitânia Securities II FII', cnpj: '18.979.895/0001-13', classType: 'FIIS' },
  { ticker: 'IRDM11', name: 'Iridium Recebíveis Imobiliários FII', cnpj: '28.830.325/0001-10', classType: 'FIIS' },
  { ticker: 'BRCO11', name: 'Bresco Logística FII', cnpj: '20.748.515/0001-81', classType: 'FIIS' },
  { ticker: 'LVBI11', name: 'VBI Logístico FII', cnpj: '30.629.603/0001-18', classType: 'FIIS' },
  { ticker: 'VILG11', name: 'Vinci Logística FII', cnpj: '24.853.044/0001-22', classType: 'FIIS' },
  { ticker: 'TRXF11', name: 'TRX Real Estate FII', cnpj: '28.548.288/0001-52', classType: 'FIIS' },
  { ticker: 'ALZR11', name: 'Alianza Trust Renda Imobiliária FII', cnpj: '28.737.771/0001-85', classType: 'FIIS' },
  { ticker: 'PVBI11', name: 'VBI Prime Properties FII', cnpj: '35.652.102/0001-76', classType: 'FIIS' },
  { ticker: 'GGRC11', name: 'GGR Covepi Renda FII', cnpj: '26.614.291/0001-00', classType: 'FIIS' },
  { ticker: 'RBRR11', name: 'RBR Rendimento High Grade FII', cnpj: '29.467.977/0001-03', classType: 'FIIS' },
  { ticker: 'MALL11', name: 'Malls Brasil Plural FII', cnpj: '26.499.833/0001-32', classType: 'FIIS' },
  { ticker: 'HSML11', name: 'HSI Malls FII', cnpj: '32.892.018/0001-31', classType: 'FIIS' },
  { ticker: 'HGBS11', name: 'Hedge Brasil Shopping FII', cnpj: '08.431.747/0001-06', classType: 'FIIS' },
  { ticker: 'RECR11', name: 'REC Recebíveis Imobiliários FII', cnpj: '28.152.272/0001-26', classType: 'FIIS' },
  { ticker: 'VGIR11', name: 'Valora RE III FII', cnpj: '29.852.732/0001-91', classType: 'FIIS' },
  { ticker: 'VGHF11', name: 'Valora Hedge Fund FII', cnpj: '36.771.692/0001-19', classType: 'FIIS' },
  { ticker: 'HGCR11', name: 'Patria Recebíveis Imobiliários FII', cnpj: '11.160.521/0001-22', classType: 'FIIS' },
  { ticker: 'HGRE11', name: 'Patria Escritórios FII', cnpj: '09.072.017/0001-29', classType: 'FIIS' },
  { ticker: 'RZTR11', name: 'Riza Terrax FII', cnpj: '36.501.128/0001-86', classType: 'FIIS' },
  { ticker: 'VRTA11', name: 'Fator Verità FII', cnpj: '11.664.201/0001-00', classType: 'FIIS' },
  { ticker: 'BCFF11', name: 'BTG Pactual Fundo de Fundos FII', cnpj: '11.026.627/0001-38', classType: 'FIIS' },

  // ETFs negociados na B3 (Internacional)
  { ticker: 'IVVB11', name: 'iShares S&P 500 FIC FI Índice IE', cnpj: '19.909.560/0001-91', classType: 'INTERNACIONAL' },
  { ticker: 'WRLD11', name: 'Investo FTSE Global Equities ETF', cnpj: '42.498.545/0001-18', classType: 'INTERNACIONAL' },
  { ticker: 'NASD11', name: 'Trend ETF Nasdaq 100 FI Índice', cnpj: '39.286.625/0001-02', classType: 'INTERNACIONAL' },
  { ticker: 'SPXI11', name: 'It Now S&P 500 TRN Fundo de Índice', cnpj: '21.407.105/0001-30', classType: 'INTERNACIONAL' },
];

/**
 * Major Brazilian Bank & Fixed Income Issuers with official CNPJs.
 */
export const BRAZILIAN_BANKS_CATALOG: BrazilianBankIssuer[] = [
  { id: 'btg', shortCode: 'BTG', name: 'Banco BTG Pactual', cnpj: '30.306.294/0001-45' },
  { id: 'bv', shortCode: 'BV', name: 'Banco Votorantim', cnpj: '59.588.111/0001-03' },
  { id: 'sofisa', shortCode: 'SOFISA', name: 'Banco Sofisa', cnpj: '60.889.128/0001-80' },
  { id: 'itau', shortCode: 'ITAU', name: 'Itaú Unibanco', cnpj: '60.701.190/0001-04' },
  { id: 'bradesco', shortCode: 'BRADESCO', name: 'Banco Bradesco', cnpj: '60.746.948/0001-12' },
  { id: 'bb', shortCode: 'BB', name: 'Banco do Brasil', cnpj: '00.000.000/0001-91' },
  { id: 'santander', shortCode: 'SANTANDER', name: 'Banco Santander Brasil', cnpj: '90.400.888/0001-42' },
  { id: 'caixa', shortCode: 'CAIXA', name: 'Caixa Econômica Federal', cnpj: '00.360.305/0001-04' },
  { id: 'inter', shortCode: 'INTER', name: 'Banco Inter', cnpj: '00.416.968/0001-01' },
  { id: 'nubank', shortCode: 'NUBANK', name: 'Nu Financeira (Nubank)', cnpj: '30.680.829/0001-43' },
  { id: 'xp', shortCode: 'XP', name: 'Banco XP', cnpj: '33.264.668/0001-03' },
  { id: 'daycoval', shortCode: 'DAYCOVAL', name: 'Banco Daycoval', cnpj: '62.232.889/0001-90' },
  { id: 'pine', shortCode: 'PINE', name: 'Banco Pine', cnpj: '62.144.175/0001-20' },
  { id: 'c6', shortCode: 'C6', name: 'Banco C6', cnpj: '31.872.495/0001-72' },
  { id: 'pagbank', shortCode: 'PAGBANK', name: 'Banco Seguro (PagBank)', cnpj: '10.264.663/0001-77' },
  { id: 'abc', shortCode: 'ABC', name: 'Banco ABC Brasil', cnpj: '28.195.667/0001-06' },
  { id: 'bmg', shortCode: 'BMG', name: 'Banco BMG', cnpj: '61.186.680/0001-74' },
  { id: 'master', shortCode: 'MASTER', name: 'Banco Master', cnpj: '33.923.798/0001-00' },
  { id: 'safra', shortCode: 'SAFRA', name: 'Banco Safra', cnpj: '58.160.789/0001-28' },
  { id: 'pan', shortCode: 'PAN', name: 'Banco Pan', cnpj: '59.285.411/0001-13' },
  { id: 'fibra', shortCode: 'FIBRA', name: 'Banco Fibra', cnpj: '58.616.418/0001-08' },
  { id: 'mercantil', shortCode: 'MERCANTIL', name: 'Banco Mercantil do Brasil', cnpj: '17.184.037/0001-10' },
  { id: 'original', shortCode: 'ORIGINAL', name: 'Banco Original', cnpj: '92.894.922/0001-08' },
  { id: 'sicoob', shortCode: 'SICOOB', name: 'Banco Sicoob', cnpj: '02.038.232/0001-64' },
  { id: 'sicredi', shortCode: 'SICREDI', name: 'Banco Cooperativo Sicredi', cnpj: '01.181.521/0001-55' },
];

export const CRYPTO_CATALOG: CryptoCatalogEntry[] = [
  { ticker: 'BTC', name: 'Bitcoin', coinGeckoId: 'bitcoin' },
  { ticker: 'ETH', name: 'Ethereum', coinGeckoId: 'ethereum' },
  { ticker: 'SOL', name: 'Solana', coinGeckoId: 'solana' },
  { ticker: 'USDC', name: 'USD Coin', coinGeckoId: 'usd-coin' },
  { ticker: 'USDT', name: 'Tether USD', coinGeckoId: 'tether' },
  { ticker: 'BNB', name: 'BNB', coinGeckoId: 'binancecoin' },
  { ticker: 'ADA', name: 'Cardano', coinGeckoId: 'cardano' },
  { ticker: 'XRP', name: 'XRP', coinGeckoId: 'ripple' },
  { ticker: 'LINK', name: 'Chainlink', coinGeckoId: 'chainlink' },
];

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function findB3RegistryEntry(ticker: string): B3RegistryEntry | null {
  const norm = ticker.trim().toUpperCase().replace(/^([A-Z]{4}\d{1,2})F$/, '$1');
  return B3_ASSETS_CATALOG.find((item) => item.ticker === norm) ?? null;
}

export function searchB3Registry(
  query: string,
  classType?: AssetClassType,
  limit = 8
): B3RegistryEntry[] {
  const q = stripAccents(query.trim());
  const pool =
    classType === 'ACOES_NACIONAIS' || classType === 'FIIS' || classType === 'INTERNACIONAL'
      ? B3_ASSETS_CATALOG.filter((item) => item.classType === classType)
      : B3_ASSETS_CATALOG;

  if (!q) return pool.slice(0, limit);

  const normalizedTickerQ = query
    .trim()
    .toUpperCase()
    .replace(/^([A-Z]{4}\d{1,2})F$/, '$1');

  return pool
    .filter(
      (item) =>
        item.ticker.startsWith(normalizedTickerQ) ||
        item.ticker.includes(normalizedTickerQ) ||
        stripAccents(item.name).includes(q)
    )
    .sort((a, b) => {
      const aExact = a.ticker === normalizedTickerQ ? 0 : a.ticker.startsWith(normalizedTickerQ) ? 1 : 2;
      const bExact = b.ticker === normalizedTickerQ ? 0 : b.ticker.startsWith(normalizedTickerQ) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return a.ticker.localeCompare(b.ticker);
    })
    .slice(0, limit);
}

export function searchBrazilianBanks(query: string, limit = 10): BrazilianBankIssuer[] {
  const q = stripAccents(query.trim());
  if (!q) return BRAZILIAN_BANKS_CATALOG.slice(0, limit);

  return BRAZILIAN_BANKS_CATALOG.filter(
    (b) =>
      stripAccents(b.name).includes(q) ||
      stripAccents(b.shortCode).includes(q) ||
      b.cnpj.includes(q)
  ).slice(0, limit);
}

export function searchCryptoCatalog(query: string, limit = 8): CryptoCatalogEntry[] {
  const q = stripAccents(query.trim());
  if (!q) return CRYPTO_CATALOG.slice(0, limit);

  return CRYPTO_CATALOG.filter(
    (c) =>
      c.ticker.toLowerCase().startsWith(q) ||
      c.ticker.toLowerCase().includes(q) ||
      stripAccents(c.name).includes(q)
  ).slice(0, limit);
}

/**
 * Automatic tax exemption rule for Brazilian Fixed Income subtypes:
 * LCI and LCA are exempt from IRPF (true); CDB and Tesouro Direto are taxable (false).
 */
export function isFixedIncomeSubtypeTaxExempt(subtype: FixedIncomeSubtype): boolean {
  return subtype === 'LCI' || subtype === 'LCA';
}

function formatDateBR(isoDate?: string): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return null;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Composes a readable full name for Brazilian bank Fixed Income titles.
 * Example: "LCA Banco Votorantim 14,42% Pré (18/11/2030)"
 */
export function composeFixedIncomeName(params: {
  subtype: FixedIncomeSubtype;
  issuerName: string;
  indexer: FixedIncomeIndexer;
  contractedRate: number | string;
  maturityDate?: string;
}): string {
  const prefix = params.subtype === 'OUTRO' ? 'RF' : params.subtype;
  const issuer = params.issuerName.trim();
  const rateNum = Number(String(params.contractedRate).replace(',', '.'));
  const formattedRate = Number.isFinite(rateNum) && rateNum > 0
    ? rateNum.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
    : '';

  let ratePart = '';
  if (formattedRate) {
    if (params.indexer === 'CDI') ratePart = `${formattedRate}% CDI`;
    else if (params.indexer === 'PRE') ratePart = `${formattedRate}% Pré`;
    else if (params.indexer === 'IPCA') ratePart = `IPCA + ${formattedRate}%`;
    else if (params.indexer === 'SELIC') ratePart = `Selic + ${formattedRate}%`;
  }

  const maturityBR = formatDateBR(params.maturityDate);
  const parts = [prefix, issuer, ratePart].filter(Boolean);
  const base = parts.join(' ');
  return maturityBR ? `${base} (${maturityBR})` : base;
}

/**
 * Generates a concise internal ticker/code for bank Fixed Income titles.
 * Example: "LCA-BV-2030" or "CDB-SOFISA-110"
 */
export function composeFixedIncomeTicker(params: {
  subtype: FixedIncomeSubtype;
  issuerShortCode: string;
  indexer: FixedIncomeIndexer;
  contractedRate: number | string;
  maturityDate?: string;
}): string {
  const prefix = params.subtype === 'OUTRO' ? 'RF' : params.subtype;
  const short = params.issuerShortCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'BANCO';
  const yearMatch = /^(\d{4})/.exec(params.maturityDate ?? '');
  const rateClean = String(params.contractedRate).replace(/[^0-9]/g, '').slice(0, 4);
  const suffix = yearMatch ? yearMatch[1] : rateClean || params.indexer;
  return `${prefix}-${short}-${suffix}`;
}
