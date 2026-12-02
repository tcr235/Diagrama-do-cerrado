import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    await prisma.transaction.delete({ where: { id: context.params.id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/transactions/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível excluir a transação.' },
      { status: 500 }
    );
  }
}
