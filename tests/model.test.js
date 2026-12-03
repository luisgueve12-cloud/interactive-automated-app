import { describe, expect, it } from 'vitest';
import { demoWorkspace, emptyWorkspace, keyFor, normalizeCategory, round, summarize, validateWorkspace } from '../src/model.js';
import { filteredTransactions } from '../src/views.js';

describe('money rounding', () => {
  it('rounds to cents without float drift', () => {
    expect(round(0.1 + 0.2)).toBe(0.3);
    expect(round(1.005)).toBe(1.01);
    expect(round(-19.999)).toBe(-20);
  });
});

describe('duplicate key', () => {
  it('ignores case and spacing, but not amount or date', () => {
    const a = { date: '2026-03-01', name: ' Netflix  Inc ', amount: -15.49 };
    expect(keyFor(a)).toBe(keyFor({ ...a, name: 'netflix inc' }));
    expect(keyFor(a)).not.toBe(keyFor({ ...a, amount: -15.5 }));
    expect(keyFor(a)).not.toBe(keyFor({ ...a, date: '2026-03-02' }));
  });
});

describe('categories and validation', () => {
  it('keeps income and spend categories apart', () => {
    expect(['salary', 'freelance', 'refund', 'transfer', 'investment', 'other_income']).toContain(normalizeCategory('salary', 100));
    expect(normalizeCategory('salary', -100)).not.toBe('salary');
  });
  it('accepts the empty and demo workspaces', () => {
    expect(validateWorkspace(emptyWorkspace())).toBe(true);
    expect(validateWorkspace(demoWorkspace())).toBe(true);
  });
  it('rejects a bill with an out-of-range day or income category', () => {
    const ws = emptyWorkspace();
    ws.bills.push({ id: 'b1', name: 'Rent', amount: 100, day: 40, category: 'bills' });
    expect(validateWorkspace(ws)).toBe(false);
    ws.bills[0] = { id: 'b1', name: 'Rent', amount: 100, day: 10, category: 'salary' };
    expect(validateWorkspace(ws)).toBe(false);
  });
});

describe('summary and tile filters', () => {
  const state = filter => ({ workspace: demoWorkspace(), search: '', filter, category: '', periodMode: 'year', periodValue: '' });
  it('summarize returns income and spend totals', () => {
    const s = summarize(demoWorkspace());
    expect(s.cashIn).toBeGreaterThanOrEqual(0);
    expect(s.cashOut).toBeGreaterThanOrEqual(0);
  });
  it('income tile lists only positive entries', () => {
    const list = filteredTransactions(state('income'));
    expect(list.every(item => item.amount > 0)).toBe(true);
  });
  it('expenses tile lists only negative entries', () => {
    const list = filteredTransactions(state('expenses'));
    expect(list.every(item => item.amount < 0)).toBe(true);
  });
  it('debt tile lists debt category or card payments', () => {
    const s = { ...state('all'), category: 'debt' };
    expect(filteredTransactions(s).every(item => item.category === 'debt' || /payment|autopay/i.test(item.name))).toBe(true);
  });
});

import { accountBalances, monthlyChange, sumMoney, total } from '../src/model.js';

describe('cent-safe sums', () => {
  it('adds without float drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(total(Array.from({ length: 10 }, () => ({ amount: 0.1 })))).toBe(1);
  });
});

describe('monthly change', () => {
  const ws = { ...emptyWorkspace(), transactions: [
    { id: 'a', name: 'Pay', date: '2026-11-02', amount: 1000, category: 'salary' },
    { id: 'b', name: 'Food', date: '2026-11-03', amount: -50.1, category: 'food' },
    { id: 'c', name: 'Pay', date: '2026-10-02', amount: 900, category: 'salary' },
    { id: 'd', name: 'Food', date: '2026-10-03', amount: -20.2, category: 'food' },
  ] };
  it('compares month to date with the same days last month', () => {
    const change = monthlyChange(ws, new Date(2026, 10, 15));
    expect(change.income).toBe(1000);
    expect(change.spend).toBe(50.1);
    expect(change.priorSpend).toBe(20.2);
    expect(change.moves[0]).toMatchObject({ category: 'food', change: 29.9 });
    expect(change.savingsRate).toBe(95);
  });
});

describe('net worth', () => {
  it('splits accounts by prefix and subtracts debt', () => {
    const ws = { ...emptyWorkspace(), opening: 100, debts: [{ id: 'd1', name: 'Card', balance: 250.5, minimum: 25, apr: 20 }], transactions: [
      { id: 'a', name: '[Chase] Pay', date: '2026-01-02', amount: 500, category: 'salary' },
      { id: 'b', name: '[Chase] Food', date: '2026-01-03', amount: -20.1, category: 'food' },
    ] };
    const worth = accountBalances(ws, new Date(2026, 5, 1));
    expect(worth.rows.find(row => row.name === 'Chase').balance).toBe(479.9);
    expect(worth.cash).toBe(579.9);
    expect(worth.netWorth).toBe(329.4);
  });
});
