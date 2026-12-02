import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

const answersSchema = z.object({
  answers: z.array(
    z.object({
      criterionId: z.string().min(1),
      answer: z.boolean(),
    })
  ),
});

export async function PUT(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const parsed = answersSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Respostas inválidas.' }, { status: 400 });
    }

    const asset = await prisma.asset.findUnique({
      where: { id: context.params.id },
    });

    if (!asset) {
      return NextResponse.json({ error: 'Ativo não encontrado.' }, { status: 404 });
    }

    for (const item of parsed.data.answers) {
      await prisma.assetCriterionAnswer.upsert({
        where: {
          assetId_criterionId: {
            assetId: asset.id,
            criterionId: item.criterionId,
          },
        },
        create: {
          assetId: asset.id,
          criterionId: item.criterionId,
          answer: item.answer,
        },
        update: {
          answer: item.answer,
        },
      });
    }

    // Recalculate score from all active criteria answers for this asset
    const allAnswers = await prisma.assetCriterionAnswer.findMany({
      where: {
        assetId: asset.id,
        answer: true,
        criterion: { active: true, classType: asset.classType },
      },
    });

    const newScore = allAnswers.length;

    await prisma.asset.update({
      where: { id: asset.id },
      data: {
        score: newScore,
        useManualScore: false,
      },
    });

    return NextResponse.json({ assetId: asset.id, score: newScore });
  } catch (error) {
    console.error('PUT /api/assets/[id]/answers error:', error);
    return NextResponse.json(
      { error: 'Não foi possível salvar as respostas.' },
      { status: 500 }
    );
  }
}
