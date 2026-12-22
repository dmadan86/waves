import type { Rates } from '@/components/tools';

const URL = 'https://api.frankfurter.dev/v1/latest?base=USD';

/**
 * European Central Bank reference rates, through the same free service the app
 * uses (supabase/functions/fx-rate). Only this server asks for them; nothing a
 * visitor types is part of the request.
 *
 * If the service is down during a build the page ships without rates and people
 * can type their own. If it is down during a later refresh this throws, which
 * makes Next keep serving the last good page.
 */
export async function getRates(): Promise<Rates | null> {
  try {
    const res = await fetch(URL, {
      next: { revalidate: 21600 },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`rates: HTTP ${res.status}`);
    const body = (await res.json()) as { date?: unknown; rates?: Record<string, unknown> };
    const rates = Object.fromEntries(
      Object.entries(body.rates ?? {}).filter(
        (e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0,
      ),
    );
    if (typeof body.date !== 'string' || !rates.EUR) throw new Error('rates: unexpected answer');
    return { date: body.date, rates: { ...rates, USD: 1 } };
  } catch (error) {
    if (process.env.NEXT_PHASE !== 'phase-production-build') throw error;
    console.warn('Currency page built without rates:', error);
    return null;
  }
}
