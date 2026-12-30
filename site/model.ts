/** Everything the pages say about each place, worked out once at build time. */
import { circumstances, current, kmInside, observerAt, timeline } from '../src/eclipse.ts';
import { route, uk, type Place } from '../src/places.ts';
import cloud from '../src/cloud.json' with { type: 'json' };
import limits from '../src/limits.json' with { type: 'json' };
import { WARNINGS } from './facts.ts';
import { answerFrom, slugOf, type Answer } from './answer.ts';

export interface PlaceData extends Place {
  slug: string;
  /** "places/tarifa.html" */
  path: string;
  answer: Answer;
  inUK: boolean;
  /** Years of 30 with under 30% cloud at the hour of maximum, or null if the record is missing. */
  clear: { clear: number; years: number } | null;
  /** Kilometres inside NASA's limits. Negative is outside, null where the table can't say. */
  inside: number | null;
  /** Nearest town on our list that gets totality, for places that don't. */
  nearest: { place: Place; km: number; length: string; compass: string } | null;
  /** Low cloud from the Strait that the weather record can miss. */
  strait: boolean;
}

export { slugOf };

const rad = Math.PI / 180;
function km(a: Place, b: Place): number {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
function bearing(a: Place, b: Place): string {
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
  return POINTS[Math.round((((Math.atan2(y, x) / rad) + 360) % 360) / 45) % 8];
}

const STRAIT = ['Tarifa', 'Algeciras', 'Gibraltar', 'Ceuta', 'Tangier'];
const samples = cloud as Record<string, { clear: number; years: number }>;

function build(p: Place, inUK: boolean, totals: { place: Place; answer: Answer }[]): PlaceData {
  const observer = observerAt(p.lat, p.lng, 0);
  const c = circumstances(observer);
  if (!c) throw new Error('No eclipse at ' + p.name);
  const answer = answerFrom(c, p.zone, p.name, timeline(c, observer, 4), p.name);
  const slug = slugOf(p.name);
  const best = answer.kind === 'total' || inUK ? null
    : totals.map(t => ({ place: t.place, km: km(p, t.place), length: t.answer.length, compass: bearing(p, t.place) })).sort((a, b) => a.km - b.km)[0];
  return {
    ...p, slug, path: `places/${slug}.html`, answer, inUK,
    clear: samples[p.name]?.years === 30 ? samples[p.name] : null,
    inside: kmInside(limits, p.lat, p.lng),
    nearest: best ?? null,
    strait: STRAIT.includes(p.name),
  };
}

export interface Site {
  eclipse: typeof current;
  route: PlaceData[];
  uk: PlaceData[];
  all: PlaceData[];
  /** NASA's rows: where the shadow's middle is at each minute of Universal Time, and how long it lasts there. */
  track: { ut: string; centre: number[]; north: number[]; south: number[]; seconds: number }[];
  longest: PlaceData;
}

let made: Site | undefined;

export function site(): Site {
  if (made) return made;
  const first = route.map(place => ({ place, c: circumstances(observerAt(place.lat, place.lng, 0))! }))
    .map(({ place, c }) => ({ place, answer: answerFrom(c, place.zone, place.name) }));
  // Nobody is pointed to a town the Foreign Office advises against, however near it is.
  const totals = first.filter(t => t.answer.kind === 'total' && !WARNINGS[t.place.name]);
  const onRoute = route.map(p => build(p, false, totals));
  const inUK = uk.map(p => build(p, true, totals));
  made = {
    eclipse: current,
    route: onRoute, uk: inUK, all: [...onRoute, ...inUK],
    track: limits as Site['track'],
    longest: [...onRoute].sort((a, b) => b.answer.seconds - a.answer.seconds)[0],
  };
  return made;
}
