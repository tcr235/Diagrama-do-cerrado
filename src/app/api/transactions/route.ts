import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';
import { validateLedgerChronology } from '@/lib/domain/ledger';
import {
  parseDecimalSafe,
  parseFixedIncomeDetails,
  parseInputDateToUtcNoon,
} from '@/lib/domain/types';

const createTransactionSchema = z.object({
  assetId: z.string().min(1),
  type: z.enum(['BUY', 'SELL', 'SPLIT', 'BONUS']),
  date: z.string().min(1),
  quantity: z.union([z.number(), z.string()]).transform((v) => String(v)),
  unitPrice: z.union([z.number(), z.string()]).transform((v) => String(v)),
  fees: z
    .union([z.number(), z.string()])
    .optional()
    .default('0')
    .transform((v) => String(v)),
  irrf: z
    .union([z.number(), z.string()])
    .optional()
    .default('0')
    .transform((v) => String(v)),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const portfolioId = searchParams.get('portfolioId');
    const assetId = searchParams.get('assetId');

    const transactions = await prisma.transaction.findMany({
      where: {
        ...(assetId ? { assetId } : {}),
        ...(portfolioId ? { asset: { portfolioId } } : {}),
      },
      include: {
        asset: {
          select: { id: true, ticker: true, name: true, classType: true },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 250,
    });

    return NextResponse.json(
      transactions.map((t) => {
        const qty = new Decimal(t.quantity.toString());
        const price = new Decimal(t.unitPrice.toString());
        const fees = new Decimal(t.fees.toString());
        const irrf = new Decimal(t.irrf.toString());

        const totalValue =
          t.type === 'SPLIT'
            ? 0
            : t.type === 'SELL'
              ? Decimal.max(0, qty.mul(price).minus(fees).minus(irrf))
                  .toDecimalPlaces(2)
                  .toNumber()
              : qty.mul(price).plus(fees).toDecimalPlaces(2).toNumber();

        return {
          id: t.id,
          assetId: t.assetId,
          ticker: t.asset.ticker,
          assetName: t.asset.name,
          classType: t.asset.classType,
          type: t.type,
          date: t.date.toISOString(),
          quantity: qty.toString(),
          unitPrice: price.toNumber(),
          fees: fees.toNumber(),
          irrf: irrf.toNumber(),
          totalValue,
          notes: t.notes,
        };
      })
    );
  } catch (error) {
    console.error('GET /api/transactions error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar as movimentações.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = createTransactionSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados de transação inválidos.' },
        { status: 400 }
      );
    }

    const { assetId, type, date, quantity, unitPrice, fees, irrf, notes } = parsed.data;
    const qtyDec = parseDecimalSafe(quantity);
    const priceDec = parseDecimalSafe(unitPrice);
    const feesDec = parseDecimalSafe(fees);
    const irrfDec = parseDecimalSafe(irrf);
    const parsedDate = parseInputDateToUtcNoon(date);

    if (!qtyDec || !priceDec || !feesDec || !irrfDec) {
      return NextResponse.json(
        { error: 'Valores numéricos inválidos na transação.' },
        { status: 400 }
      );
    }
    if (!parsedDate) {
      return NextResponse.json(
        { error: 'Data da transação inválida.' },
        { status: 400 }
      );
    }
    if (qtyDec.lte(0)) {
      return NextResponse.json(
        { error: 'A quantidade deve ser maior que zero.' },
        { status: 400 }
      );
    }
    if (priceDec.lt(0) || feesDec.lt(0) || irrfDec.lt(0)) {
      return NextResponse.json(
        { error: 'Preço, taxas e IRRF não podem ser negativos.' },
        { status: 400 }
      );
    }

    const asset = await prisma.asset.findUnique({
      where: { id: assetId },
      include: { transactions: true },
    });
    if (!asset) {
      return NextResponse.json({ error: 'Ativo não encontrado.' }, { status: 404 });
    }

    const validation = validateLedgerChronology([
      ...asset.transactions.map((t) => ({
        id: t.id,
        type: t.type,
        date: t.date,
        quantity: t.quantity.toString(),
        unitPrice: t.unitPrice.toString(),
        fees: t.fees.toString(),
        createdAt: t.createdAt,
      })),
      {
        id: 'zzz_new_tx',
        type,
        date: parsedDate,
        quantity: qtyDec.toString(),
        unitPrice: priceDec.toString(),
        fees: feesDec.toString(),
        createdAt: new Date(),
      },
    ]);

    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const tx = await prisma.$transaction(async (prismaTx) => {
      const created = await prismaTx.transaction.create({
        data: {
          assetId,
          type,
          date: parsedDate,
          quantity: new Prisma.Decimal(qtyDec.toString()),
          unitPrice: new Prisma.Decimal(priceDec.toString()),
          fees: new Prisma.Decimal(feesDec.toString()),
          irrf: new Prisma.Decimal(irrfDec.toString()),
          notes: notes || null,
        },
      });

      // If Fixed Income BUY or SELL, keep fixedIncomeDetails.currentValue synchronized atomically
      if (asset.classType === 'RENDA_FIXA' && (type === 'BUY' || type === 'SELL')) {
        const details = parseFixedIncomeDetails(asset.fixedIncomeDetails);
        if (details) {
          const delta = qtyDec.mul(priceDec);
          const currentVal = new Decimal(details.currentValue ?? 0);
          const nextVal =
            type === 'BUY'
              ? currentVal.plus(delta)
              : Decimal.max(0, currentVal.minus(delta));

          await prismaTx.asset.update({
            where: { id: asset.id },
            data: {
              fixedIncomeDetails: JSON.stringify({
                ...details,
                currentValue: nextVal.toDecimalPlaces(2).toNumber(),
              }),
            },
          });
        }
      }

      return created;
    });

    return NextResponse.json(
      {
        id: tx.id,
        assetId: tx.assetId,
        type: tx.type,
        date: tx.date.toISOString(),
        quantity: new Decimal(tx.quantity.toString()).toString(),
        unitPrice: Number(tx.unitPrice),
        fees: Number(tx.fees),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/transactions error:', error);
    return NextResponse.json(
      { error: 'Não foi possível registrar a transação.' },
      { status: 500 }
    );
  }
}
