import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    await prisma.dividendLog.delete({ where: { id: context.params.id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/dividends/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível excluir o provento.' },
      { status: 500 }
    );
  }
}
