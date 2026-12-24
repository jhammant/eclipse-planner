import tzlookup from 'tz-lookup';
import { formatTime } from './eclipse.ts';
import data from './zones.json' with { type: 'json' };

/**
 * tz-lookup is a coarse grid. It puts Ceuta's beaches in Morocco, two hours out,
 * and is up to tens of kilometres off along the Sahara's borders. So the countries
 * on and beside the path have real outlines, and only the rest of the world uses it.
 */
function inside(lat: number, lng: number, ring: number[]): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [x1, y1, x2, y2] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) odd = !odd;
  }
  return odd;
}

export function zoneAt(lat: number, lng: number): string {
  return data.find(({ rings }) => rings.some(ring => inside(lat, lng, ring)))?.zone ?? tzlookup(lat, lng);
}

/** The country each outline belongs to. Italy's covers Lampedusa alone and has no page of its own here. */
const COUNTRY: Record<string, string> = {
  'Africa/Ceuta': 'Spain', 'Europe/Madrid': 'Spain', 'Europe/Gibraltar': 'Gibraltar', 'Africa/Casablanca': 'Morocco',
  'Africa/Algiers': 'Algeria', 'Africa/Tunis': 'Tunisia', 'Africa/Tripoli': 'Libya', 'Africa/Cairo': 'Egypt',
  'Africa/Khartoum': 'Sudan', 'Asia/Riyadh': 'Saudi Arabia', 'Asia/Aden': 'Yemen', 'Africa/Mogadishu': 'Somalia',
};

/** The country of a spot, from its coordinates and never from a name: one on or beside the path, the UK, or unknown. */
export function countryAt(lat: number, lng: number): string | undefined {
  const outline = data.find(({ rings }) => rings.some(ring => inside(lat, lng, ring)));
  if (outline) return COUNTRY[outline.zone];
  return tzlookup(lat, lng) === 'Europe/London' ? 'UK' : undefined;
}

/** About a kilometre: more than the outlines, a phone's GPS or a finger on the map are out by. */
const NEARBY = 0.01;

/** A zone within about a kilometre whose clocks show something else at that moment. */
export function otherClock(lat: number, lng: number, at: Date): string | undefined {
  const here = formatTime(at, zoneAt(lat, lng));
  const wide = NEARBY / Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const y = Math.max(-90, Math.min(90, lat + NEARBY * Math.cos(angle)));
    const x = ((lng + wide * Math.sin(angle) + 540) % 360) - 180;
    const zone = zoneAt(y, x);
    if (formatTime(at, zone) !== here) return zone;
  }
}
