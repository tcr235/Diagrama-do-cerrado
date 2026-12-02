import Decimal from 'decimal.js';
import type { TransactionType } from './types';

export interface LedgerTransactionInput {
  type: TransactionType | string;
  date: Date | string;
  quantity: Decimal.Value;
  unitPrice: Decimal.Value;
  fees?: Decimal.Value;
  createdAt?: Date | string;
}

export interface LedgerPosition {
  quantity: Decimal;
  averagePrice: Decimal;
  totalInvested: Decimal;
  firstBuyDate: Date | null;
}

/**
 * Pure accounting ledger calculator (Brazilian IRPF weighted average cost rules).
 * - BUY: adds quantity; total cost = qty * unitPrice + fees; updates weighted average price.
 * - SELL: subtracts quantity; average price remains unchanged (unless position goes to 0).
 * - SPLIT: quantity *= factor (stored in tx.quantity); averagePrice /= factor; total cost unchanged.
 * - BONUS: adds bonus shares; adds qty * unitPrice (cost attributed by company) to total cost; recalculates PM.
 */
export function calculateLedgerPosition(
  transactions: LedgerTransactionInput[]
): LedgerPosition {
  if (transactions.length === 0) {
    return {
      quantity: new Decimal(0),
      averagePrice: new Decimal(0),
      totalInvested: new Decimal(0),
      firstBuyDate: null,
    };
  }

  const ordered = [...transactions].sort((a, b) => {
    const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (dateDiff !== 0) return dateDiff;
    const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return createdA - createdB;
  });

  let quantity = new Decimal(0);
  let averagePrice = new Decimal(0);
  let firstBuyDate: Date | null = null;

  for (const tx of ordered) {
    const txQty = new Decimal(tx.quantity || 0);
    const txPrice = new Decimal(tx.unitPrice || 0);
    const txFees = new Decimal(tx.fees || 0);

    switch (tx.type) {
      case 'BUY': {
        if (txQty.lte(0)) break;
        if (!firstBuyDate) {
          firstBuyDate = new Date(tx.date);
        }
        const currentCost = quantity.mul(averagePrice);
        const purchaseCost = txQty.mul(txPrice).plus(txFees);
        const newQty = quantity.plus(txQty);
        averagePrice = newQty.gt(0)
          ? currentCost.plus(purchaseCost).div(newQty)
          : new Decimal(0);
        quantity = newQty;
        break;
      }

      case 'SELL': {
        if (txQty.lte(0)) break;
        const newQty = quantity.minus(txQty);
        if (newQty.lte(0)) {
          quantity = new Decimal(0);
          averagePrice = new Decimal(0);
        } else {
          quantity = newQty;
          // Average price stays unchanged on partial sale
        }
        break;
      }

      case 'SPLIT': {
        // tx.quantity holds the split multiplier (e.g. 2 for 2:1 split, 0.1 for 10:1 reverse split)
        if (txQty.lte(0) || quantity.lte(0)) break;
        quantity = quantity.mul(txQty);
        averagePrice = averagePrice.div(txQty);
        break;
      }

      case 'BONUS': {
        if (txQty.lte(0)) break;
        const currentCost = quantity.mul(averagePrice);
        const bonusCost = txQty.mul(txPrice);
        const newQty = quantity.plus(txQty);
        averagePrice = newQty.gt(0)
          ? currentCost.plus(bonusCost).div(newQty)
          : new Decimal(0);
        quantity = newQty;
        break;
      }

      default:
        break;
    }
  }

  const totalInvested = quantity.mul(averagePrice);

  return {
    quantity,
    averagePrice,
    totalInvested,
    firstBuyDate,
  };
}
