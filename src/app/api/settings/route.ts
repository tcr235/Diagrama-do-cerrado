import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { safeParseJson } from '@/lib/api-helpers';
import { getOrCreateSystemSettings } from '@/lib/portfolio-service';

const updateSettingsSchema = z.object({
  cdiRateAnnual: z.number().min(0).max(1).optional(),
  ipcaRateAnnual: z.number().min(0).max(1).optional(),
  useRealIpcaForIncome: z.boolean().optional(),
});

export async function GET() {
  try {
    const settings = await getOrCreateSystemSettings();
    return NextResponse.json({
      cdiRateAnnual: Number(settings.cdiRateAnnual),
      ipcaRateAnnual: Number(settings.ipcaRateAnnual),
      useRealIpcaForIncome: settings.useRealIpcaForIncome,
      updatedAt: settings.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error('GET /api/settings error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar as configurações.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const jsonResult = await safeParseJson(request);
    if (!jsonResult.ok) return jsonResult.response;

    const parsed = updateSettingsSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Taxas macroeconômicas inválidas.' },
        { status: 400 }
      );
    }

    const updated = await prisma.systemSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        cdiRateAnnual: new Prisma.Decimal(
          (parsed.data.cdiRateAnnual ?? 0.1325).toString()
        ),
        ipcaRateAnnual: new Prisma.Decimal(
          (parsed.data.ipcaRateAnnual ?? 0.045).toString()
        ),
        useRealIpcaForIncome: parsed.data.useRealIpcaForIncome ?? false,
      },
      update: {
        ...(parsed.data.cdiRateAnnual !== undefined
          ? {
              cdiRateAnnual: new Prisma.Decimal(
                parsed.data.cdiRateAnnual.toString()
              ),
            }
          : {}),
        ...(parsed.data.ipcaRateAnnual !== undefined
          ? {
              ipcaRateAnnual: new Prisma.Decimal(
                parsed.data.ipcaRateAnnual.toString()
              ),
            }
          : {}),
        ...(parsed.data.useRealIpcaForIncome !== undefined
          ? { useRealIpcaForIncome: parsed.data.useRealIpcaForIncome }
          : {}),
      },
    });

    return NextResponse.json({
      cdiRateAnnual: Number(updated.cdiRateAnnual),
      ipcaRateAnnual: Number(updated.ipcaRateAnnual),
      useRealIpcaForIncome: updated.useRealIpcaForIncome,
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error('PATCH /api/settings error:', error);
    return NextResponse.json(
      { error: 'Não foi possível salvar as taxas.' },
      { status: 500 }
    );
  }
}
