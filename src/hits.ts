import { shortName } from '../site/live.ts';

/** One place the address service found. */
export interface Hit { lat: number; lng: number; label: string; country: string }

/** Real doubles, such as a hotel and its building, lie this close. Further apart, the answer may differ. */
const SAME_PLACE_KM = 0.5;

const kmBetween = (a: Hit, b: Hit) =>
  Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180)) * 111.2;

/** The places without their doubles. Two countries or two clocks are never one place, however close. */
export function withoutDoubles<T extends Hit>(hits: T[], zoneAt: (lat: number, lng: number) => string): T[] {
  return hits.reduce<T[]>((kept, h) => (kept.some(k => k.country === h.country && kmBetween(k, h) < SAME_PLACE_KM
    && zoneAt(k.lat, k.lng) === zoneAt(h.lat, h.lng)) ? kept : [...kept, h]), []);
}

/** A name for each that no other one has: as short as it can be, with the coordinates if nothing else differs. */
export function tellApart(hits: Hit[]): string[] {
  const ways: ((h: Hit) => string)[] = [
    h => shortName(h.label), h => shortName(h.label, true), h => h.label,
    h => `${h.label} (${h.lat.toFixed(4)}, ${h.lng.toFixed(4)})`,
  ];
  return hits.map(h => (ways.find(way => hits.filter(other => way(other) === way(h)).length === 1) ?? ways[3])(h));
}
