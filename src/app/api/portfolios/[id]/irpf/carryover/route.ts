import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';

const carryoverSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  acoesSwingLoss: z.number().min(0),
  fiisLoss: z.number().min(0),
});

export async function PUT(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = carryoverSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Valores de prejuízo inválidos.' },
        { status: 400 }
      );
    }

    const portfolio = await prisma.portfolio.findUnique({
      where: { id: context.params.id },
      select: { id: true },
    });
    if (!portfolio) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    const { year, acoesSwingLoss, fiisLoss } = parsed.data;

    await prisma.$transaction([
      prisma.taxLossCarryover.upsert({
        where: {
          portfolioId_year_category: {
            portfolioId: portfolio.id,
            year,
            category: 'ACOES_SWING',
          },
        },
        create: {
          portfolioId: portfolio.id,
          year,
          category: 'ACOES_SWING',
          initialLossBalance: new Prisma.Decimal(acoesSwingLoss.toString()),
        },
        update: {
          initialLossBalance: new Prisma.Decimal(acoesSwingLoss.toString()),
        },
      }),
      prisma.taxLossCarryover.upsert({
        where: {
          portfolioId_year_category: {
            portfolioId: portfolio.id,
            year,
            category: 'FIIS',
          },
        },
        create: {
          portfolioId: portfolio.id,
          year,
          category: 'FIIS',
          initialLossBalance: new Prisma.Decimal(fiisLoss.toString()),
        },
        update: {
          initialLossBalance: new Prisma.Decimal(fiisLoss.toString()),
        },
      }),
    ]);

    return NextResponse.json({
      year,
      acoesSwingLoss,
      fiisLoss,
    });
  } catch (error) {
    console.error('PUT /api/portfolios/[id]/irpf/carryover error:', error);
    return NextResponse.json(
      { error: 'Não foi possível salvar os prejuízos acumulados.' },
      { status: 500 }
    );
  }
}
