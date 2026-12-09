// Currency rates against USD from a free, keyless endpoint, with a fallback table.
import { fetchJson } from './http.ts';

// Approximate fallback rates (units per 1 USD). Used only when the live fetch fails.
const FALLBACK: Record<string, number> = {
  USD: 1, INR: 88, EUR: 0.86, GBP: 0.75, SGD: 1.3, AUD: 1.52, CAD: 1.38, JPY: 150, AED: 3.67,
  CHF: 0.8, CNY: 7.1, HKD: 7.8, KRW: 1400, BRL: 5.4, MXN: 18.5, NGN: 1500, KES: 129, ZAR: 17.6,
  IDR: 16500, MYR: 4.2, PHP: 58, THB: 32.5, VND: 26000, PKR: 280, BDT: 122, LKR: 300, NPR: 140,
  SEK: 9.5, NOK: 10, DKK: 6.4, PLN: 3.65, TRY: 42, SAR: 3.75, QAR: 3.64, EGP: 48, NZD: 1.72,
  USDC: 1, USDT: 1,
};

export interface Fx {
  date: string;
  rates: Record<string, number>;
}

export async function loadFx(): Promise<Fx> {
  try {
    const r = await fetchJson<{ result: string; time_last_update_utc: string; rates: Record<string, number> }>(
      'https://open.er-api.com/v6/latest/USD',
      { retries: 1, timeoutMs: 15_000 },
    );
    if (r.result !== 'success') throw new Error('fx: bad result');
    return { date: new Date(r.time_last_update_utc).toISOString(), rates: { ...FALLBACK, ...r.rates } };
  } catch {
    return { date: 'fallback', rates: FALLBACK };
  }
}

export function toUsd(amount: number | undefined, currency: string | undefined, fx: Fx): number | undefined {
  if (amount === undefined) return undefined;
  const rate = fx.rates[(currency ?? 'USD').toUpperCase()];
  if (!rate) return undefined;
  return Math.round(amount / rate);
}
