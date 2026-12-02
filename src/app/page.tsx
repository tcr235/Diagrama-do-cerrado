import React from 'react';
import { prisma } from '@/lib/prisma';
import { getPortfolioDashboard } from '@/lib/portfolio-service';
import { MeuDiagramaApp } from '@/components/MeuDiagramaApp';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const portfolios = await prisma.portfolio.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      _count: { select: { assets: true } },
    },
  });

  const listItems = portfolios.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    assetsCount: p._count.assets,
  }));

  const firstId = listItems[0]?.id ?? null;
  const initialDashboard = firstId
    ? await getPortfolioDashboard(firstId, { skipExternalFetch: true })
    : null;

  return (
    <MeuDiagramaApp
      initialPortfolios={listItems}
      initialDashboard={initialDashboard}
    />
  );
}
