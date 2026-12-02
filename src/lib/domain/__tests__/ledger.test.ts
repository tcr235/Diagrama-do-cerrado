import { describe, expect, it } from 'vitest';
import { calculateLedgerPosition, validateLedgerChronology } from '../ledger';

describe('Ledger Accounting Engine (calculateLedgerPosition)', () => {
  it('calculates weighted average price including brokerage fees on BUY transactions', () => {
    const pos = calculateLedgerPosition([
      { type: 'BUY', date: '2025-01-10', quantity: '100', unitPrice: '20.00', fees: '10.00' },
      { type: 'BUY', date: '2025-02-10', quantity: '100', unitPrice: '30.00', fees: '10.00' },
    ]);

    // Total cost = (100*20 + 10) + (100*30 + 10) = 2010 + 3010 = 5020 / 200 = 25.10
    expect(pos.quantity.toNumber()).toBe(200);
    expect(pos.averagePrice.toNumber()).toBe(25.1);
    expect(pos.totalInvested.toNumber()).toBe(5020);
  });

  it('keeps average price unchanged on partial SELL transactions', () => {
    const pos = calculateLedgerPosition([
      { type: 'BUY', date: '2025-01-10', quantity: '100', unitPrice: '25.00', fees: '0' },
      { type: 'SELL', date: '2025-03-10', quantity: '40', unitPrice: '35.00', fees: '5.00' },
    ]);

    expect(pos.quantity.toNumber()).toBe(60);
    expect(pos.averagePrice.toNumber()).toBe(25);
    expect(pos.totalInvested.toNumber()).toBe(1500);
  });

  it('adjusts quantity and average price cleanly on SPLIT while keeping total cost invariant', () => {
    const pos = calculateLedgerPosition([
      { type: 'BUY', date: '2025-01-10', quantity: '50', unitPrice: '100.00', fees: '0' },
      { type: 'SPLIT', date: '2025-04-01', quantity: '2', unitPrice: '0', fees: '0' },
    ]);

    expect(pos.quantity.toNumber()).toBe(100);
    expect(pos.averagePrice.toNumber()).toBe(50);
    expect(pos.totalInvested.toNumber()).toBe(5000);
  });

  it('handles BONUS shares with attributed unit cost and preserves 8-decimal BTC precision', () => {
    const bonusPos = calculateLedgerPosition([
      { type: 'BUY', date: '2025-01-10', quantity: '100', unitPrice: '10.00', fees: '0' },
      { type: 'BONUS', date: '2025-05-01', quantity: '10', unitPrice: '5.00', fees: '0' },
    ]);
    // Total cost = 1000 + 50 = 1050 / 110 = 9.545454...
    expect(bonusPos.quantity.toNumber()).toBe(110);
    expect(bonusPos.totalInvested.toNumber()).toBe(1050);

    const btcPos = calculateLedgerPosition([
      { type: 'BUY', date: '2025-01-10', quantity: '0.00123456', unitPrice: '500000', fees: '0' },
      { type: 'BUY', date: '2025-02-10', quantity: '0.00000004', unitPrice: '500000', fees: '0' },
    ]);
    expect(btcPos.quantity.toFixed(8)).toBe('0.00123460');
  });

  it('processes same-day BUY before SELL regardless of array/createdAt order and resets PM on full sell + rebuy', () => {
    const pos = calculateLedgerPosition([
      // SELL listed before BUY on the same day!
      {
        id: 'tx-sell',
        type: 'SELL',
        date: '2025-04-10',
        quantity: '100',
        unitPrice: '30.00',
        fees: '0',
        createdAt: '2025-04-10T10:00:00Z',
      },
      {
        id: 'tx-buy-same-day',
        type: 'BUY',
        date: '2025-04-10',
        quantity: '100',
        unitPrice: '20.00',
        fees: '0',
        createdAt: '2025-04-10T12:00:00Z',
      },
      // Later rebuy establishes a completely clean new PM
      {
        id: 'tx-rebuy',
        type: 'BUY',
        date: '2025-08-15',
        quantity: '50',
        unitPrice: '40.00',
        fees: '10.00',
      },
    ]);

    expect(pos.quantity.toNumber()).toBe(50);
    // (50 * 40 + 10) / 50 = 40.20 (no residue from 20.00 buy!)
    expect(pos.averagePrice.toNumber()).toBe(40.2);
    expect(pos.totalInvested.toNumber()).toBe(2010);
  });

  it('rejects overselling via validateLedgerChronology and formats satoshis without scientific notation', () => {
    const oversell = validateLedgerChronology([
      { type: 'BUY', date: '2025-01-10', quantity: '10', unitPrice: '25' },
      { type: 'SELL', date: '2025-02-10', quantity: '15', unitPrice: '30' },
    ]);
    expect(oversell.valid).toBe(false);
    if (!oversell.valid) {
      expect(oversell.error).toContain('Saldo insuficiente');
    }

    // Valid exact 100% sell
    const exactSell = validateLedgerChronology([
      { type: 'BUY', date: '2025-01-10', quantity: '10', unitPrice: '25' },
      { type: 'SELL', date: '2025-02-10', quantity: '10', unitPrice: '30' },
    ]);
    expect(exactSell.valid).toBe(true);

    // Satoshi-level BTC never outputs "5e-8"
    const satoshi = calculateLedgerPosition([
      { type: 'BUY', date: '2025-01-10', quantity: '0.00000005', unitPrice: '500000', fees: '0' },
    ]);
    expect(satoshi.quantity.toString()).toBe('0.00000005');
    expect(satoshi.quantity.toString()).not.toContain('e');
  });
});
