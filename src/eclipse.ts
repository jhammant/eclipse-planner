/**
 * Eclipse geometry, wrapping astronomy-engine.
 *
 * Everything here runs client-side — there is no server component to this tool.
 */

import * as Astronomy from 'astronomy-engine';
import { destination } from './horizon.ts';
import limits from './limits.json' with { type: 'json' };

/** [lat, lng] where the northern and southern limits of totality are at one moment. */
interface Limits {
  north: number[];
  south: number[];
}

export interface Eclipse {
  date: string;
  greatest: Date;
  name: string;
  path: string;
  /** NASA's published limits, west to east. The archive has none. */
  limits?: Limits[];
}

export const current: Eclipse = {
  date: '2027-08-02',
  greatest: new Date('2027-08-02T10:06:35Z'),
  name: 'Monday 2 August 2027',
  path: 'southern Spain, Gibraltar, Morocco, Algeria, Tunisia, Libya, Egypt, the north-east corner of Sudan, Saudi Arabia, Yemen and the tip of Somalia, then the Chagos Islands in the Indian Ocean',
  limits,
};

export const archive: Eclipse = {
  date: '2026-08-12',
  greatest: new Date('2026-08-12T17:45:47Z'),
  name: 'Wednesday 12 August 2026',
  path: 'Greenland, Iceland and Spain',
};

const AU_KM = 149597870.7;
const SUN_RADIUS_KM = 695700;
const MOON_RADIUS_KM = 1737.4;

export interface BodyView {
  /** Compass bearing, degrees clockwise from north. */
  azimuth: number;
  /** Degrees above the horizon, corrected for atmospheric refraction. */
  altitude: number;
  /** Apparent angular radius of the disc, in degrees. */
  angularRadius: number;
}

export interface Frame {
  time: Date;
  sun: BodyView;
  moon: BodyView;
  /** Angular distance between the two disc centres, degrees. */
  separation: number;
  /**
   * Fraction of the Sun's *area* hidden, 0–1. In every frame that leaves this file it is
   * 1 only where totality is promised, so nothing downstream has to remember the cap.
   */
  obscuration: number;
}

/**
 * What can be seen from one place. Everything here is cut to the time the Sun is
 * up: a maximum below the horizon is of no use to anyone.
 */
export interface Circumstances {
  kind: string;
  /** Too close to the limit of the path to promise totality, or to rule it out. */
  edge: boolean;
  /** Seconds to allow either way on every clock time here. */
  margin: number;
  /** Seconds by which our totality may be longer than the real one. 0 where there is none. */
  tooLong: number;
  /** The eclipse is already under way when the Sun rises, so `partialBegin` is sunrise. */
  sunrise: boolean;
  /** The Sun sets before the eclipse ends, so `partialEnd` is sunset. */
  sunset: boolean;
  /** The true maximum is below the horizon, so `peak` is the best moment left. */
  peakAt: 'sunrise' | 'sunset' | null;
  /** Peak obscuration as a fraction of the Sun's area, 0–1. Capped like a frame's. */
  peakObscuration: number;
  partialBegin: Frame | null;
  totalBegin: Frame | null;
  totalEnd: Frame | null;
  totalSeconds: number;
  /** Estimated bounds in seconds across an area, including the stated allowances. */
  totalRange: { shortest: number; longest: number; tooLong: number; tooShort: number } | null;
  peak: Frame;
  partialEnd: Frame | null;
}

export function observerAt(lat: number, lng: number, elevation: number): Astronomy.Observer {
  return new Astronomy.Observer(lat, lng, elevation);
}

/** Angular separation between two equatorial positions, in degrees. */
function separationDeg(a: Astronomy.EquatorialCoordinates, b: Astronomy.EquatorialCoordinates): number {
  const toRad = Math.PI / 180;
  const ra1 = a.ra * 15 * toRad;
  const ra2 = b.ra * 15 * toRad;
  const dec1 = a.dec * toRad;
  const dec2 = b.dec * toRad;
  const cos = Math.sin(dec1) * Math.sin(dec2) + Math.cos(dec1) * Math.cos(dec2) * Math.cos(ra1 - ra2);
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/**
 * Fraction of disc 1's area covered by disc 2, given both radii and their
 * centre separation (circle–circle lens area).
 */
function overlapFraction(r1: number, r2: number, d: number): number {
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r1 - r2)) return Math.min(1, (r2 * r2) / (r1 * r1));

  const a1 = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1));
  const a2 = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2));
  const a3 = 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
  return (a1 + a2 - a3) / (Math.PI * r1 * r1);
}

