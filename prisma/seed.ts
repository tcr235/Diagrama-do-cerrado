import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

const ACOES_QUESTIONS = [
  'O ROE (ou ROIC) histórico é maior que 10% nos últimos 5 anos?',
  'Tem crescimento de receitas (ou lucro) superior a 5% nos últimos 5 anos (CAGR)?',
  'Pagou dividendos constantes nos últimos 5 anos (DY médio > 4%) OU reinveste lucros com ROE > 15%?',
  'É eficiente e atualizada tecnologicamente sem risco de obsolescência?',
  'Tem mais de 30 anos de fundação?',
  'Está no Top 3 do setor OU possui forte barreira de entrada?',
  'O setor de atuação tem mais de 100 anos (perenidade)?',
  'É uma Blue Chip?',
  'Tem boa gestão e histórico livre de corrupção?',
  'É livre de controle estatal e de concentração em cliente único?',
  'Dívida Líquida/EBITDA < 2x (até 3x em concessões; Basileia > 11% para bancos)?',
  'Teve Lucro Líquido positivo em todos os últimos 5 anos e Margem Líquida > 10%?',
];

const FIIS_QUESTIONS = [
  'Imóveis em regiões prime/estratégicas (ex: raio 30km em logística)?',
  'Propriedades novas sem manutenção excessiva?',
  'P/VP justo ou descontado (até 1,05; descartar acima de 1,20)?',
  'Distribui dividendos consistentemente há mais de 4 anos?',
  'Multi-imóvel e multi-inquilino (nenhum representa > 20% da receita)?',
  'Yield dentro ou acima da média do setor?',
  'Vacância física e financeira baixa (< 10% ou abaixo da média)?',
  'Boa gestão, transparência, dívida controlada (< 15%) e sem emissões dilutivas abaixo do VP?',
  'Patrimônio Líquido > R$ 1 bilhão e liquidez diária > R$ 2 milhões/dia?',
];

const RENDA_FIXA_QUESTIONS = [
  'Emissor possui nota de crédito sólida (Rating A ou superior / Tesouro Nacional)?',
  'Conta com cobertura do FGC ou risco soberano?',
  'Rentabilidade real está acima da média de títulos equivalentes?',
  'Prazo de vencimento é compatível com o objetivo da carteira?',
];

const CRIPTO_QUESTIONS = [
  'Possui histórico de rede segura e descentralizada há mais de 5 anos?',
  'Está entre os líderes em capitalização de mercado e liquidez global?',
  'Tem política monetária clara e previsível?',
];

async function seedCriteria() {
  const existingCount = await prisma.criterion.count();
  if (existingCount > 0) {
    return prisma.criterion.findMany({ orderBy: [{ classType: 'asc' }, { order: 'asc' }] });
  }

  const allCriteria: { classType: string; question: string; order: number }[] = [
    ...ACOES_QUESTIONS.map((q, i) => ({ classType: 'ACOES_NACIONAIS', question: q, order: i + 1 })),
    ...FIIS_QUESTIONS.map((q, i) => ({ classType: 'FIIS', question: q, order: i + 1 })),
    ...RENDA_FIXA_QUESTIONS.map((q, i) => ({ classType: 'RENDA_FIXA', question: q, order: i + 1 })),
    ...CRIPTO_QUESTIONS.map((q, i) => ({ classType: 'CRIPTO', question: q, order: i + 1 })),
  ];

  for (const item of allCriteria) {
    await prisma.criterion.create({ data: item });
  }

  return prisma.criterion.findMany({ orderBy: [{ classType: 'asc' }, { order: 'asc' }] });
}

