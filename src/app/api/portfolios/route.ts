import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';
import { ASSET_CLASS_LIST } from '@/lib/domain/types';

const targetSchema = z.object({
  classType: z.enum([
    'RENDA_FIXA',
    'ACOES_NACIONAIS',
    'FIIS',
    'CRIPTO',
    'INTERNACIONAL',
  ]),
  targetPercentage: z.number().min(0).max(100),
});

const createPortfolioSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da carteira').max(120),
  description: z.string().trim().max(300).optional().nullable(),
  targetMonthlyIncome: z.number().min(0).default(0),
  emergencyReserveBalance: z.number().min(0).default(0),
  targets: z.array(targetSchema).optional(),
});

export async function GET() {
  try {
    const portfolios = await prisma.portfolio.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        targets: true,
        _count: { select: { assets: true } },
      },
    });

    return NextResponse.json(
      portfolios.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        targetMonthlyIncome: Number(p.targetMonthlyIncome),
        emergencyReserveBalance: Number(p.emergencyReserveBalance),
        assetsCount: p._count.assets,
        targets: p.targets.map((t) => ({
          classType: t.classType,
          targetPercentage: Number(t.targetPercentage),
        })),
        createdAt: p.createdAt.toISOString(),
      }))
    );
  } catch (error) {
    console.error('GET /api/portfolios error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar as carteiras.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = createPortfolioSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
        { status: 400 }
      );
    }

    const { name, description, targetMonthlyIncome, emergencyReserveBalance, targets } =
      parsed.data;

    const finalTargets =
      targets && targets.length > 0
        ? targets
        : [
            { classType: 'RENDA_FIXA' as const, targetPercentage: 30 },
            { classType: 'ACOES_NACIONAIS' as const, targetPercentage: 40 },
            { classType: 'FIIS' as const, targetPercentage: 20 },
            { classType: 'CRIPTO' as const, targetPercentage: 5 },
            { classType: 'INTERNACIONAL' as const, targetPercentage: 5 },
          ];

    // Ensure all 5 asset classes exist and sum equals 100%
    const targetMap = new Map(finalTargets.map((t) => [t.classType, t.targetPercentage]));
    const normalizedTargets = ASSET_CLASS_LIST.map((cls) => ({
      classType: cls,
      targetPercentage: targetMap.get(cls) ?? 0,
    }));

    const sum = normalizedTargets.reduce(
      (acc, item) => acc.plus(new Decimal(item.targetPercentage)),
      new Decimal(0)
    );

    if (!sum.eq(100)) {
      return NextResponse.json(
        {
          error: `A soma das metas por classe deve ser exatamente 100% (atual: ${sum.toFixed(2)}%).`,
        },
        { status: 400 }
      );
    }

    const portfolio = await prisma.portfolio.create({
      data: {
        name,
        description: description || null,
        targetMonthlyIncome: new Prisma.Decimal(targetMonthlyIncome.toString()),
        emergencyReserveBalance: new Prisma.Decimal(emergencyReserveBalance.toString()),
        targets: {
          create: normalizedTargets.map((t) => ({
            classType: t.classType,
            targetPercentage: new Prisma.Decimal(t.targetPercentage.toString()),
          })),
        },
      },
      include: { targets: true },
    });

    return NextResponse.json(
      {
        id: portfolio.id,
        name: portfolio.name,
        description: portfolio.description,
        targetMonthlyIncome: Number(portfolio.targetMonthlyIncome),
        emergencyReserveBalance: Number(portfolio.emergencyReserveBalance),
        targets: portfolio.targets.map((t) => ({
          classType: t.classType,
          targetPercentage: Number(t.targetPercentage),
        })),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/portfolios error:', error);
    return NextResponse.json(
      { error: 'Não foi possível criar a carteira.' },
      { status: 500 }
    );
  }
}
