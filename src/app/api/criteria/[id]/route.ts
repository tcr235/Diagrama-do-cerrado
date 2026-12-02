import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

const updateCriterionSchema = z.object({
  question: z.string().trim().min(5).max(260).optional(),
  active: z.boolean().optional(),
});

async function recalculateClassAssetScores(classType: string) {
  const assets = await prisma.asset.findMany({
    where: { classType, useManualScore: false },
    include: {
      answers: {
        where: { answer: true, criterion: { active: true } },
      },
    },
  });

  for (const asset of assets) {
    await prisma.asset.update({
      where: { id: asset.id },
      data: { score: asset.answers.length },
    });
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const parsed = updateCriterionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
    }

    const updated = await prisma.criterion.update({
      where: { id: context.params.id },
      data: parsed.data,
    });

    if (parsed.data.active !== undefined) {
      await recalculateClassAssetScores(updated.classType);
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error('PATCH /api/criteria/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível atualizar a pergunta.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    const existing = await prisma.criterion.findUnique({
      where: { id: context.params.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Pergunta não encontrada.' }, { status: 404 });
    }

    await prisma.criterion.delete({ where: { id: context.params.id } });
    await recalculateClassAssetScores(existing.classType);

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/criteria/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível remover a pergunta.' },
      { status: 500 }
    );
  }
}
