import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';
import { normalizeTicker } from '@/lib/domain/market-utils';
import {
  ASSET_CLASS_META,
  parseDecimalSafe,
  parseInputDateToUtcNoon,
  todayBrazilIso,
  type AssetClassType,
} from '@/lib/domain/types';

const createAssetSchema = z.object({
  portfolioId: z.string().min(1),
  classType: z.enum([
    'RENDA_FIXA',
    'ACOES_NACIONAIS',
    'FIIS',
    'CRIPTO',
    'INTERNACIONAL',
  ]),
  ticker: z.string().trim().min(1, 'Informe o ticker ou código do título').max(40),
  name: z.string().trim().min(1, 'Informe o nome do ativo').max(140),
  cnpj: z.string().trim().max(24).optional().nullable(),
  broker: z.string().trim().max(80).optional().nullable(),
  isTaxExempt: z.boolean().default(false),
  isForeignExchange: z.boolean().default(false),
  score: z.number().int().min(0).max(20).optional(),
  useManualScore: z.boolean().optional(),
  manualPrice: z.number().positive().optional().nullable(),
  manualDY: z.number().min(0).max(1).optional().nullable(),
  fixedIncomeDetails: z
    .object({
      subtype: z.enum(['TESOURO', 'CDB', 'LCI', 'LCA', 'OUTRO']).optional(),
      issuerName: z.string().trim().max(120).optional(),
      indexer: z.enum(['PRE', 'CDI', 'IPCA', 'SELIC']),
      contractedRate: z.number().min(0),
      maturityDate: z.string().optional(),
      currentValue: z.number().min(0).optional(),
      applicationDate: z.string().optional(),
    })
    .optional()
    .nullable(),
  initialTransaction: z
    .object({
      quantity: z.union([z.number(), z.string()]),
      unitPrice: z.union([z.number(), z.string()]),
      fees: z.union([z.number(), z.string()]).optional().default(0),
      date: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional()
    .nullable(),
});

export async function POST(request: Request) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = createAssetSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const cls = data.classType as AssetClassType;
    const normalized = normalizeTicker(data.ticker, cls);
    const meta = ASSET_CLASS_META[cls];

    // Verify portfolio exists (return 404 cleanly instead of FK error 500)
    const portfolio = await prisma.portfolio.findUnique({
      where: { id: data.portfolioId },
      select: { id: true },
    });
    if (!portfolio) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    // Validate initial transaction numbers and date using Decimal & UTC-noon date parser
    let initialTxValidated: {
      quantity: string;
      unitPrice: string;
      fees: string;
      initialCostRounded: number;
      date: Date;
      notes: string;
    } | null = null;

    if (data.initialTransaction) {
      const qtyDec = parseDecimalSafe(data.initialTransaction.quantity);
      const priceDec = parseDecimalSafe(data.initialTransaction.unitPrice);
      const feesDec = parseDecimalSafe(data.initialTransaction.fees ?? 0);

      if (!qtyDec || !priceDec || !feesDec || qtyDec.lte(0) || priceDec.lt(0) || feesDec.lt(0)) {
        return NextResponse.json(
          { error: 'Quantidade, preço e taxas da posição inicial devem ser valores válidos.' },
          { status: 400 }
        );
      }

      const rawDateStr = data.initialTransaction.date?.trim() || todayBrazilIso();
      const parsedDate = parseInputDateToUtcNoon(rawDateStr);
      if (!parsedDate) {
        return NextResponse.json(
          { error: 'Data da posição inicial inválida.' },
          { status: 400 }
        );
      }

      initialTxValidated = {
        quantity: qtyDec.toString(),
        unitPrice: priceDec.toString(),
        fees: feesDec.toString(),
        initialCostRounded: qtyDec.mul(priceDec).toDecimalPlaces(2).toNumber(),
        date: parsedDate,
        notes: data.initialTransaction.notes ?? 'Posição inicial',
      };
    }

    const useManualScore = data.useManualScore ?? meta.defaultManualScore;
    const defaultScore = useManualScore ? (data.score ?? 5) : (data.score ?? 0);

    // Check duplicate ticker in same portfolio
    const duplicate = await prisma.asset.findUnique({
      where: {
        portfolioId_ticker: {
          portfolioId: data.portfolioId,
          ticker: normalized.ticker,
        },
      },
    });

    if (duplicate) {
      return NextResponse.json(
        { error: `O ativo ${normalized.ticker} já está cadastrado nesta carteira.` },
        { status: 409 }
      );
    }

    const fiDetails = data.fixedIncomeDetails
      ? {
          ...data.fixedIncomeDetails,
          currentValue:
            data.fixedIncomeDetails.currentValue ??
            (initialTxValidated ? initialTxValidated.initialCostRounded : 0),
        }
      : null;

    const asset = await prisma.asset.create({
      data: {
        portfolioId: data.portfolioId,
        classType: cls,
        ticker: normalized.ticker,
        name: data.name,
        cnpj: data.cnpj || null,
        broker: data.broker || null,
        isTaxExempt: data.isTaxExempt,
        isForeignExchange: data.isForeignExchange,
        fixedIncomeDetails: fiDetails ? JSON.stringify(fiDetails) : null,
        score: defaultScore,
        useManualScore,
        manualPrice:
          data.manualPrice !== null && data.manualPrice !== undefined
            ? new Prisma.Decimal(data.manualPrice.toString())
            : null,
        manualDY:
          data.manualDY !== null && data.manualDY !== undefined
            ? new Prisma.Decimal(data.manualDY.toString())
            : null,
        ...(initialTxValidated
          ? {
              transactions: {
                create: {
                  type: 'BUY',
                  date: initialTxValidated.date,
                  quantity: new Prisma.Decimal(initialTxValidated.quantity),
                  unitPrice: new Prisma.Decimal(initialTxValidated.unitPrice),
                  fees: new Prisma.Decimal(initialTxValidated.fees),
                  notes: initialTxValidated.notes,
                },
              },
            }
          : {}),
      },
    });

    return NextResponse.json({ id: asset.id, ticker: asset.ticker }, { status: 201 });
  } catch (error) {
    console.error('POST /api/assets error:', error);
    return NextResponse.json(
      { error: 'Não foi possível cadastrar o ativo.' },
      { status: 500 }
    );
  }
}
