/**
 * Eclipse geometry, wrapping astronomy-engine.
 *
 * Everything here runs client-side — there is no server component to this tool.
 */

import * as Astronomy from 'astronomy-engine';

export interface Eclipse {
  date: string;
  greatest: Date;
  name: string;
  path: string;
}

export const current: Eclipse = {
  date: '2027-08-02',
  greatest: new Date('2027-08-02T10:06:35Z'),
  name: 'Monday 2 August 2027',
  path: 'southern Spain, Gibraltar, Morocco, Algeria, Tunisia, Libya, Egypt, Saudi Arabia and Yemen',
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
  /** Fraction of the Sun's *area* hidden, 0–1. */
  obscuration: number;
}

export interface Circumstances {
  kind: string;
  /** Peak obscuration as a fraction of the Sun's area, 0–1. */
  peakObscuration: number;
  partialBegin: Frame | null;
  totalBegin: Frame | null;
  totalEnd: Frame | null;
  totalSeconds: number;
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

/** Full sun/moon geometry as seen from `observer` at `time`. */
export function frameAt(time: Date, observer: Astronomy.Observer): Frame {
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
export function circumstances(observer: Astronomy.Observer, event = current): Circumstances | null {
  const ev = Astronomy.SearchLocalSolarEclipse(new Date(event.date), observer);
  // The search returns the next *local* eclipse, possibly years later.
  if (Math.abs(+ev.peak.time.date - +event.greatest) > 12 * 3600_000) return null;

  const frame = (e: Astronomy.EclipseEvent | undefined): Frame | null =>
    e ? frameAt(e.time.date, observer) : null;

  const peak = frameAt(ev.peak.time.date, observer);

  const totalBegin = frame(ev.total_begin);
  const totalEnd = frame(ev.total_end);

  return {
    totalBegin,
    totalEnd,
    totalSeconds: totalBegin && totalEnd ? (+totalEnd.time - +totalBegin.time) / 1000 : 0,
    kind: String(ev.kind),
    // Use the same lunar limb as the contact calculation. A very deep
    // partial must never be labelled total by rounding a disc overlap.
    peakObscuration: ev.obscuration,
    partialBegin: frame(ev.partial_begin),
    peak,
    partialEnd: frame(ev.partial_end),
  };
}

/** Evenly-spaced frames across the whole eclipse, for the time scrubber. */
export function timeline(c: Circumstances, observer: Astronomy.Observer, steps = 120): Frame[] {
  const start = (c.partialBegin ?? c.peak).time.getTime();
  const end = (c.partialEnd ?? c.peak).time.getTime();
  const frames: Frame[] = [];
  for (let i = 0; i <= steps; i++) {
    frames.push(frameAt(new Date(start + ((end - start) * i) / steps), observer));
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
  return formatTime(new Date(Math.round(+c.peak.time / 60_000) * 60_000), zone);
}

/**
 * At the edge NASA's path can stop about 3 km short of ours, because it uses a
 * slightly smaller Moon and a different clock correction. Under a minute of totality puts a spot inside that
 * margin, so it must never be presented as a safe place to see totality.
 */
export function onEdge(c: Circumstances): boolean {
  return c.totalSeconds > 0 && c.totalSeconds < 60;
}

export function duration(seconds: number): string {
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded} s`;
  return `${Math.floor(rounded / 60)} min ${rounded % 60} s`;
}

export function coverage(fraction: number): string {
  return fraction > 0.999 && fraction < 1 ? '>99.9%' : (fraction * 100).toFixed(1) + '%';
}
