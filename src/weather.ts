import type { Circumstances } from './eclipse';

export interface CloudForecast {
  time: Date;
  totalCloud: number;
}

/** Only request a short-range forecast, in UTC so the spot clock can format it. */
export async function fetchCloudForecast(
  lat: number, lng: number, date: string, c: Circumstances,
): Promise<CloudForecast[] | null> {
  const first = +(c.partialBegin ?? c.peak).time;
  const last = +(c.partialEnd ?? c.peak).time;
  if (Date.now() > last || first - Date.now() > 6 * 86400_000) return null;
  const params = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lng.toFixed(4),
    hourly: 'cloud_cover', start_date: date, end_date: date, timezone: 'GMT',
  });
  try {
    const res = await fetch('https://api.open-meteo.com/v1/forecast?' + params);
    if (!res.ok) return null;
    const { hourly } = await res.json();
    const rows: CloudForecast[] = hourly.time.map((t: string, i: number) => ({
      time: new Date(t + 'Z'), totalCloud: hourly.cloud_cover[i],
    }));
    return rows.filter(f => Number.isFinite(f.totalCloud) && +f.time + 3600_000 > first && +f.time <= last);
  } catch {
    return null;
  }
}
