import { NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { prisma } from '@/lib/prisma';
import { validateLedgerChronology } from '@/lib/domain/ledger';
import { parseFixedIncomeDetails } from '@/lib/domain/types';

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    const existing = await prisma.transaction.findUnique({
      where: { id: context.params.id },
      include: {
        asset: {
          include: { transactions: true },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Transação não encontrada.' },
        { status: 404 }
      );
    }

    const remaining = existing.asset.transactions
      .filter((t) => t.id !== existing.id)
      .map((t) => ({
        id: t.id,
        type: t.type,
        date: t.date,
        quantity: t.quantity.toString(),
        unitPrice: t.unitPrice.toString(),
        fees: t.fees.toString(),
        createdAt: t.createdAt,
      }));

    const validation = validateLedgerChronology(remaining);
    if (!validation.valid) {
      return NextResponse.json(
        {
          error: `Não é possível excluir esta movimentação pois deixaria uma venda posterior com saldo negativo (${validation.error}).`,
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (prismaTx) => {
      await prismaTx.transaction.delete({ where: { id: existing.id } });

      if (
        existing.asset.classType === 'RENDA_FIXA' &&
        (existing.type === 'BUY' || existing.type === 'SELL')
      ) {
        const details = parseFixedIncomeDetails(existing.asset.fixedIncomeDetails);
        if (details) {
          const delta = new Decimal(existing.quantity.toString()).mul(
            new Decimal(existing.unitPrice.toString())
          );
          const currentVal = new Decimal(details.currentValue ?? 0);
          const nextVal =
            existing.type === 'BUY'
              ? Decimal.max(0, currentVal.minus(delta))
              : currentVal.plus(delta);

          await prismaTx.asset.update({
            where: { id: existing.asset.id },
            data: {
              fixedIncomeDetails: JSON.stringify({
                ...details,
                currentValue: nextVal.toDecimalPlaces(2).toNumber(),
              }),
            },
          });
        }
      }
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/transactions/[id] error:', error);
    return NextResponse.json(
      { error: 'Não foi possível excluir a transação.' },
      { status: 500 }
    );
  }
}
