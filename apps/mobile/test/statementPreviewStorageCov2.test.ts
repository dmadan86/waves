import { describe, it, expect } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { statementPreviewsLeft } from '@/lib/statementImport/previews';
describe('preview storage recovery', () => {
  it('ignores invalid JSON and malformed stored values', async () => {
    await AsyncStorage.setItem('waves.statementPreviews.v1', 'no-json');
    expect(await statementPreviewsLeft(new Date('2026-12-01'))).toBe(2);
    await AsyncStorage.setItem(
      'waves.statementPreviews.v1',
      JSON.stringify({ month: 2, used: 'x' }),
    );
    expect(await statementPreviewsLeft(new Date('2026-12-01'))).toBe(2);
  });
});
