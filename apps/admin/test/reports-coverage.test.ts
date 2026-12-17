import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock('../src/lib/googleAuth', () => ({ googleAccessToken: vi.fn(async () => 'test-token') }));

import { ascReport } from '../src/lib/ascReports';
import { gscReport, mapTop, mapTotals, windows } from '../src/lib/gsc';
import { playReport, reportMonths } from '../src/lib/playReports';
import { mapPsi, missingToday, runPsi } from '../src/lib/psi';
import { clickThrough, fillDays, formatPct, normalise, share } from '../src/lib/webStats';

const STORE_ENV = [
  'ASC_KEY_ID',
  'ASC_ISSUER_ID',
  'ASC_PRIVATE_KEY',
  'ASC_APP_ID',
  'PLAY_REPORTS_SA_JSON',
  'GSC_SA_JSON',
  'GSC_SITE_URL',
  'PSI_API_KEY',
];

// Start every test disconnected, with a network that fails loudly instead of reaching a store.
beforeEach(() => {
  for (const k of STORE_ENV) delete process.env[k];
  vi.stubGlobal('fetch', async (url: unknown) => {
    throw new Error(`unexpected network call in a test: ${String(url)}`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ASC_KEY_ID;
  delete process.env.ASC_ISSUER_ID;
  delete process.env.ASC_PRIVATE_KEY;
  delete process.env.ASC_APP_ID;
  delete process.env.PLAY_REPORTS_SA_JSON;
  delete process.env.GSC_SA_JSON;
  delete process.env.GSC_SITE_URL;
  delete process.env.PSI_API_KEY;
});

describe('store reports and Google data helpers', () => {
  it('handles disconnected stores and reports bounded windows', async () => {
    expect(await ascReport()).toEqual({ status: 'not_connected' });
    expect(await playReport()).toEqual({ status: 'not_connected' });
    expect(reportMonths(new Date('2026-01-12T00:00:00Z'))).toEqual(['202601', '202512']);
    expect(windows(new Date('2026-12-17T00:00:00Z')).end).toBe('2026-12-15');
  });

  it('handles an empty Play bucket response without contacting the network', async () => {
    process.env.PLAY_REPORTS_SA_JSON =
      '{"client_email":"admin@example.test","private_key":"unused"}';
    const fetchMock = vi.fn(async () => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await playReport()).toEqual({ status: 'ok', days: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.every(
        ([url]) => new URL(String(url)).hostname === 'storage.googleapis.com',
      ),
    ).toBe(true);
  });

  it('reads GSC through mocked fetch and maps totals, queries and pages', async () => {
    process.env.GSC_SA_JSON = '{"client_email":"admin@example.test","private_key":"unused"}';
    process.env.GSC_SITE_URL = 'sc-domain:wavs.co.in';
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            rows: [{ keys: ['waves'], clicks: 7, impressions: 70, ctr: 0.1, position: 2 }],
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await gscReport();
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.report.current.clicks).toBe(7);
      expect(result.report.queries[0].label).toBe('waves');
      expect(result.report.pages[0].impressions).toBe(70);
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(mapTotals(undefined).clicks).toBe(0);
    expect(mapTop([{ clicks: 1, impressions: 2, ctr: 0.5, position: 1 }])[0].label).toBe('');
  });

  it('maps PSI values and calls its endpoint with deterministic mocked data', async () => {
    const body = {
      lighthouseResult: {
        categories: { performance: { score: 0.91 }, accessibility: { score: 0.8 } },
        audits: {
          'largest-contentful-paint': { numericValue: 1234.6 },
          'cumulative-layout-shift': { numericValue: 0.12345 },
        },
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
    );
    expect(mapPsi(body)).toEqual({ performance: 91, accessibility: 80, lcpMs: 1235, cls: 0.123 });
    expect(await runPsi('mobile')).toEqual({
      performance: 91,
      accessibility: 80,
      lcpMs: 1235,
      cls: 0.123,
    });
    expect(
      missingToday(
        [
          {
            day: '2026-12-17',
            strategy: 'mobile',
            performance: 1,
            accessibility: 1,
            lcpMs: 1,
            cls: 0,
          },
        ],
        '2026-12-17',
      ),
    ).toEqual(['desktop']);
  });

  it('normalises website aggregates and handles empty denominators', () => {
    expect(
      normalise({
        views: '12' as unknown as number,
        sources: [
          { label: 'Search', views: '8' as unknown as number, clicks: '2' as unknown as number },
        ],
      }).sources[0],
    ).toEqual({ label: 'Search', views: 8, clicks: 2 });
    expect(clickThrough(2, 4)).toBe(0.5);
    expect(clickThrough(0, 0)).toBeNull();
    expect(formatPct(null)).toBe('-');
    expect(formatPct(0.125, 0)).toBe('13%');
    expect(share(2, 0)).toBe(0);
    expect(
      fillDays([{ day: '2026-12-17', views: 4 }], 2, new Date('2026-12-17T00:00:00Z')),
    ).toEqual([
      { day: '2026-12-16', value: 0 },
      { day: '2026-12-17', value: 4 },
    ]);
  });
});
