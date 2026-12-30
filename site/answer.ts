/**
 * One place's answer, in the form every face draws from. The page generator and the
 * browser both build it with this file, so a place page and the box on the front page
 * can never say different things.
 */
import { eyeRule } from './eyes.ts';
import {
  clockZone, compassPoint, coverage, duration, formatTime, peakTime, roughCoverage, shortestNearby,
  type BodyView, type Circumstances, type Frame,
} from '../src/eclipse.ts';
import type { Place } from '../src/places.ts';

export type Kind = 'total' | 'edge' | 'partial';

/** Where something is on the Sun's rim: an hour on a clock face with 12 at the top of the sky. */
export interface Contact {
  /** Local clock, to the minute for an uncertain location. */
  clock: string;
  utc: Date;
  altitude: number;
  azimuth: number;
  /** Degrees clockwise from the top of the Sun as you face it. */
  angle: number;
  hour: number;
}

export interface Answer {
  name: string;
  townCentre?: string;
  townWarning: string;
  kind: Kind;
  /** The Sun is fully covered at maximum, and we promise it. */
  dark: boolean;
  /** Seconds at the centre, shown alongside the range for uncertain spots. */
  seconds: number;
  totalRange: Circumstances['totalRange'];
  minuteTimes: boolean;
  /** A length or range, or "" where there is none to promise. */
  length: string;
  /** Share of the Sun's area hidden at most, 0 to 1, capped where totality isn't promised. */
  fraction: number;
  /** "41.8%" */
  covered: string;
  /** "42%" */
  about: string;
  /** Share of the Sun's width hidden at most, as almanacs give it. */
  magnitude: number;
  /** Moon's width over the Sun's at maximum. */
  ratio: number;
  zone: string;
  /** "CEST", "BST", "GMT+3" */
  zoneName: string;
  /** Maximum, to the minute. */
  maxClock: string;
  /** Seconds to allow either way before rounding. */
  margin: number;
  /** Seconds by which totality may be shorter than `seconds`. */
  tooLong: number;
  /** Sunrise or sunset cut the view short, and which. */
  cut: 'sunrise' | 'sunset' | null;
  first: Contact | null;
  second: Contact | null;
  third: Contact | null;
  last: Contact | null;
  sunAltitude: number;
  sunAzimuth: number;
  compass: string;
  /** The Moon's centre at maximum, in Sun radii from the Sun's centre: x to the right, y up, as you face the Sun. */
  moonX: number;
  moonY: number;
  /** The Moon's radius in Sun radii. */
  moonR: number;
  /** Five visible moments in time order, including the deepest. Empty until the whole eclipse is worked out. */
  steps: Step[];
}

export interface Step {
  /** Local clock, to the minute. */
  clock: string;
  moonX: number;
  moonY: number;
  moonR: number;
  fraction: number;
  /** Fully covered at this moment, where that is promised. */
  dark: boolean;
}

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** The Moon's centre from the Sun's, in Sun radii, the way it looks in the sky. */
function offset(sun: BodyView, moon: BodyView): [number, number] {
  const x = wrap(moon.azimuth - sun.azimuth) * Math.cos((sun.altitude * Math.PI) / 180);
  const y = moon.altitude - sun.altitude;
  return [x / sun.angularRadius, y / sun.angularRadius];
}

function contact(frame: Frame | null, zone: string, towardsMoon: boolean, minuteTimes: boolean): Contact | null {
  if (!frame) return null;
  const [x, y] = offset(frame.sun, frame.moon);
  // The outer contacts touch on the Moon's side. The last and first light of totality sit on the far side.
  const sign = towardsMoon ? 1 : -1;
  const angle = ((Math.atan2(sign * x, sign * y) * 180) / Math.PI + 360) % 360;
  return {
    clock: formatTime(frame.time, zone, !minuteTimes),
    utc: frame.time,
    altitude: frame.sun.altitude,
    azimuth: frame.sun.azimuth,
    angle,
    hour: Math.round(angle / 30) % 12 || 12,
  };
}

export function zoneName(zone: string, at: Date): string {
  const name = new Intl.DateTimeFormat('en-GB', { timeZone: clockZone(zone, at), timeZoneName: 'short' })
    .formatToParts(at).find(part => part.type === 'timeZoneName')?.value ?? 'UTC';
  // A town's clock with no offset is called GMT by the people who live by it.
  return name === 'UTC' ? 'GMT' : name;
}

/** Round outwards to half minutes so neither end of the estimate gets cut off. */
export function rangeLength({ shortest, longest }: NonNullable<Circumstances['totalRange']>): string {
  const low = longLength(Math.floor(shortest / 30) * 30);
  const high = longLength(Math.ceil(longest / 30) * 30);
  return `between ${low} and ${high}, depending on where you stand`;
}

