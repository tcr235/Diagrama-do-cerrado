import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';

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
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = answersSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Respostas inválidas.' }, { status: 400 });
    }

    const asset = await prisma.asset.findUnique({
      where: { id: context.params.id },
    });

    if (!asset) {
      return NextResponse.json({ error: 'Ativo não encontrado.' }, { status: 404 });
    }

    const criterionIds = Array.from(
      new Set(parsed.data.answers.map((a) => a.criterionId))
    );
    if (criterionIds.length > 0) {
      const validCriteria = await prisma.criterion.findMany({
        where: {
          id: { in: criterionIds },
          classType: asset.classType,
        },
        select: { id: true },
      });
      if (validCriteria.length !== criterionIds.length) {
        return NextResponse.json(
          { error: 'Um ou mais critérios não existem ou não pertencem à classe deste ativo.' },
          { status: 400 }
        );
      }
    }

    const newScore = await prisma.$transaction(async (prismaTx) => {
      for (const item of parsed.data.answers) {
        await prismaTx.assetCriterionAnswer.upsert({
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

      const allAnswers = await prismaTx.assetCriterionAnswer.findMany({
        where: {
          assetId: asset.id,
          answer: true,
          criterion: { active: true, classType: asset.classType },
        },
      });

      const score = allAnswers.length;
      await prismaTx.asset.update({
        where: { id: asset.id },
        data: {
          score,
          useManualScore: false,
        },
      });

      return score;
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
