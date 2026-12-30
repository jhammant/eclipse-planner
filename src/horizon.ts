/**
 * Local horizon profile: how high does the land rise, in every direction?
 *
 * It decides everything when the Sun is low, as in the UK in August 2026 (2–19°).
 * In August 2027 the Sun is high, so mostly tall buildings close by still matter.
 */

import type { Frame } from './eclipse.ts';
import { preloadTiles, sampleElevation } from './dem.ts';

const EARTH_RADIUS = 6371000;
/**
 * Standard refraction coefficient (k = 0.13) makes light bend slightly with the
 * Earth's curve, so distant terrain appears a little higher than pure geometry
 * predicts. Surveyors use the same 1/(1-k) ≈ 1.13 effective-radius fudge.
 */
const REFRACTED_RADIUS = EARTH_RADIUS / (1 - 0.13);

export interface HorizonSample {
  azimuth: number;
  /** Angular elevation of the skyline in this direction, degrees. */
  altitude: number;
  /** Distance to whatever is responsible for that skyline, metres. */
  distance: number;
  /** Elevation of that obstruction, metres above datum. */
  elevation: number;
  /**
   * What forms the skyline here. 'assumed' is a user-supplied near-field screen
   * (trees, the houses opposite) rather than something measured from data.
   */
  source: 'terrain' | 'building' | 'assumed';
}

export interface HorizonProfile {
  lat: number;
  lng: number;
  /** Ground elevation at the observer, metres. */
  groundElevation: number;
  eyeHeight: number;
  samples: HorizonSample[];
  /**
   * Fraction of ray samples the elevation model actually covered, 0-1.
   *
   * Below ~0.6 the skyline is guesswork and the UI must decline to give a verdict
   * rather than report the flat horizon that missing data would otherwise imply.
   */
  coverage: number;
}

/** Great-circle destination point from a start point, bearing and distance. */
export function destination(lat: number, lng: number, bearingDeg: number, distanceM: number) {
  const d = distanceM / EARTH_RADIUS;
  const br = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lng1 = (lng * Math.PI) / 180;

  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(br));
  const lng2 = lng1 + Math.atan2(
    Math.sin(br) * Math.sin(d) * Math.cos(lat1),
    Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
  );
  return { lat: (lat2 * 180) / Math.PI, lng: (lng2 * 180) / Math.PI };
}

/** Geometrically-spaced ray distances: dense close in, sparse far out. */
function rayDistances(min = 25, max = 25000, steps = 64): number[] {
  const ratio = (max / min) ** (1 / (steps - 1));
  return Array.from({ length: steps }, (_, i) => min * ratio ** i);
}

export interface HorizonOptions {
  /** Azimuth range to profile. Defaults to the full circle. */
  fromAzimuth?: number;
  toAzimuth?: number;
  azimuthStep?: number;
  eyeHeight?: number;
  maxDistance?: number;
  /** Fewer steps = faster, coarser. Used by the bulk "best spot" scan. */
  distanceSteps?: number;
}

export async function computeHorizon(
  lat: number,
  lng: number,
  opts: HorizonOptions = {},
): Promise<HorizonProfile> {
  const {
    fromAzimuth = 0,
    toAzimuth = 360,
    azimuthStep = 0.5,
    eyeHeight = 1.6,
    maxDistance = 25000,
    distanceSteps = 64,
  } = opts;

  const azimuths: number[] = [];
  for (let a = fromAzimuth; a <= toAzimuth; a += azimuthStep) azimuths.push(a);
  const distances = rayDistances(25, maxDistance, distanceSteps);

  // Build every sample point up front so the tiles can be fetched in one pass.
  const rays = azimuths.map((az) =>
    distances.map((d) => ({ az, d, ...destination(lat, lng, az, d) })),
  );

  const allPoints = [{ lat, lng }, ...rays.flat()];
  await preloadTiles(allPoints);

  const rawGround = sampleElevation(lng, lat);
  // No ground reading at all: treat as sea level for arithmetic, but `coverage`
  // below will be 0 and the caller must refuse to answer.
  const groundElevation = Number.isFinite(rawGround) ? rawGround : 0;
  const eye = groundElevation + eyeHeight;

  let covered = 0;
  let total = 0;

  const samples: HorizonSample[] = rays.map((ray, i) => {
    let best: HorizonSample = {
      azimuth: azimuths[i],
      altitude: -90,
      distance: 0,
      elevation: groundElevation,
      source: 'terrain',
    };
    for (const p of ray) {
      const elevation = sampleElevation(p.lng, p.lat);
      total++;
      // Skip gaps rather than reading them as sea level, which would invent a
      // horizon that is lower than reality and bias every verdict optimistic.
      if (!Number.isFinite(elevation)) continue;
      covered++;

      // Distant ground curves away below the tangent plane; subtract that drop.
      const drop = (p.d * p.d) / (2 * REFRACTED_RADIUS);
      const altitude = (Math.atan2(elevation - eye - drop, p.d) * 180) / Math.PI;
      if (altitude > best.altitude) {
        best = { azimuth: azimuths[i], altitude, distance: p.d, elevation, source: 'terrain' };
      }
    }
    return best;
  });

  const coverage = total ? covered / total : 0;
  return {
    lat,
    lng,
    groundElevation,
    eyeHeight,
    samples,
    // A ground reading we never got makes the whole profile untrustworthy.
    coverage: Number.isFinite(rawGround) ? coverage : 0,
  };
}