async function seedPortfolios(
  criteria: { id: string; classType: string; order: number }[]
) {
  const existingPortfolios = await prisma.portfolio.count();
  if (existingPortfolios > 0) {
    return;
  }

  const acoesCriteria = criteria.filter((c) => c.classType === 'ACOES_NACIONAIS');
  const fiisCriteria = criteria.filter((c) => c.classType === 'FIIS');

  // 1. Portfolio Acumulação
  const pAcumulacao = await prisma.portfolio.create({
    data: {
      name: 'Minha Carteira - Acumulação',
      description: 'Foco em crescimento patrimonial de longo prazo com aportes mensais disciplinares.',
      targetMonthlyIncome: new Prisma.Decimal('5000.00'),
      emergencyReserveBalance: new Prisma.Decimal('25000.00'),
      targets: {
        create: [
          { classType: 'RENDA_FIXA', targetPercentage: new Prisma.Decimal('25') },
          { classType: 'ACOES_NACIONAIS', targetPercentage: new Prisma.Decimal('40') },
          { classType: 'FIIS', targetPercentage: new Prisma.Decimal('20') },
          { classType: 'CRIPTO', targetPercentage: new Prisma.Decimal('10') },
          { classType: 'INTERNACIONAL', targetPercentage: new Prisma.Decimal('5') },
        ],
      },
    },
  });

  const createAssetWithAnswers = async (params: {
    portfolioId: string;
    classType: string;
    ticker: string;
    name: string;
    cnpj?: string;
    broker: string;
    isTaxExempt?: boolean;
    fixedIncomeDetails?: Record<string, unknown>;
    manualPrice?: string;
    manualDY?: string;
    useManualScore?: boolean;
    score?: number;
    yesOrders?: number[];
    transactions: { type: string; date: string; quantity: string; unitPrice: string; fees?: string; notes?: string }[];
    dividends?: { paymentDate: string; type: string; netAmount: string; notes?: string }[];
  }) => {
    const classCriteria =
      params.classType === 'ACOES_NACIONAIS'
        ? acoesCriteria
        : params.classType === 'FIIS'
          ? fiisCriteria
          : [];

    const calculatedScore = params.useManualScore
      ? (params.score ?? 5)
      : params.yesOrders
        ? params.yesOrders.length
        : (params.score ?? 5);

    const asset = await prisma.asset.create({
      data: {
        portfolioId: params.portfolioId,
        classType: params.classType,
        ticker: params.ticker,
        name: params.name,
        cnpj: params.cnpj,
        broker: params.broker,
        isTaxExempt: params.isTaxExempt ?? false,
        fixedIncomeDetails: params.fixedIncomeDetails
          ? JSON.stringify(params.fixedIncomeDetails)
          : null,
        score: calculatedScore,
        useManualScore: params.useManualScore ?? false,
        manualPrice: null,
        manualDY: null,
      },
    });

    // Seed initial market cache quote instead of manual overrides so assets stay in automatic mode
    if (params.classType !== 'RENDA_FIXA' && params.manualPrice) {
      await prisma.marketQuoteCache.upsert({
        where: { ticker: params.ticker },
        update: {},
        create: {
          ticker: params.ticker,
          price: new Prisma.Decimal(params.manualPrice),
          dividendYield12m: params.manualDY ? new Prisma.Decimal(params.manualDY) : null,
          currency: 'BRL',
          source: params.classType === 'CRIPTO' ? 'COINGECKO' : 'YAHOO',
        },
      });
    }

    if (classCriteria.length > 0 && params.yesOrders) {
      for (const crit of classCriteria) {
        await prisma.assetCriterionAnswer.create({
          data: {
            assetId: asset.id,
            criterionId: crit.id,
            answer: params.yesOrders.includes(crit.order),
          },
        });
      }
    }

    for (const tx of params.transactions) {
      await prisma.transaction.create({
        data: {
          assetId: asset.id,
          type: tx.type,
          date: new Date(tx.date),
          quantity: new Prisma.Decimal(tx.quantity),
          unitPrice: new Prisma.Decimal(tx.unitPrice),
          fees: new Prisma.Decimal(tx.fees ?? '0'),
          notes: tx.notes,
        },
      });
    }

    if (params.dividends) {
      for (const div of params.dividends) {
        await prisma.dividendLog.create({
          data: {
            assetId: asset.id,
            paymentDate: new Date(div.paymentDate),
            type: div.type,
            netAmount: new Prisma.Decimal(div.netAmount),
            notes: div.notes,
          },
        });
      }
    }

    return asset;
  };

  // Assets for Acumulação
  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'ACOES_NACIONAIS',
    ticker: 'BBAS3',
    name: 'Banco do Brasil S.A.',
    cnpj: '00.000.000/0001-91',
    broker: 'BTG Pactual',
    manualPrice: '27.80',
    manualDY: '0.098',
    yesOrders: [1, 2, 3, 4, 5, 6, 7, 8, 11, 12], // 10/12
    transactions: [
      { type: 'BUY', date: '2025-03-10', quantity: '150', unitPrice: '26.40', fees: '2.10', notes: 'Aporte inicial' },
      { type: 'BUY', date: '2025-09-15', quantity: '100', unitPrice: '27.10', fees: '1.80', notes: 'Rebalanceamento' },
    ],
    dividends: [
      { paymentDate: '2026-09-20', type: 'JCP', netAmount: '112.50', notes: 'JCP 3T' },
      { paymentDate: '2026-11-18', type: 'DIVIDENDO', netAmount: '95.40', notes: 'Dividendo intermediário' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'ACOES_NACIONAIS',
    ticker: 'WEGE3',
    name: 'WEG S.A.',
    cnpj: '84.429.695/0001-11',
    broker: 'BTG Pactual',
    manualPrice: '52.40',
    manualDY: '0.016',
    yesOrders: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], // 12/12
    transactions: [
      { type: 'BUY', date: '2025-04-12', quantity: '120', unitPrice: '44.90', fees: '2.40', notes: 'Posição core' },
    ],
    dividends: [
      { paymentDate: '2026-08-14', type: 'DIVIDENDO', netAmount: '42.80', notes: 'Dividendo semestral' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'ACOES_NACIONAIS',
    ticker: 'ITUB4',
    name: 'Itaú Unibanco Holding S.A.',
    cnpj: '60.872.504/0001-23',
    broker: 'BTG Pactual',
    manualPrice: '34.50',
    manualDY: '0.072',
    yesOrders: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], // 12/12
    transactions: [
      { type: 'BUY', date: '2025-05-08', quantity: '100', unitPrice: '31.80', fees: '1.90' },
    ],
    dividends: [
      { paymentDate: '2026-10-01', type: 'JCP', netAmount: '38.20' },
      { paymentDate: '2026-11-01', type: 'JCP', netAmount: '38.20' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'FIIS',
    ticker: 'BTLG11',
    name: 'BTG Pactual Logística FII',
    cnpj: '11.839.593/0001-09',
    broker: 'BTG Pactual',
    isTaxExempt: true,
    manualPrice: '98.50',
    manualDY: '0.094',
    yesOrders: [1, 2, 3, 4, 5, 6, 7, 8, 9], // 9/9
    transactions: [
      { type: 'BUY', date: '2025-02-14', quantity: '60', unitPrice: '96.20', fees: '0' },
    ],
    dividends: [
      { paymentDate: '2026-10-25', type: 'RENDIMENTO_FII', netAmount: '46.80' },
      { paymentDate: '2026-11-25', type: 'RENDIMENTO_FII', netAmount: '46.80' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'FIIS',
    ticker: 'HGLG11',
    name: 'Patria Log FII',
    cnpj: '11.728.688/0001-47',
    broker: 'BTG Pactual',
    isTaxExempt: true,
    manualPrice: '156.90',
    manualDY: '0.084',
    yesOrders: [1, 2, 4, 5, 6, 7, 8, 9], // 8/9
    transactions: [
      { type: 'BUY', date: '2025-06-18', quantity: '25', unitPrice: '154.00', fees: '0' },
    ],
    dividends: [
      { paymentDate: '2026-10-14', type: 'RENDIMENTO_FII', netAmount: '27.50' },
      { paymentDate: '2026-11-14', type: 'RENDIMENTO_FII', netAmount: '27.50' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'RENDA_FIXA',
    ticker: 'CDB-BTG-112',
    name: 'CDB BTG Pactual 112% CDI',
    broker: 'BTG Pactual',
    isTaxExempt: false,
    useManualScore: true,
    score: 8,
    fixedIncomeDetails: {
      indexer: 'CDI',
      contractedRate: 112,
      maturityDate: '2028-06-15',
      currentValue: 11200,
      applicationDate: '2025-01-15',
    },
    transactions: [
      { type: 'BUY', date: '2025-01-15', quantity: '1', unitPrice: '10000.00', fees: '0', notes: 'Aplicação inicial' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'CRIPTO',
    ticker: 'BTC',
    name: 'Bitcoin',
    broker: 'Mercado Bitcoin',
    useManualScore: true,
    score: 9,
    manualPrice: '510000.00',
    transactions: [
      { type: 'BUY', date: '2025-07-10', quantity: '0.00750000', unitPrice: '480000.00', fees: '12.00', notes: 'DCA mensal' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pAcumulacao.id,
    classType: 'INTERNACIONAL',
    ticker: 'IVVB11',
    name: 'iShares S&P 500 FIC FI Índice IE',
    cnpj: '19.909.560/0001-91',
    broker: 'BTG Pactual',
    useManualScore: true,
    score: 8,
    manualPrice: '378.00',
    transactions: [
      { type: 'BUY', date: '2025-08-05', quantity: '5', unitPrice: '355.00', fees: '0' },
    ],
  });

  // 2. Portfolio Renda Passiva
  const pRenda = await prisma.portfolio.create({
    data: {
      name: 'Carteira Pai - Renda Passiva',
      description: 'Perfil conservador-moderado com foco em fluxo mensal de proventos e preservação de capital.',
      targetMonthlyIncome: new Prisma.Decimal('8000.00'),
      emergencyReserveBalance: new Prisma.Decimal('50000.00'),
      targets: {
        create: [
          { classType: 'RENDA_FIXA', targetPercentage: new Prisma.Decimal('60') },
          { classType: 'FIIS', targetPercentage: new Prisma.Decimal('25') },
          { classType: 'ACOES_NACIONAIS', targetPercentage: new Prisma.Decimal('15') },
          { classType: 'CRIPTO', targetPercentage: new Prisma.Decimal('0') },
          { classType: 'INTERNACIONAL', targetPercentage: new Prisma.Decimal('0') },
        ],
      },
    },
  });

  await createAssetWithAnswers({
    portfolioId: pRenda.id,
    classType: 'RENDA_FIXA',
    ticker: 'LCA-BB-94',
    name: 'LCA Banco do Brasil 94% CDI (Isenta IR)',
    broker: 'Banco do Brasil',
    isTaxExempt: true,
    useManualScore: true,
    score: 9,
    fixedIncomeDetails: {
      indexer: 'CDI',
      contractedRate: 94,
      maturityDate: '2027-12-20',
      currentValue: 185000,
      applicationDate: '2024-06-10',
    },
    transactions: [
      { type: 'BUY', date: '2024-06-10', quantity: '1', unitPrice: '165000.00', fees: '0' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pRenda.id,
    classType: 'RENDA_FIXA',
    ticker: 'TESOURO-IPCA-35',
    name: 'Tesouro IPCA+ 2035 (Juros Semestrais)',
    broker: 'XP Investimentos',
    isTaxExempt: false,
    useManualScore: true,
    score: 10,
    fixedIncomeDetails: {
      indexer: 'IPCA',
      contractedRate: 6.5,
      maturityDate: '2035-05-15',
      currentValue: 125000,
      applicationDate: '2024-02-20',
    },
    transactions: [
      { type: 'BUY', date: '2024-02-20', quantity: '1', unitPrice: '115000.00', fees: '0' },
    ],
    dividends: [
      { paymentDate: '2026-11-15', type: 'CUPOM_RF', netAmount: '3180.00', notes: 'Cupom semestral líquido' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pRenda.id,
    classType: 'FIIS',
    ticker: 'KNRI11',
    name: 'Kinea Renda Imobiliária FII',
    cnpj: '12.005.956/0001-65',
    broker: 'XP Investimentos',
    isTaxExempt: true,
    manualPrice: '142.50',
    manualDY: '0.088',
    yesOrders: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    transactions: [
      { type: 'BUY', date: '2024-08-12', quantity: '450', unitPrice: '140.00', fees: '0' },
    ],
    dividends: [
      { paymentDate: '2026-10-15', type: 'RENDIMENTO_FII', netAmount: '450.00' },
      { paymentDate: '2026-11-15', type: 'RENDIMENTO_FII', netAmount: '450.00' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pRenda.id,
    classType: 'FIIS',
    ticker: 'HGRU11',
    name: 'Patria Renda Urbana FII',
    cnpj: '29.641.226/0001-53',
    broker: 'XP Investimentos',
    isTaxExempt: true,
    manualPrice: '124.00',
    manualDY: '0.095',
    yesOrders: [1, 3, 4, 5, 6, 7, 8, 9],
    transactions: [
      { type: 'BUY', date: '2024-09-05', quantity: '400', unitPrice: '122.50', fees: '0' },
    ],
    dividends: [
      { paymentDate: '2026-10-14', type: 'RENDIMENTO_FII', netAmount: '360.00' },
      { paymentDate: '2026-11-14', type: 'RENDIMENTO_FII', netAmount: '360.00' },
    ],
  });

  await createAssetWithAnswers({
    portfolioId: pRenda.id,
    classType: 'ACOES_NACIONAIS',
    ticker: 'TAEE11',
    name: 'Transmissora Aliança de Energia Elétrica (Taesa)',
    cnpj: '07.859.971/0001-30',
    broker: 'XP Investimentos',
    manualPrice: '34.20',
    manualDY: '0.092',
    yesOrders: [1, 3, 4, 6, 7, 8, 9, 10, 12], // 9/12
    transactions: [
      { type: 'BUY', date: '2024-11-10', quantity: '1800', unitPrice: '33.50', fees: '0' },
    ],
    dividends: [
      { paymentDate: '2026-08-29', type: 'DIVIDENDO', netAmount: '1420.00' },
      { paymentDate: '2026-11-27', type: 'JCP', netAmount: '890.00' },
    ],
  });
}

async function main() {
  await prisma.systemSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      cdiRateAnnual: new Prisma.Decimal('0.1325'),
      ipcaRateAnnual: new Prisma.Decimal('0.045'),
      useRealIpcaForIncome: false,
    },
  });

  const criteria = await seedCriteria();
  await seedPortfolios(criteria);
  console.log('Seed concluído com sucesso.');
}

main()
  .catch((e) => {
    console.error('Erro no seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
