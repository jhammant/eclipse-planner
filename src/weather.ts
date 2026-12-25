import type { Circumstances } from './eclipse';
import { LIMITS_MS, within } from './within.ts';

export interface CloudForecast {
  time: Date;
  totalCloud: number;
}

/** The rows, or why there are none: it is too early or too late to ask, or nobody answered. */
export type ForecastResult = CloudForecast[] | 'not-now' | 'failed';

const SIX_DAYS = 6 * 86400_000;

/**
 * Only request a short-range forecast, in UTC so the spot clock can format it. It starts with the
 * whole day six days before, because that is the day the page and the calendar files name.
 */
export async function fetchCloudForecast(
  lat: number, lng: number, date: string, c: Circumstances,
): Promise<ForecastResult> {
  const first = +(c.partialBegin ?? c.peak).time;
  const last = +(c.partialEnd ?? c.peak).time;
  if (Date.now() > last || Date.now() < Date.parse(date) - SIX_DAYS) return 'not-now';
  const params = new URLSearchParams({
    // A kilometre is finer than any cloud forecast, and says less about whose garden it is.
    latitude: lat.toFixed(2), longitude: lng.toFixed(2),
    hourly: 'cloud_cover', start_date: date, end_date: date, timezone: 'GMT',
  });
  try {
    const { hourly } = await within(LIMITS_MS.forecast, async signal => {
      const res = await fetch('https://api.open-meteo.com/v1/forecast?' + params, { signal });
      if (!res.ok) throw new Error('Forecast failed');
      return res.json();
    });
    const rows: CloudForecast[] = hourly.time.map((t: string, i: number) => ({
      time: new Date(t + 'Z'), totalCloud: hourly.cloud_cover[i],
    }));
    const seen = rows.filter(f => Number.isFinite(f.totalCloud) && +f.time + 3600_000 > first && +f.time <= last);
    return seen.length ? seen : 'failed';
  } catch {
    return 'failed';
  }
}
