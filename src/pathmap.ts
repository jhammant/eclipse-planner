import data from './path.json' with { type: 'json' };
import rows from './limits.json' with { type: 'json' };
import { circumstances, duration, observerAt } from './eclipse.ts';
import { findPlace } from './places.ts';

/** Drawn at build time from NASA's path table, so the browser gets a plain picture. */
const SCALE = 20;
const [west, south, east, north] = data.frame;
// One stretch for the whole map, right in the middle of it.
const across = SCALE * Math.cos((28 * Math.PI) / 180);
const width = Math.round((east - west) * across);
const height = Math.round((north - south) * SCALE);

type Point = number[];
const x = (lng: number) => ((lng - west) * across).toFixed(1);
const y = (lat: number) => ((north - lat) * SCALE).toFixed(1);
const line = (points: Point[]) => 'M' + points.map(([lat, lng]) => `${x(lng)} ${y(lat)}`).join('L');

type Label = { town: string; dx: number; dy: number; anchor: 'start' | 'middle' | 'end'; minor?: boolean };

/** Labels sit clear of the band, because words on top of it are hard to read. `minor` ones are left out on phones. */
const labels: Label[] = [
  { town: 'Seville', dx: 4, dy: -14, anchor: 'end' },
  { town: 'Málaga', dx: 0, dy: -16, anchor: 'start', minor: true },
  { town: 'Tarifa', dx: -118, dy: 56, anchor: 'start' },
  { town: 'Oran', dx: 12, dy: 54, anchor: 'start', minor: true },
  { town: 'Tunis', dx: 0, dy: -16, anchor: 'middle' },
  { town: 'Sfax', dx: 0, dy: 80, anchor: 'end' },
  { town: 'Benghazi', dx: -6, dy: 58, anchor: 'end', minor: true },
  { town: 'Cairo', dx: 0, dy: -16, anchor: 'middle' },
  { town: 'Luxor', dx: -46, dy: 0, anchor: 'end' },
  { town: 'Aswan', dx: -14, dy: 14, anchor: 'end', minor: true },
  { town: 'Jeddah', dx: -56, dy: 14, anchor: 'end' },
  { town: 'Sana’a', dx: -16, dy: 6, anchor: 'end', minor: true },
];

function town({ town: name, dx, dy, anchor, minor }: Label): string {
  const p = findPlace(name)!;
  const c = circumstances(observerAt(p.lat, p.lng, 0))!;
  const total = c.totalSeconds > 0 && !c.edge;
  const length = total ? ` <tspan class="length">${duration(c.totalSeconds)}</tspan>` : '';
  return `<g class="${total ? 'total' : 'partial'}${minor ? ' minor' : ''}" transform="translate(${x(p.lng)} ${y(p.lat)})">
    <circle r="6"/><text x="${dx}" y="${dy}" text-anchor="${anchor}">${name}${length}</text></g>`;
}

export function pathMap(): string {
  const coast = data.coast.map(ring => line(ring.map(([lng, lat]) => [lat, lng])) + 'Z').join('');
  const band = line([...rows.map(r => r.north), ...rows.map(r => r.south).reverse()]) + 'Z';
  return `<figure class="path-map">
  <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Map of the path of totality, from the Atlantic across the Strait of Gibraltar, North Africa, Luxor and Jeddah to Yemen. It then crosses the tip of Somalia, off this map. The table below has the same places with times.">
    <path class="land" d="${coast}"/>
    <path class="band" d="${band}"/>
    <path class="centre" d="${line(rows.map(r => r.centre))}"/>
    ${labels.map(town).join('\n    ')}
  </svg>
  <figcaption>Inside the broad band the Sun is fully covered. Open circles are towns that miss it, however close they look. Past the corner of this map the band goes on across the tip of Somalia and the Indian Ocean.</figcaption>
</figure>`;
}
