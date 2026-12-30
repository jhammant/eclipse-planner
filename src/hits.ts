import { shortName } from '../site/live.ts';
import { MAX_SKYLINE_ERROR_M } from './eclipse.ts';

export interface SearchResult {
  lat: string;
  lon: string;
  display_name: string;
  importance?: number;
  type?: string;
  addresstype?: string;
  class?: string;
  boundingbox?: string[];
  address?: Record<string, string>;
  osm_type?: string;
  osm_id?: number;
  place_id?: number;
}

const coordinate = (value: string) => String(value ?? '').trim() ? Number(value) : NaN;

const buildings = new Set(['house', 'building', 'hotel']);
const areas = new Set([
  'country', 'state', 'region', 'province', 'county', 'district', 'municipality', 'administrative',
  'city', 'town', 'village', 'hamlet', 'borough', 'suburb', 'quarter', 'neighbourhood',
  'postcode', 'postal_code', 'island', 'islet', 'archipelago', 'road', 'street',
]);

/** Nominatim gives south, north, west, east. The named centre need not be in the middle. */
function radiusMetres(lat: number, lng: number, box?: string[]): number {
  if (!Array.isArray(box) || box.length !== 4) return 0;
  const [south, north, west, east] = box.map(coordinate);
  if (!(south >= -90 && south <= lat && lat <= north && north <= 90 &&
    west >= -180 && west <= lng && lng <= east && east <= 180)) return 0;

  const rad = Math.PI / 180;
  const corner = (y: number, x: number) => {
    const a = Math.sin((y - lat) * rad / 2) ** 2 +
      Math.cos(lat * rad) * Math.cos(y * rad) * Math.sin((x - lng) * rad / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, a)));
  };
  return Math.ceil(Math.max(corner(south, west), corner(south, east), corner(north, west), corner(north, east)));
}

/** A town or street alone doesn't identify a door. */
function addressKey(a?: SearchResult['address']) {
  const locality = a?.city || a?.town || a?.village;
  if (!a?.house_number || !a.road || !(locality || a.postcode)) return;
  return [a.house_number, a.road, locality ?? '', a.postcode ?? '', a.unit ?? ''].map(s => s.trim().toLowerCase()).join('\n');
}

export function searchHit(h: SearchResult) {
  const lat = coordinate(h.lat);
  const lng = coordinate(h.lon);
  const label = String(h.display_name ?? '');
  const radius = radiusMetres(lat, lng, h.boundingbox);
  const building = [h.class, h.type, h.addresstype].some(kind => buildings.has(kind ?? ''));
  // A small postcode is still an area. A large extent also covers types we haven't seen before.
  const area = !building && (radius > MAX_SKYLINE_ERROR_M || areas.has(h.addresstype ?? '') ||
    areas.has(h.type ?? '') || h.class === 'highway');
  return {
    lat, lng, label, area,
    accuracyM: area ? radius : 0,
    country: h.address?.country_code ?? label.split(',').pop()!.trim(),
    weight: h.importance ?? 0,
    identity: h.osm_type && h.osm_id ? `${h.osm_type}:${h.osm_id}` : h.place_id,
    address: addressKey(h.address),
  };
}

export type Hit = ReturnType<typeof searchHit>;

/** Even for matching addresses, keep places on different clocks or in different countries apart. */
export function withoutDoubles(hits: Hit[], zoneAt: (lat: number, lng: number) => string): Hit[] {
  const same = (a: Hit, b: Hit) => a.country === b.country && a.area === b.area &&
    ((a.identity != null && a.identity === b.identity) || (a.address && a.address === b.address) ||
      (a.identity == null && b.identity == null && a.label === b.label && a.lat === b.lat &&
        a.lng === b.lng && a.accuracyM === b.accuracyM && a.address === b.address)) &&
    zoneAt(a.lat, a.lng) === zoneAt(b.lat, b.lng);
  return hits.reduce<Hit[]>((kept, h) => kept.some(k => same(k, h)) ? kept : [...kept, h], []);
}

/** A name for each that no other one has: as short as it can be, with the coordinates if nothing else differs. */
export function tellApart(hits: Hit[]): string[] {
  const ways: ((h: Hit) => string)[] = [
    h => shortName(h.label), h => shortName(h.label, true), h => h.label,
    h => `${h.label} (${h.lat.toFixed(4)}, ${h.lng.toFixed(4)})`,
  ];
  return hits.map(h => (ways.find(way => hits.filter(other => way(other) === way(h)).length === 1) ?? ways[3])(h));
}