/** Full sun/moon geometry as seen from `observer` at `time`, before the cap. Not for use outside this file. */
function frameAt(time: Date, observer: Astronomy.Observer): Frame {
  const sunEq = Astronomy.Equator(Astronomy.Body.Sun, time, observer, true, true);
  const moonEq = Astronomy.Equator(Astronomy.Body.Moon, time, observer, true, true);

  const sunHor = Astronomy.Horizon(time, observer, sunEq.ra, sunEq.dec, 'normal');
  const moonHor = Astronomy.Horizon(time, observer, moonEq.ra, moonEq.dec, 'normal');

  const sunRadius = (Math.asin(SUN_RADIUS_KM / (sunEq.dist * AU_KM)) * 180) / Math.PI;
  const moonRadius = (Math.asin(MOON_RADIUS_KM / (moonEq.dist * AU_KM)) * 180) / Math.PI;

  const separation = separationDeg(sunEq, moonEq);

  return {
    time,
    sun: { azimuth: sunHor.azimuth, altitude: sunHor.altitude, angularRadius: sunRadius },
    moon: { azimuth: moonHor.azimuth, altitude: moonHor.altitude, angularRadius: moonRadius },
    separation,
    obscuration: overlapFraction(sunRadius, moonRadius, separation),
  };
}

/** Contact times and peak obscuration for a location. */
export function circumstances(observer: Astronomy.Observer, event = current, accuracyM = 0, area = false): Circumstances | null {
  const ev = Astronomy.SearchLocalSolarEclipse(new Date(event.date), observer);
  // The search returns the next *local* eclipse, possibly years later.
  if (Math.abs(+ev.peak.time.date - +event.greatest) > 12 * 3600_000) return null;

  const at = (e: Astronomy.EclipseEvent) => frameAt(e.time.date, observer);
  const [first, deepest, last] = [ev.partial_begin, ev.peak, ev.partial_end].map(at);
  const partialBegin = firstUp(first, last, observer);
  const partialEnd = firstUp(last, first, observer);
  if (!partialBegin || !partialEnd) return null;

  let peak = deepest;
  // Use the very same sunrise or sunset as the timeline, down to the last frame.
  if (deepest.time < partialBegin.time) peak = partialBegin;
  else if (deepest.time > partialEnd.time) peak = partialEnd;
  else if (!isUp(deepest)) {
    const before = firstUp(deepest, first, observer);
    const after = firstUp(deepest, last, observer);
    peak = !after || (before && before.obscuration > after.obscuration) ? before! : after;
  }

  const begin = ev.total_begin && at(ev.total_begin);
  const end = ev.total_end && at(ev.total_end);
  const totalBegin = begin && end ? firstUp(begin, end, observer) : null;
  const totalEnd = begin && end ? firstUp(end, begin, observer) : null;
  const totalSeconds = totalBegin && totalEnd ? (+totalEnd.time - +totalBegin.time) / 1000 : 0;
  const inside = event.limits ? kmToLimits(event.limits, observer.latitude, observer.longitude) : null;
  const nearest = inside && Math.min(inside.north, inside.south);

  const tooLong = !totalSeconds ? 0 : inside === null || inside.south < NEAR_EDGE_KM ? 35 : 10;
  const margin = nearest === null ? (totalSeconds > 0 ? 30 : 15) : Math.abs(nearest) < NEAR_EDGE_KM ? 30 : 15;
  const radius = area || accuracyM > MAX_SKYLINE_ERROR_M ? accuracyM : 0;
  let edge = onEdge(event, nearest, totalSeconds, radius);
  let totalRange: Circumstances['totalRange'] = null;
  if (!edge && totalBegin && totalEnd && totalSeconds > 0 && radius > 0) {
    const range = durationRange(observer, event, radius, { totalBegin, totalEnd, totalSeconds, tooLong });
    if (!range) edge = true;
    else if (area || range.clockError > margin || range.tooLong > tooLong || range.lengthShift > LENGTH_HEADROOM_S) {
      totalRange = {
        tooLong: range.tooLong,
        tooShort: range.tooShort,
        shortest: Math.max(0, range.shortest - range.tooLong),
        longest: range.longest + range.tooShort,
      };
    }
  }

  // Use the same lunar limb as the contact calculation. A very deep
  // partial must never be labelled total by rounding a disc overlap.
  const covered = peak === deepest ? ev.obscuration : peak.obscuration;
  const cap = capFor({ totalSeconds, edge });
  const shown = (frame: Frame | null) => frame && cap(frame);

  return {
    totalBegin: shown(totalBegin),
    totalEnd: shown(totalEnd),
    totalSeconds,
    totalRange,
    kind: totalSeconds || ev.kind !== 'total' ? String(ev.kind) : 'partial',
    edge,
    margin,
    tooLong,
    sunrise: partialBegin !== first,
    sunset: partialEnd !== last,
    peakAt: peak === deepest ? null : +peak.time < +deepest.time ? 'sunset' : 'sunrise',
    peakObscuration: cap({ ...peak, obscuration: covered }).obscuration,
    partialBegin: shown(partialBegin),
    peak: cap(peak),
    partialEnd: shown(partialEnd),
  };
}

