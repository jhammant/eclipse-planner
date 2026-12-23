import { writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { circumstances, current, observerAt } from '../src/eclipse.ts';
import { places } from '../src/places.ts';

// Open-Meteo counts every location as a call and allows 600 a minute.
const CALLS_PER_MINUTE = 600;
const RETRY_AFTER_MS = 61_000;

/** ERA5 cloud cover is a snapshot on the hour, so take the nearest one. */
export function eclipseHour(p) {
  const peak = circumstances(observerAt(p.lat, p.lng, 0)).peak.time;
  return new Date(Math.round(+peak / 3600_000) * 3600_000).getUTCHours();
}

// One multi-location request per year, in UTC.
export async function collect(points, request = fetch, wait = pause) {
  const hours = points.map(eclipseHour);
  const gap = Math.max(1000, Math.ceil(points.length / CALLS_PER_MINUTE * 60_000 * 1.05));
  const result = Object.fromEntries(points.map(p => [p.name, { clear: 0, years: 0 }]));
  for (let year = 1996; year <= 2025; year++) {
    if (year > 1996) await wait(gap);
    const date = year + current.date.slice(4);
    const params = new URLSearchParams({
      latitude: points.map(p => p.lat).join(','),
      longitude: points.map(p => p.lng).join(','),
      start_date: date, end_date: date, hourly: 'cloud_cover', models: 'era5', timezone: 'GMT',
    });
    const url = 'https://archive-api.open-meteo.com/v1/archive?' + params;
    let res = await request(url);
    if (res.status === 429) {
      await wait(RETRY_AFTER_MS);
      res = await request(url);
    }
    if (!res.ok) throw new Error(`${date}: Open-Meteo returned ${res.status}`);
    const rows = await res.json();
    if (rows.length !== points.length) throw new Error('Incomplete location list on ' + date);
    points.forEach((p, i) => {
      const { time, cloud_cover } = rows[i].hourly;
      const hour = hours[i];
      const cloud = cloud_cover[hour];
      if (time[hour] !== date + 'T' + String(hour).padStart(2, '0') + ':00' ||
          !Number.isFinite(cloud) || cloud < 0 || cloud > 100) {
        throw new Error(`Missing or invalid cloud cover for ${p.name} on ${date}`);
      }
      result[p.name].years++;
      if (cloud < 30) result[p.name].clear++;
    });
  }
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = await collect(places);
  await writeFile(new URL('../src/cloud.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
}