const wrap = (degrees: number) => ((degrees % 360) + 360) % 360;

/** Fractional index along an evenly sampled arc, clamped to the nearer end in the gap. */
function samplePosition(samples: HorizonSample[], azimuth: number): number {
  if (samples.length < 2) return 0;
  const first = samples[0].azimuth;
  const last = samples.length - 1;
  const step = samples[1].azimuth - first;
  if (step <= 0) return 0;

  const offset = wrap(azimuth - first);
  const span = samples[last].azimuth - first;
  if (offset > span) return offset - span < 360 - offset ? last : 0;
  return Math.min(last, offset / step);
}

/**
 * Skyline altitude at an arbitrary azimuth, linearly interpolated.
 *
 * Samples are evenly spaced, so this indexes straight in. It used to scan the
 * array linearly, and the sky view calls it once per pixel column — on a phone
 * that was ~180 comparisons x ~400 columns every animation frame, which is what
 * made dragging the sliders stutter.
 */
export function horizonAt(profile: HorizonProfile, azimuth: number): number {
  const { samples } = profile;
  if (!samples.length) return 0;
  const pos = samplePosition(samples, azimuth);
  const i = Math.floor(pos);
  if (i === samples.length - 1) return samples[i].altitude;
  const t = pos - i;
  return samples[i].altitude + (samples[i + 1].altitude - samples[i].altitude) * t;
}

/** Degrees from the skyline to the centre of the Sun. */
export function clearance(profile: HorizonProfile, azimuth: number, altitude: number): number {
  return altitude - horizonAt(profile, azimuth);
}

/** A skyline below the upper rim leaves some of the disc in view, even at sunrise. */
export function sunView(profile: HorizonProfile | null, { sun, obscuration }: Frame) {
  const degrees = profile ? clearance(profile, sun.azimuth, sun.altitude) : sun.altitude;
  const hidden = degrees + sun.angularRadius <= 0;
  const word = hidden ? 'blocked' : degrees > 3 ? 'clear' : 'marginal';
  return { degrees, hidden, word, cutsDisc: !hidden && degrees < sun.angularRadius, covered: hidden ? 0 : obscuration };
}

/**
 * Raise the terrain skyline wherever a building stands higher in that direction.
 * Mutates nothing — returns a new profile.
 */
export function withBuildings(
  profile: HorizonProfile,
  bins: Map<number, { azimuth: number; altitude: number; distance: number }>,
): HorizonProfile {
  if (!bins.size) return profile;

  const samples = profile.samples.map((s) => {
    const b = bins.get(wrap(Math.round(s.azimuth * 2) / 2));
    if (b && b.altitude > s.altitude) {
      return {
        azimuth: s.azimuth,
        altitude: b.altitude,
        distance: b.distance,
        elevation: profile.groundElevation + profile.eyeHeight,
        source: 'building' as const,
      };
    }
    return s;
  });

  return { ...profile, samples };
}

/** What forms the skyline at a given azimuth — terrain or a building. */
export function obstructionAt(profile: HorizonProfile, azimuth: number): HorizonSample | null {
  const { samples } = profile;
  return samples[Math.round(samplePosition(samples, azimuth))] ?? null;
}

/**
 * Apply a near-field screen the user describes — a tree line, the houses across
 * the road — as a floor under the whole skyline.
 *
 * Trees are absent from every open dataset, and at 2-19° Sun altitude they are
 * usually the thing that actually decides it, so letting people state what is in
 * front of them is more honest than silently assuming open ground.
 *
 * `height` is measured from the ground, `distance` horizontally from the observer.
 */
export function withNearField(
  profile: HorizonProfile,
  height: number,
  distance: number,
): HorizonProfile {
  if (height <= 0 || distance <= 0) return profile;

  const rise = height - profile.eyeHeight;
  const altitude = (Math.atan2(rise, distance) * 180) / Math.PI;

  const samples = profile.samples.map((s) =>
    altitude > s.altitude
      ? {
          azimuth: s.azimuth,
          altitude,
          distance,
          elevation: profile.groundElevation + height,
          source: 'assumed' as const,
        }
      : s,
  );

  return { ...profile, samples };
}

/** Angular elevation of a near-field screen, for labelling the sky view. */
export function nearFieldAltitude(
  profile: HorizonProfile,
  height: number,
  distance: number,
): number {
  if (height <= 0 || distance <= 0) return -90;
  return (Math.atan2(height - profile.eyeHeight, distance) * 180) / Math.PI;
}