/** Sample the centre and the rim in every compass direction, including across a sloping path. */
function durationRange(
  observer: Astronomy.Observer, event: Eclipse, radius: number,
  centre: { totalBegin: Frame; totalEnd: Frame; totalSeconds: number; tooLong: number },
) {
  let shortest = centre.totalSeconds;
  let longest = centre.totalSeconds;
  let tooLong = centre.tooLong;
  let clockError = 0;
  for (let bearing = 0; bearing < 360; bearing += 22.5) {
    const { lat, lng } = destination(observer.latitude, observer.longitude, bearing, radius);
    // These are individual points, with no further circle to check.
    const spot = circumstances(observerAt(lat, lng, observer.height), event);
    if (!spot?.totalBegin || !spot.totalEnd || !spot.totalSeconds || spot.edge) return null;
    // Along the path both contacts can shift together, leaving the length unchanged.
    // Allow for the difference from NASA in tests/accuracy.test.mjs and the fraction of a second lost on display.
    const shift = Math.max(
      Math.abs(+spot.totalBegin.time - +centre.totalBegin.time),
      Math.abs(+spot.totalEnd.time - +centre.totalEnd.time),
    ) / 1000;
    const modelError = spot.margin === 15 ? 10.5 : 22.5;
    clockError = Math.max(clockError, shift + modelError + 1);
    shortest = Math.min(shortest, spot.totalSeconds);
    longest = Math.max(longest, spot.totalSeconds);
    // The rim can reach the southern margin even when the centre is well clear.
    tooLong = Math.max(tooLong, spot.tooLong);
  }
  const tooShort = 10;
  const printed = Math.round(centre.totalSeconds);
  const lengthShift = Math.max(printed - shortest, longest - printed);
  return { shortest, longest, tooLong, tooShort, clockError, lengthShift };
}

/** Shows as ">99.9%", and the picture keeps a bright rim. */
const NOT_QUITE = 0.9999;

/**
 * The one place that decides whether a spot may be told "100%". Only where totality is
 * promised: not at the edge, and not where our own contact times give no totality.
 */
function capFor({ totalSeconds, edge }: Pick<Circumstances, 'totalSeconds' | 'edge'>): (frame: Frame) => Frame {
  const most = totalSeconds > 0 && !edge ? 1 : NOT_QUITE;
  return frame => (frame.obscuration > most ? { ...frame, obscuration: most } : frame);
}

/** Some of the disc is above a flat horizon, the way sunrise and sunset are defined. */
function isUp({ sun }: Frame): boolean {
  return sun.altitude + sun.angularRadius > 0;
}

/** The first moment the Sun is up, going from one moment towards another. Null if it never is. */
function firstUp(from: Frame, to: Frame, observer: Astronomy.Observer): Frame | null {
  if (isUp(from)) return from;
  const steps = Math.ceil(Math.abs(+to.time - +from.time) / 60_000);
  let down = from;
  for (let i = 1; i <= steps; i++) {
    let up = frameAt(new Date(+from.time + ((+to.time - +from.time) * i) / steps), observer);
    if (!isUp(up)) {
      down = up;
      continue;
    }
    while (Math.abs(+up.time - +down.time) > 500) {
      const middle = frameAt(new Date((+up.time + +down.time) / 2), observer);
      if (isUp(middle)) up = middle;
      else down = middle;
    }
    return up;
  }
  return null;
}

const KM_PER_DEGREE = 111.2;

/** Latitude of a limit at a longitude: a cubic through the four nearest points of the table. */
function limitAt(points: number[][], lng: number): number | null {
  const i = points.findIndex((p, n) => n > 0 && points[n - 1][1] <= lng && lng <= p[1]);
  if (i < 2 || i + 1 >= points.length) return null;
  const near = points.slice(i - 2, i + 2);
  return near.reduce((sum, [lat, x], j) => sum + near.reduce(
    (term, [, other], k) => (k === j ? term : (term * (lng - other)) / (x - other)), lat), 0);
}

/**
 * How far inside each of NASA's limits a spot is, in kilometres. Negative is outside.
 * Null where the table can't say: before its first rows and after its last, over open sea.
 */
function kmToLimits(table: Limits[], lat: number, lng: number): { north: number; south: number } | null {
  const distance = (side: 'north' | 'south'): number | null => {
    const points = table.map(row => row[side]);
    const [here, east] = [limitAt(points, lng), limitAt(points, lng + 0.01)];
    if (here === null || east === null) return null;
    // Straight up or down to the limit is too far where the path runs at a slant.
    const slope = (east - here) / (0.01 * Math.cos((lat * Math.PI) / 180));
    return ((side === 'north' ? here - lat : lat - here) * KM_PER_DEGREE) / Math.hypot(1, slope);
  };
  const [north, south] = [distance('north'), distance('south')];
  return north === null || south === null ? null : { north, south };
}

