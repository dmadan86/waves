// @vitest-environment happy-dom
import AsyncStorage from '@react-native-async-storage/async-storage';
import { describe, expect, it, vi } from 'vitest';

import { CurrencyChoices, CurrencySheet } from '@/components/expense/CurrencySheet';

import { flush, mount } from './covD-F4-util';

describe('CurrencySheet', () => {
  it('lists currencies, searches, picks and remembers recent', async () => {
    await AsyncStorage.setItem('capture:recentCurrencies', JSON.stringify(['EUR', 7, 'USD']));
    const onPick = vi.fn();
    const d = await mount(
      <CurrencySheet value="INR" onPick={onPick} onClose={() => {}} featured={['VND', 'VND']} />,
    );
    await flush(3);
    expect(d.has('INR')).toBe(true);
    expect(d.labels().some((l) => l.startsWith('VND'))).toBe(true);
    await d.tap(/^EUR,/);
    expect(onPick).toHaveBeenCalledWith('EUR');
    expect(JSON.parse((await AsyncStorage.getItem('capture:recentCurrencies')) ?? '[]')[0]).toBe(
      'EUR',
    );
    const search = document.querySelector('input')!;
    await d.input(search.getAttribute('aria-label') ?? 0, 'dollar');
    expect(d.labels().some((l) => l.startsWith('USD'))).toBe(true);
    expect(d.labels().some((l) => l.startsWith('INR,'))).toBe(false);
    await d.input(0, 'zzzzqq');
    expect(d.labels().filter((l) => /^[A-Z]{3},/.test(l))).toHaveLength(0);
  });

  it('seeds recent cards with the current value when nothing is stored', async () => {
    await AsyncStorage.removeItem('capture:recentCurrencies');
    const d = await mount(
      <CurrencyChoices value="USD" onPick={() => {}} options={['INR', 'USD', 'XYZ']} />,
    );
    const radios = d.labels().filter((l) => /^[A-Z]{3},/.test(l));
    expect(radios[0]).toMatch(/^USD/);
    expect(d.has('XYZ')).toBe(true);
  });
});
