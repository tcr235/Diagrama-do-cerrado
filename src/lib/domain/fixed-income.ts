import Decimal from 'decimal.js';
import { toBrazilCalendarDateKey, type FixedIncomeDetails } from './types';

export interface MacroRates {
  /** Annual CDI as decimal fraction (e.g. 0.1325 for 13.25% a.a.) */
  cdiRateAnnual: Decimal.Value;
  /** Annual IPCA as decimal fraction (e.g. 0.045 for 4.5% a.a.) */
  ipcaRateAnnual: Decimal.Value;
  /** If true, projects IPCA bonds using only the real spread to preserve purchasing power */
  useRealIpcaForIncome?: boolean;
}

export interface FixedIncomeEstimate {
  grossAnnualRate: Decimal;
  irRate: Decimal;
  netAnnualRate: Decimal;
  netMonthlyRate: Decimal;
  estimatedMonthlyIncome: Decimal;
  estimatedAnnualIncome: Decimal;
}

/**
 * Regressive Brazilian Income Tax table for Fixed Income (Renda Fixa):
 * - Exempt (LCI/LCA/CRI/CRA/Debênture Incentivada): 0%
 * - Up to 180 days: 22.5%
 * - 181 to 360 days: 20.0%
 * - 361 to 720 days: 17.5%
 * - Over 720 days: 15.0%
 */
export function getFixedIncomeIRRate(
  isTaxExempt: boolean,
  holdingDays: number
): Decimal {
  if (isTaxExempt) return new Decimal(0);
  if (holdingDays <= 180) return new Decimal('0.225');
  if (holdingDays <= 360) return new Decimal('0.20');
  if (holdingDays <= 720) return new Decimal('0.175');
  return new Decimal('0.15');
}

/**
 * Compound conversion from annual rate to equivalent monthly rate:
 * r_mensal = (1 + r_anual)^(1/12) - 1
 */
export function annualToMonthlyCompoundRate(annualRate: Decimal.Value): Decimal {
  const r = new Decimal(annualRate);
  if (r.lte(-1)) return new Decimal(0);
  return new Decimal(1).plus(r).pow(new Decimal(1).div(12)).minus(1);
}

/**
 * Estimates net annual and compound monthly passive income for Brazilian Fixed Income titles.
 */
export function estimateFixedIncomeReturn(params: {
  details: FixedIncomeDetails | null;
  currentValue: Decimal.Value;
  isTaxExempt: boolean;
  macroRates: MacroRates;
  referenceDate?: Date;
  fallbackApplicationDate?: Date | null;
}): FixedIncomeEstimate {
  const currentValue = new Decimal(params.currentValue || 0);
  const cdi = new Decimal(params.macroRates.cdiRateAnnual || 0);
  const ipca = new Decimal(params.macroRates.ipcaRateAnnual || 0);

  if (!params.details || currentValue.lte(0)) {
    return {
      grossAnnualRate: new Decimal(0),
      irRate: new Decimal(0),
      netAnnualRate: new Decimal(0),
      netMonthlyRate: new Decimal(0),
      estimatedMonthlyIncome: new Decimal(0),
      estimatedAnnualIncome: new Decimal(0),
    };
  }

  let grossAnnualRate = new Decimal(0);
  const contracted = new Decimal(params.details.contractedRate || 0);

  switch (params.details.indexer) {
    case 'PRE': {
      // contractedRate is stored as percentage e.g. 14.42 -> 0.1442
      grossAnnualRate = contracted.div(100);
      break;
    }
    case 'CDI': {
      // contractedRate is % of CDI e.g. 110 -> 1.10 * cdi
      grossAnnualRate = contracted.div(100).mul(cdi);
      break;
    }
    case 'SELIC': {
      // contractedRate is spread % a.a. over Selic/CDI (e.g. 0.06 -> (1 + cdi) * (1 + 0.0006) - 1)
      const spread = contracted.div(100);
      grossAnnualRate = new Decimal(1).plus(cdi).mul(new Decimal(1).plus(spread)).minus(1);
      break;
    }
    case 'IPCA': {
      // contractedRate is real spread % e.g. 6.5 -> 0.065
      const realSpread = contracted.div(100);
      if (params.macroRates.useRealIpcaForIncome) {
        grossAnnualRate = realSpread;
      } else {
        grossAnnualRate = new Decimal(1).plus(ipca).mul(new Decimal(1).plus(realSpread)).minus(1);
      }
      break;
    }
  }

  const refDate = params.referenceDate ?? new Date();
  const appDateSource = params.details.applicationDate || params.fallbackApplicationDate || null;

  let holdingDays = 721; // default long-term bracket (15%) if no application date known
  if (appDateSource) {
    const refKey = toBrazilCalendarDateKey(refDate);
    const appKey = toBrazilCalendarDateKey(appDateSource);
    if (refKey && appKey) {
      const [ry, rm, rd] = refKey.split('-').map(Number);
      const [ay, am, ad] = appKey.split('-').map(Number);
      const refUtc = Date.UTC(ry, rm - 1, rd);
      const appUtc = Date.UTC(ay, am - 1, ad);
      holdingDays = Math.max(0, Math.round((refUtc - appUtc) / 86_400_000));
    }
  }

  const irRate = getFixedIncomeIRRate(params.isTaxExempt, holdingDays);
  const netAnnualRate = grossAnnualRate.mul(new Decimal(1).minus(irRate));
  const netMonthlyRate = annualToMonthlyCompoundRate(netAnnualRate);
  const estimatedMonthlyIncome = currentValue.mul(netMonthlyRate);
  const estimatedAnnualIncome = currentValue.mul(netAnnualRate);

  return {
    grossAnnualRate,
    irRate,
    netAnnualRate,
    netMonthlyRate,
    estimatedMonthlyIncome,
    estimatedAnnualIncome,
  };
}
