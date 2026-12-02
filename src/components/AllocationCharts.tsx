'use client';

import React from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  formatBRL,
  formatPercent,
  type PortfolioDashboardDTO,
} from '@/lib/domain/types';

interface AllocationChartsProps {
  classBreakdown: PortfolioDashboardDTO['classBreakdown'];
  totalMarketValue: number;
}

export function AllocationCharts({
  classBreakdown,
  totalMarketValue,
}: AllocationChartsProps) {
  const pieData = classBreakdown
    .filter((c) => c.currentValue > 0)
    .map((c) => ({
      name: c.label,
      value: c.currentValue,
      pct: c.currentPercentage,
      color: c.color,
    }));

  const barData = classBreakdown
    .filter((c) => c.targetPercentage > 0 || c.currentPercentage > 0)
    .map((c) => ({
      name: c.label.replace('Fundos Imobiliários', 'FIIs').replace('Ações Nacionais', 'Ações'),
      Atual: Number(c.currentPercentage.toFixed(2)),
      Meta: Number(c.targetPercentage.toFixed(2)),
      color: c.color,
    }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Donut chart: Current allocation */}
      <div className="lg:col-span-5 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-baseline justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Composição atual por classe
            </h3>
            <p className="text-xs text-ink-muted">
              Patrimônio investido distribuído no mercado
            </p>
          </div>
          <span className="text-xs font-medium text-ink-muted tabular-nums">
            {formatBRL(totalMarketValue)}
          </span>
        </div>

        {pieData.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-sm text-ink-muted">
            Registre compras para visualizar a distribuição da carteira.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: number) => [formatBRL(val), 'Valor atual']}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8E5',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2.5">
              {pieData.map((item) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate text-ink font-medium">
                      {item.name}
                    </span>
                  </div>
                  <div className="text-right tabular-nums pl-2">
                    <span className="font-semibold text-ink">
                      {formatPercent(item.pct, 1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bar chart: Current vs Target % */}
      <div className="lg:col-span-7 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-baseline justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Alocação atual versus meta do Diagrama
            </h3>
            <p className="text-xs text-ink-muted">
              Percentual investido comparado ao objetivo definido por classe
            </p>
          </div>
        </div>

        {barData.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-sm text-ink-muted">
            Configure as metas percentuais da carteira.
          </div>
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEC" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#52635D' }}
                  axisLine={{ stroke: '#E2E8E5' }}
                  tickLine={false}
                />
                <YAxis
                  unit="%"
                  tick={{ fontSize: 11, fill: '#7D8E88' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    `${value.toFixed(1)}%`,
                    name,
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8E5',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                />
                <Bar
                  dataKey="Atual"
                  fill="#1B5E4B"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="Meta"
                  fill="#C7D6D0"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
