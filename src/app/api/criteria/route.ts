import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';

const createCriterionSchema = z.object({
  classType: z.enum([
    'RENDA_FIXA',
    'ACOES_NACIONAIS',
    'FIIS',
    'CRIPTO',
    'INTERNACIONAL',
  ]),
  question: z.string().trim().min(5, 'A pergunta precisa ter pelo menos 5 caracteres.').max(260),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const classType = searchParams.get('classType');

    const criteria = await prisma.criterion.findMany({
      where: {
        ...(classType ? { classType } : {}),
        active: true,
      },
      orderBy: [{ classType: 'asc' }, { order: 'asc' }],
    });

    return NextResponse.json(criteria);
  } catch (error) {
    console.error('GET /api/criteria error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar os critérios.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = createCriterionSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
        { status: 400 }
      );
    }

    const last = await prisma.criterion.findFirst({
      where: { classType: parsed.data.classType },
      orderBy: { order: 'desc' },
    });

    const created = await prisma.criterion.create({
      data: {
        classType: parsed.data.classType,
        question: parsed.data.question,
        order: (last?.order ?? 0) + 1,
        active: true,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error('POST /api/criteria error:', error);
    return NextResponse.json(
      { error: 'Não foi possível criar a pergunta.' },
      { status: 500 }
    );
  }
}