/** The same, to whichever limit is nearer. */
export function kmInside(table: Limits[], lat: number, lng: number): number | null {
  const to = kmToLimits(table, lat, lng);
  return to && Math.min(to.north, to.south);
}

/**
 * NASA's southern limit is about 3 km short of ours and its northern one within 1 km,
 * because it uses a slightly smaller Moon and a different clock correction. Hills on the
 * Moon's rim and a viewer's height move the real limit by a kilometre or two as well.
 */
const MARGIN_KM = 3;

/** A less precise fix needs a wider path margin and cannot support a skyline check. */
export const MAX_SKYLINE_ERROR_M = 100;

/**
 * How far our clock times can be from NASA's. tests/nasa.mjs works the eclipse out again from
 * NASA's elements. Well inside the path the worst difference is 10 seconds. Closer to the edge
 * totality is short, a small shift moves its start a lot, and the worst is 22 seconds. Both
 * margins leave room for the hills on the Moon's rim, which neither sum knows. The one distance
 * holds on both sides of the edge, with totality or without.
 *
 * The length has its own margin, because both ends can be out in opposite directions. Within the
 * same distance of the southern limit ours is up to 33 seconds too long. Anywhere else it is
 * within 8 seconds of NASA's.
 */
const NEAR_EDGE_KM = 50;

// Of the 10 s allowance (35 s near the southern limit), reserve 8.5 s
// (33.5 s there) for the difference from NASA measured in tests/accuracy.test.mjs.
const LENGTH_HEADROOM_S = 1.5;

/**
 * Totality is promised only where our sums give it and NASA's limits hold the spot with
 * room to spare. Length alone can't tell: it reaches 72 seconds outside NASA's limit.
 * Within the margin on the far side nobody can rule totality out either, so that is edge too.
 */
function onEdge(event: Eclipse, inside: number | null, totalSeconds: number, accuracyM: number): boolean {
  if (!event.limits) return totalSeconds > 0 && totalSeconds < 60;
  // Even the nearest possible spot must clear the usual margin on either side.
  const margin = MARGIN_KM + accuracyM / 1000;
  return totalSeconds > 0 ? inside === null || inside < margin : inside !== null && inside > -margin;
}

/** Evenly-spaced frames across the whole eclipse, for the time scrubber. */
export function timeline(c: Circumstances, observer: Astronomy.Observer, steps = 120): Frame[] {
  const start = (c.partialBegin ?? c.peak).time.getTime();
  const end = (c.partialEnd ?? c.peak).time.getTime();
  const cap = capFor(c);
  const frames: Frame[] = [];
  for (let i = 0; i <= steps; i++) {
    frames.push(cap(frameAt(new Date(start + ((end - start) * i) / steps), observer)));
  }
  return frames;
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
                 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function compassPoint(azimuth: number): string {
  return COMPASS[Math.round(azimuth / 22.5) % 16];
}

/**
 * Morocco and Western Sahara went back to GMT for good on 20 September 2026
 * (tz database 2026c). Phones, browsers and Node versions with older time zone
 * data still add an hour, which would send people there after totality.
 */
const MOROCCO_ON_GMT = Date.UTC(2026, 8, 20, 1);

export function clockZone(zone: string, at: Date): string {
  return /^Africa\/(Casablanca|El_Aaiun)$/.test(zone) && +at >= MOROCCO_ON_GMT ? 'UTC' : zone;
}

export function formatTime(d: Date, zone: string, seconds = false): string {
  return d.toLocaleTimeString('en-GB', {
    timeZone: clockZone(zone, d),
    second: seconds ? '2-digit' : undefined,
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Maximum is an estimate to the nearest minute. Contacts keep their exact second. */
export function peakTime(c: Circumstances, zone: string): string {
  // Keep a clipped peak in the minute of sunrise or sunset. Never round past the last frame.
  if (c.peakAt) return formatTime(c.peak.time, zone);
  const rounded = Math.round(+c.peak.time / 60_000) * 60_000;
  return formatTime(new Date(Math.min(rounded, c.partialEnd ? +c.partialEnd.time : Infinity)), zone);
}

export function duration(seconds: number): string {
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded} s`;
  return `${Math.floor(rounded / 60)} min ${rounded % 60} s`;
}

export function coverage(fraction: number): string {
  return fraction > 0.999 && fraction < 1 ? '>99.9%' : (fraction * 100).toFixed(1) + '%';
}

/** Whole number, for tables and the live line. Rounding never turns it into 100%. */
export function roughCoverage(fraction: number): string {
  const pct = Math.round(fraction * 100);
  return pct === 100 ? 'over 99%' : `${pct}%`;
}
