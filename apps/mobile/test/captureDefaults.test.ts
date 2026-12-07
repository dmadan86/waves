import { beforeEach, describe, expect, it } from 'vitest';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  lastPaymentFor,
  loadAgain,
  noteAgain,
  noteLastPayment,
  withAgain,
  type AgainEntry,
} from '../src/lib/captureDefaults';

const chai: AgainEntry = {
  dest: 'personal',
  amount: '2000',
  currency: 'INR',
  note: 'Chai',
  category: null,
  categoryMeta: null,
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('last payment method', () => {
  it('is remembered per space', async () => {
    await noteLastPayment('u1', 'g1', 'debit');
    await noteLastPayment('u1', 'personal', 'upi');
    expect(await lastPaymentFor('u1', 'g1')).toBe('debit');
    expect(await lastPaymentFor('u1', 'personal')).toBe('upi');
    expect(await lastPaymentFor('u1', 'g2')).toBeNull();
  });

  it('is not shared with another account on the same phone', async () => {
    await noteLastPayment('u1', 'g1', 'debit');
    expect(await lastPaymentFor('u2', 'g1')).toBeNull();
  });
});

describe('again entries', () => {
  it('puts the newest first and does not repeat the same expense', () => {
    const lunch = { ...chai, note: 'Lunch', amount: '18000' };
    const list = withAgain(withAgain([chai], lunch), { ...chai, note: ' chai ' });
    expect(list.map((e) => e.note)).toEqual([' chai ', 'Lunch']);
  });

  it('keeps only positive amounts', async () => {
    await noteAgain('u1', { ...chai, amount: '0' });
    await noteAgain('u1', chai);
    expect((await loadAgain('u1')).map((e) => e.amount)).toEqual(['2000']);
  });

  it('is not shown to another account on the same phone', async () => {
    await noteAgain('u1', chai);
    expect(await loadAgain('u2')).toEqual([]);
  });
});
