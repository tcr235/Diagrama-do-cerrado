import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';
import { getPortfolioDashboard } from '@/lib/portfolio-service';
import { ASSET_CLASS_LIST, type AssetClassType } from '@/lib/domain/types';

const updatePortfolioSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  targetMonthlyIncome: z.number().min(0).optional(),
  emergencyReserveBalance: z.number().min(0).optional(),
  targets: z
    .array(
      z.object({
        classType: z.enum([
          'RENDA_FIXA',
          'ACOES_NACIONAIS',
          'FIIS',
          'CRIPTO',
          'INTERNACIONAL',
        ]),
        targetPercentage: z.number().min(0).max(100),
      })
    )
    .optional(),
});

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { searchParams } = new URL(request.url);
    const forceRefreshQuotes = searchParams.get('refresh') === 'true';
    const skipExternalFetch = searchParams.get('fast') === 'true';

    const dashboard = await getPortfolioDashboard(context.params.id, {
      forceRefreshQuotes,
      skipExternalFetch,
    });

    if (!dashboard) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    return NextResponse.json(dashboard);
  } catch (error) {
    console.error('GET /api/portfolios/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar os dados da carteira.' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = updatePortfolioSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
        { status: 400 }
      );
    }

    const existing = await prisma.portfolio.findUnique({
      where: { id: context.params.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    const { name, description, targetMonthlyIncome, emergencyReserveBalance, targets } =
      parsed.data;

    let fullTargets: { classType: AssetClassType; targetPercentage: number }[] | null = null;
    if (targets) {
      const targetMap = new Map(targets.map((t) => [t.classType, t.targetPercentage]));
      fullTargets = ASSET_CLASS_LIST.map((cls) => ({
        classType: cls,
        targetPercentage: targetMap.get(cls) ?? 0,
      }));
      const sum = fullTargets.reduce(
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
    }

    await prisma.$transaction(async (prismaTx) => {
      if (fullTargets) {
        for (const item of fullTargets) {
          await prismaTx.assetClassTarget.upsert({
            where: {
              portfolioId_classType: {
                portfolioId: context.params.id,
                classType: item.classType,
              },
            },
            create: {
              portfolioId: context.params.id,
              classType: item.classType,
              targetPercentage: new Prisma.Decimal(item.targetPercentage.toString()),
            },
            update: {
              targetPercentage: new Prisma.Decimal(item.targetPercentage.toString()),
            },
          });
        }
      }

      await prismaTx.portfolio.update({
        where: { id: context.params.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(targetMonthlyIncome !== undefined
            ? { targetMonthlyIncome: new Prisma.Decimal(targetMonthlyIncome.toString()) }
            : {}),
          ...(emergencyReserveBalance !== undefined
            ? {
                emergencyReserveBalance: new Prisma.Decimal(
                  emergencyReserveBalance.toString()
                ),
              }
            : {}),
        },
      });
    });

    const updatedDashboard = await getPortfolioDashboard(context.params.id, {
      skipExternalFetch: true,
    });
    return NextResponse.json(updatedDashboard);
  } catch (error) {
    console.error('PATCH /api/portfolios/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível atualizar a carteira.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    const existing = await prisma.portfolio.findUnique({
      where: { id: context.params.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    const count = await prisma.portfolio.count();
    if (count <= 1) {
      return NextResponse.json(
        { error: 'Mantenha ao menos uma carteira cadastrada.' },
        { status: 400 }
      );
    }

    await prisma.portfolio.delete({
      where: { id: context.params.id },
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/portfolios/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível excluir a carteira.' },
      { status: 500 }
    );
  }
}
