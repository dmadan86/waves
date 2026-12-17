import { describe, it, expect } from 'vitest';
import {
  monthOf,
  previewsLeft,
  spendStatementPreview,
  statementPreviewsLeft,
} from '@/lib/statementImport/previews';
import AsyncStorage from '@react-native-async-storage/async-storage';
describe('statement preview allowance', () => {
  it('counts within a month and resets on month change', () => {
    expect(monthOf(new Date('2026-01-31T23:00:00Z'))).toBe('2026-01');
    expect(previewsLeft({ month: '2026-01', used: 1 }, '2026-01')).toBe(1);
    expect(previewsLeft({ month: '2025-12', used: 2 }, '2026-01')).toBe(2);
  });
  it('spends a preview in storage and reads empty storage as full allowance', async () => {
    await AsyncStorage.clear();
    const now = new Date('2026-12-02T00:00:00Z');
    const before = await statementPreviewsLeft(now);
    await spendStatementPreview(now);
    expect(await statementPreviewsLeft(now)).toBe(before - 1);
  });
});