/** `frames` is the whole eclipse in even steps, as `timeline` gives it. */
export function answerFrom(c: Circumstances, zone: string, name: string, frames: Frame[] = [], town?: Place): Answer {
  const total = c.totalSeconds > 0 && !c.edge && c.totalBegin !== null;
  const { sun, moon, separation } = c.peak;
  const [moonX, moonY] = offset(sun, moon);
  const shown = (frame: Frame | null) => (total ? frame : null);
  const maxClock = peakTime(c, zone);

  // Keep both ends. Replace the nearest inner picture unless the peak is itself an end.
  const pictures = frames.length < 5 ? [] : [0, 0.25, 0.5, 0.75, 1].map(t => frames[Math.round(t * (frames.length - 1))]);
  if (pictures.length) {
    const distance = (i: number) => Math.abs(+pictures[i].time - +c.peak.time);
    const nearest = [1, 2, 3].reduce((best, i) => distance(i) < distance(best) ? i : best);
    pictures[c.peakAt === 'sunrise' ? 0 : c.peakAt === 'sunset' ? 4 : nearest] = c.peak;
  }
  return {
    name, townCentre: town?.name,
    townWarning: town && total ? nearbyWarning(shortestNearby(town, c), c.totalSeconds) : '',
    kind: c.edge ? 'edge' : total ? 'total' : 'partial',
    dark: total,
    seconds: total ? c.totalSeconds : 0,
    totalRange: c.totalRange,
    minuteTimes: c.minuteTimes,
    length: c.totalRange ? rangeLength(c.totalRange) : total && !c.minuteTimes ? duration(c.totalSeconds) : '',
    fraction: c.peakObscuration,
    covered: coverage(c.peakObscuration),
    about: roughCoverage(c.peakObscuration),
    magnitude: Math.max(0, Math.min(1, (sun.angularRadius + moon.angularRadius - separation) / (2 * sun.angularRadius))),
    ratio: moon.angularRadius / sun.angularRadius,
    zone,
    zoneName: zoneName(zone, c.peak.time),
    maxClock,
    margin: c.margin,
    tooLong: c.tooLong,
    cut: c.peakAt,
    first: contact(c.partialBegin, zone, true, c.minuteTimes),
    second: contact(shown(c.totalBegin), zone, false, c.minuteTimes),
    third: contact(shown(c.totalEnd), zone, false, c.minuteTimes),
    last: contact(c.partialEnd, zone, true, c.minuteTimes),
    sunAltitude: Math.max(0, sun.altitude),
    sunAzimuth: sun.azimuth,
    compass: compassPoint(sun.azimuth),
    moonX, moonY,
    moonR: moon.angularRadius / sun.angularRadius,
    steps: pictures.map(f => {
      const [x, y] = offset(f.sun, f.moon);
      const peak = f === c.peak;
      const fraction = peak ? c.peakObscuration : f.obscuration;
      return {
        clock: peak ? maxClock : formatTime(f.time, zone),
        moonX: x, moonY: y, moonR: f.moon.angularRadius / f.sun.angularRadius,
        fraction, dark: total && (peak || fraction >= 1),
      };
    }),
  };
}

/** "in Tarifa", but "at this spot". */
const where = (name: string) => `${/^(this|your) /.test(name) ? 'at' : 'in'} ${name}`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Keep the single estimate tied to the centre, even in a shared answer. */
export function rangeSummary(range: NonNullable<Circumstances['totalRange']>, seconds: number): string {
  return `for ${rangeLength(range)}. We estimate about ${duration(seconds)} at the centre.`;
}

function nearbyWarning(shortest: number, centre: number): string {
  if (!shortest) return 'The edge of the shadow is close: 10 km away it may not go dark at all.';
  return shortest <= centre * 0.9 ? `Towards the edge it gets shorter: 10 km away, about ${duration(shortest)}.` : '';
}

export function townPeak(a: Answer): string {
  return [`Mid-eclipse at about ${a.maxClock} ${a.zoneName}.`, a.townWarning].filter(Boolean).join(' ');
}

/** The answer in plain words, the same in every face, on every page and in the browser. A face may say more beside it, never instead. */
export function plainAnswer(a: Answer): string {
  if (a.townCentre) {
    const centre = `at the centre of ${a.townCentre}`;
    if (a.dark) return `Total for about ${a.length} from about ${a.second!.clock} ${a.zoneName} ${centre}. ${townPeak(a)}`;
    if (a.kind === 'edge') return `On the edge of the path, you may miss totality ${centre}. Most covered at about ${a.maxClock} ${a.zoneName}.`;
    return `Partial: ${a.covered} of the Sun covered at about ${a.maxClock} ${a.zoneName} ${centre}.`;
  }
  if (a.totalRange) return `Total ${where(a.name)} ${rangeSummary(a.totalRange, a.seconds)} Mid-eclipse at about ${a.maxClock} ${a.zoneName}.`;
  if (a.dark && a.minuteTimes) return `Total at the centre of ${a.name}. Mid-eclipse at about ${a.maxClock} ${a.zoneName}.`;
  if (a.kind === 'total') return `Total ${where(a.name)} for about ${a.length}, from about ${a.second!.clock} ${a.zoneName}.`;
  if (a.kind === 'edge') return `${upper(a.name)} is on the edge of the path and may miss totality. Most covered at about ${a.maxClock} ${a.zoneName}.`;
  if (a.cut) return `Partial ${where(a.name)}. Most covered at ${a.cut}, about ${a.maxClock} ${a.zoneName}, when ${a.covered} of the Sun is hidden.`;
  return `Partial ${where(a.name)}: ${a.covered} of the Sun covered at about ${a.maxClock} ${a.zoneName}.`;
}

