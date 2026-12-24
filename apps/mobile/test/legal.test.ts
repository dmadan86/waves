import { describe, expect, it, vi } from 'vitest';

import { legalUrl } from '../src/lib/legal';

// Hoisted above the import by vitest.

vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn() }));
vi.mock('../src/lib/observability', () => ({ reportHandled: vi.fn() }));

describe('legalUrl', () => {
  it('points at the site page in the app language', () => {
    expect(legalUrl('terms', 'en')).toBe('https://wavs.co.in/en/terms');
    expect(legalUrl('privacy', 'ar')).toBe('https://wavs.co.in/ar/privacy');
  });

  it('falls back to English for a language the site does not publish', () => {
    expect(legalUrl('terms', 'fr')).toBe('https://wavs.co.in/en/terms');
  });
});

describe('feedback board', () => {
  it('opens the English board page on the public domain', async () => {
    const { FEEDBACK_BOARD_URL, openFeedbackBoard } = await import('../src/lib/legal');
    const WebBrowser = await import('expo-web-browser');
    vi.mocked(WebBrowser.openBrowserAsync).mockResolvedValue({ type: 'cancel' } as Awaited<
      ReturnType<typeof WebBrowser.openBrowserAsync>
    >);
    openFeedbackBoard();
    expect(FEEDBACK_BOARD_URL).toBe('https://openwaves.ai/en/feedback');
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(FEEDBACK_BOARD_URL);
  });
});
