import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';
import { parseFixedIncomeDetails } from '@/lib/domain/types';

const updateAssetSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  cnpj: z.string().trim().max(24).optional().nullable(),
  broker: z.string().trim().max(80).optional().nullable(),
  isTaxExempt: z.boolean().optional(),
  isForeignExchange: z.boolean().optional(),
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
});

export async function GET(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    const asset = await prisma.asset.findUnique({
      where: { id: context.params.id },
      include: {
        answers: true,
        transactions: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] },
        dividends: { orderBy: { paymentDate: 'desc' } },
      },
    });

    if (!asset) {
      return NextResponse.json({ error: 'Ativo não encontrado.' }, { status: 404 });
    }

    const criteria = await prisma.criterion.findMany({
      where: { classType: asset.classType, active: true },
      orderBy: { order: 'asc' },
    });

    const answerMap = new Map(asset.answers.map((a) => [a.criterionId, a.answer]));

    return NextResponse.json({
      id: asset.id,
      portfolioId: asset.portfolioId,
      classType: asset.classType,
      ticker: asset.ticker,
      name: asset.name,
      cnpj: asset.cnpj,
      broker: asset.broker,
      isTaxExempt: asset.isTaxExempt,
      fixedIncomeDetails: parseFixedIncomeDetails(asset.fixedIncomeDetails),
      score: asset.score,
      useManualScore: asset.useManualScore,
      manualPrice: asset.manualPrice ? Number(asset.manualPrice) : null,
      manualDY: asset.manualDY ? Number(asset.manualDY) : null,
      checklist: criteria.map((c) => ({
        criterionId: c.id,
        order: c.order,
        question: c.question,
        answer: answerMap.get(c.id) ?? false,
      })),
      transactions: asset.transactions.map((t) => ({
        id: t.id,
        type: t.type,
        date: t.date.toISOString(),
        quantity: t.quantity.toString(),
        unitPrice: Number(t.unitPrice),
        fees: Number(t.fees),
        notes: t.notes,
      })),
      dividends: asset.dividends.map((d) => ({
        id: d.id,
        paymentDate: d.paymentDate.toISOString(),
        type: d.type,
        netAmount: Number(d.netAmount),
        notes: d.notes,
      })),
    });
  } catch (error) {
    console.error('GET /api/assets/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar o ativo.' },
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

    const parsed = updateAssetSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
        { status: 400 }
      );
    }

    const existing = await prisma.asset.findUnique({
      where: { id: context.params.id },
      include: { answers: { include: { criterion: true } } },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Ativo não encontrado.' }, { status: 404 });
    }

    const data = parsed.data;
    let nextScore = data.score;

    // If switching from manual score back to criteria-based score, recalculate from active answers
    if (data.useManualScore === false) {
      nextScore = existing.answers.filter(
        (a) => a.answer && a.criterion.active
      ).length;
    }

    const updated = await prisma.asset.update({
      where: { id: context.params.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.cnpj !== undefined ? { cnpj: data.cnpj || null } : {}),
        ...(data.broker !== undefined ? { broker: data.broker || null } : {}),
        ...(data.isTaxExempt !== undefined ? { isTaxExempt: data.isTaxExempt } : {}),
        ...(data.isForeignExchange !== undefined
          ? { isForeignExchange: data.isForeignExchange }
          : {}),
        ...(data.useManualScore !== undefined
          ? { useManualScore: data.useManualScore }
          : {}),
        ...(nextScore !== undefined ? { score: nextScore } : {}),
        ...(data.manualPrice !== undefined
          ? {
              manualPrice:
                data.manualPrice !== null
                  ? new Prisma.Decimal(data.manualPrice.toString())
                  : null,
            }
          : {}),
        ...(data.manualDY !== undefined
          ? {
              manualDY:
                data.manualDY !== null
                  ? new Prisma.Decimal(data.manualDY.toString())
                  : null,
            }
          : {}),
        ...(data.fixedIncomeDetails !== undefined
          ? {
              fixedIncomeDetails: data.fixedIncomeDetails
                ? JSON.stringify(data.fixedIncomeDetails)
                : null,
            }
          : {}),
      },
    });

    return NextResponse.json({
      id: updated.id,
      score: updated.score,
      useManualScore: updated.useManualScore,
      manualPrice: updated.manualPrice ? Number(updated.manualPrice) : null,
      manualDY: updated.manualDY ? Number(updated.manualDY) : null,
    });
  } catch (error) {
    console.error('PATCH /api/assets/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível atualizar o ativo.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    const existing = await prisma.asset.findUnique({
      where: { id: context.params.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Ativo não encontrado.' }, { status: 404 });
    }
    await prisma.asset.delete({ where: { id: context.params.id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/assets/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível excluir o ativo.' },
      { status: 500 }
    );
  }
}