/** How far to trust the clock, and the length where one is given. */
export function estimate(a: Pick<Answer, 'dark' | 'margin' | 'tooLong' | 'totalRange' | 'cut' | 'minuteTimes'>): string {
  if (a.minuteTimes) {
    const range = a.totalRange;
    const limits = range
      ? ` The range allows for totality to be up to ${range.tooLong} seconds shorter or ${range.tooShort} seconds longer than we calculate. The limits are rounded outwards to the next half minute.`
      : '';
    return `Times are estimates for the centre of this area. ${roundedTimes(a)}${limits} Move the pin to where you’ll be for a closer estimate.`;
  }
  const seconds = a.dark
    ? `Times are estimates: allow ${a.margin} seconds either way for the start and the end. ${lengthMargin(a)}`
    : `Times are estimates. For times shown with seconds, allow ${a.margin} seconds either way.`;
  return `${seconds} ${roundedTimes(a)}`;
}

function roundedTimes(a: Pick<Answer, 'margin' | 'cut'>): string {
  if (a.cut) return `Times without seconds are rounded down to the minute, so allow ${a.margin + 60} seconds either way.`;
  const peak = `A peak shown without seconds is rounded to the nearest minute, so allow ${a.margin + 30} seconds either way.`;
  return `${peak} Other times without seconds are rounded down to the minute, so allow ${a.margin + 60} seconds either way.`;
}

/** Said wherever one place's length is given. */
export const lengthMargin = (a: Pick<Answer, 'tooLong'>): string => (a.tooLong > 10
  ? `Totality here can be about ${a.tooLong} seconds shorter than we say.`
  : `How long totality lasts can be ${a.tooLong} seconds out.`);

/** What stands under every answer, whoever draws it: how good the times are, and the rule about eyes. */
export const beside = (a: Answer): string => `<p class="estimate">${estimate(a)}</p>
    ${eyeRule(a.dark)}`;

/** "tarifa" from "Tarifa", "sana-a" from "Sana’a": the name a place's page goes by. */
export const slugOf = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "4 minutes 41 seconds", for sentences. */
export function longLength(seconds: number): string {
  const s = Math.round(seconds);
  const [m, r] = [Math.floor(s / 60), s % 60];
  const part = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return [m ? part(m, 'minute') : '', r || !m ? part(r, 'second') : ''].filter(Boolean).join(' ');
}

/** "half past ten" is nobody's clock: "10:44" from "10:44:59". */
export const toMinute = (clock: string) => clock.slice(0, 5);

/** The outline of the lit part of the Sun at maximum, in a box from -1 to 1 with y down. Empty when it is all hidden. */
export function litSun(a: { dark: boolean; moonX: number; moonY: number; moonR: number; fraction: number }, flip = false): string {
  if (a.dark) return '';
  const R = a.moonR;
  const real = Math.hypot(a.moonX, a.moonY);
  if (real >= 1 + R || a.fraction <= 0) return 'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0-1 0Z';
  // Where totality isn't promised the picture keeps a thin rim of Sun, whatever the sums say.
  const d = Math.max(real, R - 1 + 0.03);
  const scale = real > 0 ? d / real : 0;
  // A pinhole turns the picture upside down and back to front.
  const f = flip ? -1 : 1;
  const [mx, my] = real > 0 ? [f * a.moonX * scale, -f * a.moonY * scale] : [f * d, 0];
  // Where the two rims cross.
  const along = (d * d + 1 - R * R) / (2 * d);
  const half = Math.sqrt(Math.max(0, 1 - along * along));
  const [ux, uy] = [mx / d, my / d];
  const p1 = [along * ux - half * uy, along * uy + half * ux];
  const p2 = [along * ux + half * uy, along * uy - half * ux];
  const n = (v: number) => v.toFixed(3);
  // Round the far side of the Sun, then back along the Moon's rim.
  const big = along < 0 ? 0 : 1;
  const moonBig = along > d ? 1 : 0;
  return `M${n(p1[0])} ${n(p1[1])}A1 1 0 ${big} 1 ${n(p2[0])} ${n(p2[1])}A${n(R)} ${n(R)} 0 ${moonBig} 0 ${n(p1[0])} ${n(p1[1])}Z`;
}
