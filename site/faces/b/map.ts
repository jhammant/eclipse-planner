/** Plate II: the track of the shadow, drawn at build time from NASA's table and Natural Earth's coastline. */
import data from '../../../src/path.json' with { type: 'json' };
import type { Site } from '../../model.ts';

const SCALE = 20;
const [west, south, east, north] = data.frame;
const across = SCALE * Math.cos((28 * Math.PI) / 180);
const width = Math.round((east - west) * across);
const height = Math.round((north - south) * SCALE);
const x = (lng: number) => (lng - west) * across;
const y = (lat: number) => (north - lat) * SCALE;
const line = (points: number[][]) => 'M' + points.map(([lat, lng]) => `${x(lng).toFixed(1)} ${y(lat).toFixed(1)}`).join('L');

const LABELS: Record<string, [number, number, string]> = {
  Seville: [-6, -14, 'end'], Tarifa: [-96, 52, 'start'], Oran: [10, 50, 'start'], Tunis: [0, -16, 'middle'], Sfax: [-8, 74, 'end'],
  Benghazi: [-6, 56, 'end'], Cairo: [0, -16, 'middle'], Luxor: [-44, 2, 'end'], Jeddah: [-54, 14, 'end'], 'Sana’a': [-16, 6, 'end'],
};

export function track(s: Site): string {
  const coast = data.coast.map(ring => line(ring.map(([lng, lat]) => [lat, lng])) + 'Z').join('');
  const band = line([...s.track.map(r => r.north), ...s.track.map(r => r.south).reverse()]) + 'Z';
  const inFrame = (p: number[]) => p[1] > west + 1 && p[1] < east - 1 && p[0] > south + 1 && p[0] < north - 1;
  // A stroke across the band every ten minutes of Universal Time, with the hour beside it.
  const ticks = s.track.filter(r => /[0-5]0$/.test(r.ut) && inFrame(r.centre)).map(r => {
    const [x1, y1, x2, y2] = [x(r.north[1]), y(r.north[0]), x(r.south[1]), y(r.south[0])];
    const [dx, dy] = [x1 - x2, y1 - y2];
    const len = Math.hypot(dx, dy);
    const [tx, ty] = [x1 + (dx / len) * 26, y1 + (dy / len) * 26];
    return `<path class="tick" d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}"/><text class="ut" x="${tx.toFixed(1)}" y="${(ty + 5).toFixed(1)}" text-anchor="middle">${r.ut}</text>`;
  }).join('');
  const towns = s.route.filter(p => LABELS[p.name]).map(p => {
    const [dx, dy, anchor] = LABELS[p.name];
    return `<g class="${p.answer.kind === 'total' ? 'in' : 'out'}" transform="translate(${x(p.lng).toFixed(1)} ${y(p.lat).toFixed(1)})"><circle r="5"/><text x="${dx}" y="${dy}" text-anchor="${anchor}">${p.name}</text></g>`;
  }).join('');
  return `<svg class="track" viewBox="0 0 ${width} ${height}" role="img" aria-label="The track of the Moon’s shadow from the Atlantic across the Strait of Gibraltar, North Africa, Luxor and Jeddah to Yemen, with a stroke across it for every ten minutes of Universal Time from 08:40 to 10:30. The tables have the same places with times.">
  <defs><pattern id="band-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(52)"><path d="M0 0V6" class="hatch"/></pattern></defs>
  <path class="land" d="${coast}"/>
  <path class="band" d="${band}" fill="url(#band-hatch)"/>
  <path class="centre" d="${line(s.track.map(r => r.centre))}"/>
  ${ticks}
  ${towns}
</svg>`;
}
