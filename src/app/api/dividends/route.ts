import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';
import {
  parseDecimalSafe,
  parseInputDateToUtcNoon,
  toBrazilCalendarDateKey,
} from '@/lib/domain/types';

const createDividendSchema = z.object({
  assetId: z.string().min(1),
  paymentDate: z.string().min(1),
  type: z.enum(['DIVIDENDO', 'JCP', 'RENDIMENTO_FII', 'CUPOM_RF']),
  netAmount: z.union([z.number(), z.string()]).transform((v) => String(v)),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const portfolioId = searchParams.get('portfolioId');

    const logs = await prisma.dividendLog.findMany({
      where: portfolioId ? { asset: { portfolioId } } : undefined,
      include: {
        asset: {
          select: { id: true, ticker: true, name: true, classType: true },
        },
      },
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
    });

    // Aggregate by YYYY-MM (Brazilian calendar) for monthly chart
    const monthlyMap = new Map<string, Decimal>();
    for (const log of logs) {
      const monthKey = toBrazilCalendarDateKey(log.paymentDate).slice(0, 7);
      const prev = monthlyMap.get(monthKey) ?? new Decimal(0);
      monthlyMap.set(monthKey, prev.plus(new Decimal(log.netAmount.toString())));
    }

    const monthlyTotals = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, total]) => ({
        month,
        total: total.toDecimalPlaces(2).toNumber(),
      }));

    return NextResponse.json({
      logs: logs.map((l) => ({
        id: l.id,
        assetId: l.assetId,
        ticker: l.asset.ticker,
        assetName: l.asset.name,
        classType: l.asset.classType,
        paymentDate: l.paymentDate.toISOString(),
        type: l.type,
        netAmount: Number(l.netAmount),
        notes: l.notes,
      })),
      monthlyTotals,
    });
  } catch (error) {
    console.error('GET /api/dividends error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar os proventos.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = createDividendSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
        { status: 400 }
      );
    }

    const { assetId, paymentDate, type, netAmount, notes } = parsed.data;
    const netAmountDec = parseDecimalSafe(netAmount);
    if (!netAmountDec || netAmountDec.lte(0)) {
      return NextResponse.json(
        { error: 'O valor líquido deve ser maior que zero.' },
        { status: 400 }
      );
    }

    const parsedDate = parseInputDateToUtcNoon(paymentDate);
    if (!parsedDate) {
      return NextResponse.json(
        { error: 'Data de pagamento inválida.' },
        { status: 400 }
      );
    }

    const asset = await prisma.asset.findUnique({
      where: { id: assetId },
      select: { id: true },
    });
    if (!asset) {
      return NextResponse.json({ error: 'Ativo não encontrado.' }, { status: 404 });
    }

    const log = await prisma.dividendLog.create({
      data: {
        assetId,
        paymentDate: parsedDate,
        type,
        netAmount: new Prisma.Decimal(netAmountDec.toString()),
        notes: notes || null,
      },
    });

    return NextResponse.json({ id: log.id }, { status: 201 });
  } catch (error) {
    console.error('POST /api/dividends error:', error);
    return NextResponse.json(
      { error: 'Não foi possível registrar o provento.' },
      { status: 500 }
    );
  }
}
