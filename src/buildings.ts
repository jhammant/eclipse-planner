/**
 * Building obstructions from OpenStreetMap.
 *
 * The 30 m DEM is bare terrain, which is fine in open country and badly wrong in a
 * town. With the Sun between 2° and 19° up, a single terrace across the street can
 * hide the whole eclipse: at 10.5° altitude anything 20 m tall blocks the Sun
 * unless it is ~108 m away, and by last contact (2.7°) that distance grows to
 * ~420 m. So near-field buildings matter more than the landscape does.
 *
 * Footprints come from the Overpass API, are extruded to their tagged height, and
 * are merged into the horizon profile.
 */

import { LIMITS_MS, within } from './within.ts';
import { preloadTiles, sampleElevation, settleTiles } from './dem.ts';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

/**
 * Beyond this, only genuinely tall towers could still matter (at 2.7° a building
 * 1.5 km away must exceed 70 m), and the query cost in a dense city climbs fast.
 */
export const BUILDING_RADIUS_M = 1500;

/** Typical storey height including floor structure. */
const METRES_PER_LEVEL = 3.2;
/** Used when a footprint has neither `height` nor `building:levels`. */
const DEFAULT_HEIGHT_M = 8;

// Closer than this the pin and the mapped outline are indistinguishable.
// Don't divide by a near-zero distance or silently discard a possible wall.
const OUTLINE_TOLERANCE_M = 0.3;

const EARTH_RADIUS = 6371000;
const REFRACTED_RADIUS = EARTH_RADIUS / (1 - 0.13);

type Point = [number, number];
type Line = Point[];
interface Member { type: string; role: string; ref?: number; geometry?: { lat: number; lon: number }[] }

export interface BuildingRing {
  /** [lng, lat] pairs. */
  ring: Line;
  holes?: Line[];
  /** Height above its own ground level, metres. */
  height: number;
}

/** An unmarked height is in metres. Only accept a complete measurement. */
function heightInMetres(text: string): number {
  const metric = text.match(/^(\d+(?:\.\d+)?)\s*m?$/i);
  if (metric) return Number(metric[1]);
  const feet = text.match(/^(\d+(?:\.\d+)?)\s*(?:ft|')$/i);
  if (feet) return Number(feet[1]) * 0.3048;
  const mixed = text.match(/^(\d+)\s*'\s*(\d+(?:\.\d+)?)\s*"$/);
  if (mixed && Number(mixed[2]) < 12) return (12 * Number(mixed[1]) + Number(mixed[2])) * 0.0254;
  return 0;
}

/** OSM lists alternatives with semicolons. Keep the tallest usable value. */
function highest(raw: string | undefined, parse: (text: string) => number): number {
  let best = 0;
  for (const part of String(raw ?? '').split(';')) {
    const value = parse(part.trim());
    if (Number.isFinite(value)) best = Math.max(best, value);
  }
  return best;
}

/** Zero means no usable tag. Apply the fallback only after checking the whole footprint. */
function taggedHeight(tags: Record<string, string> | undefined): number {
  const height = highest(tags?.height ?? tags?.['building:height'], heightInMetres);
  if (height) return height;
  const levels = highest(tags?.['building:levels'], text => /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : 0);
  // + 1 m so a flat roof parapet isn't systematically under-counted.
  return levels ? levels * METRES_PER_LEVEL + 1 : 0;
}

/** Four decimals are about 10 metres: enough to find what stands within 1.5 km, and no more than that. */
function overpassQuery(lat: number, lng: number, radius: number): string {
  return `[out:json][timeout:20];
(
  way["building"](around:${radius},${lat.toFixed(4)},${lng.toFixed(4)});
  relation["building"]["type"="multipolygon"](around:${radius},${lat.toFixed(4)},${lng.toFixed(4)});
);
out geom;`;
}

const samePoint = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];

/** Join by shared end points. Never invent a wall across a gap in the data. */
function joinRings(members: Member[]): Line[] {
  const lines = members.map(({ geometry }) => {
    if (!geometry || geometry.length < 2) throw new Error('Missing building geometry');
    return geometry.map(({ lon, lat }): Point => {
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90)
        throw new Error('Invalid building point');
      return [lon, lat];
    });
  });
  const rings: Line[] = [];
  while (lines.length) {
    const ring = lines.pop()!;
    while (!samePoint(ring[0], ring.at(-1)!)) {
      const end = ring.at(-1)!;
      const i = lines.findIndex(line => samePoint(end, line[0]) || samePoint(end, line.at(-1)!));
      if (i < 0) throw new Error('Open building outline');
      const [next] = lines.splice(i, 1);
      if (!samePoint(end, next[0])) next.reverse();
      ring.push(...next.slice(1));
    }
    if (ring.length < 4) throw new Error('Incomplete building outline');
    rings.push(ring);
  }
  return rings;
}

function inRing(lng: number, lat: number, ring: Line): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Courtyard walls contribute to the skyline too. */
function wallsOf(buildings: BuildingRing[]) {
  return buildings.flatMap(b => b.holes ? [b, ...b.holes.map(ring => ({ ring, height: b.height }))] : b);
}

const cache = new Map<string, Promise<BuildingRing[] | null>>();

/**
 * Returns the footprints, `[]` when the area genuinely has none, or `null` when
 * the query failed. The caller must distinguish those: claiming "no buildings
 * here" after a failed request is how a city centre gets a falsely clear verdict.
 */
export async function fetchBuildings(
  lat: number,
  lng: number,
  radius = BUILDING_RADIUS_M,
): Promise<BuildingRing[] | null> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)},${radius}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const pending = (async () => {
    const body = overpassQuery(lat, lng, radius);

    for (const endpoint of OVERPASS_ENDPOINTS) {
      let data;
      try {
        data = await within(LIMITS_MS.buildings, async (signal) => {
          const res = await fetch(endpoint, { method: 'POST', body, signal });
          if (!res.ok) throw new Error('No building data');
          const answer = await res.json();
          // Overpass reports its own time-outs with status 200, a remark and whatever it had by then.
          if (answer.remark || !Array.isArray(answer.elements)) throw new Error('Incomplete building data');
          return answer;
        });
      } catch {
        continue; // Try the next mirror.
      }
      try {
        const out: BuildingRing[] = [];

        // A tagged outer way may arrive before or after its relation. Keep its
        // height without drawing it twice and filling in the courtyard.
        const wayHeights = new Map<number, number>();
        for (const el of data.elements) {
          if (el.type === 'way' && el.id != null) wayHeights.set(el.id, taggedHeight(el.tags));
        }
        const outerWays = new Set<number>();
        for (const el of data.elements) {
          if (el.type !== 'relation') continue;
          const members = (el.members as Member[]).filter(m => m.type === 'way');
          const walls = members.filter(m => m.role === 'outer' || m.role === '');
          let height = taggedHeight(el.tags);
          for (const wall of walls) {
            if (wall.ref == null) continue;
            outerWays.add(wall.ref);
            height = Math.max(height, wayHeights.get(wall.ref) ?? 0);
          }
          const shells: BuildingRing[] = joinRings(walls).map(ring => ({ ring, height: height || DEFAULT_HEIGHT_M }));
          if (!shells.length) throw new Error('Missing building outline');
          for (const hole of joinRings(members.filter(m => m.role === 'inner'))) {
            // A courtyard can touch the outer wall at its first vertex.
            const shell = shells.find(b => hole.some(point => inRing(...point, b.ring)));
            if (!shell) throw new Error('Courtyard outside building');
            (shell.holes ??= []).push(hole);
          }
          out.push(...shells);
        }
        for (const el of data.elements) {
          if (el.type === 'relation' || outerWays.has(el.id)) continue;
          const [ring] = joinRings([el]);
          const height = wayHeights.get(el.id) ?? taggedHeight(el.tags);
          out.push({ ring, height: height || DEFAULT_HEIGHT_M });
        }
        return out;
      } catch {
        // A mapped but unreadable building cannot be ruled out by an empty mirror.
        break;
      }
    }
    // Drop the cache entry so a retry can actually re-query.
    cache.delete(key);
    return null;
  })();

  cache.set(key, pending);
  return pending;
}

/** Metres per degree of longitude/latitude near a given latitude. */
function metresPerDegree(lat: number) {
  const latRad = (lat * Math.PI) / 180;
  return {
    lng: 111320 * Math.cos(latRad),
    lat: 110540,
  };
}

export interface BuildingSample {
  azimuth: number;
  altitude: number;
  distance: number;
}

/** Compass bearing (0–360, clockwise from north) of a local east/north offset. */
function azimuthOf(east: number, north: number): number {
  const a = (Math.atan2(east, north) * 180) / Math.PI;
  return a < 0 ? a + 360 : a;
}

function normaliseAzimuth(a: number): number {
  return ((a % 360) + 360) % 360;
}

/**
 * Angular elevation of every building edge, sampled densely enough that a long
 * wall close by covers the azimuths it really occupies.
 *
 * Returns one entry per azimuth bin (of width `azimuthStep`), holding the highest
 * building silhouette in that direction. Null if the pin is on the outline.
 */
export function buildingSkyline(
  buildings: BuildingRing[],
  observer: { lat: number; lng: number; eyeElevation: number },
  azimuthStep = 0.5,
): Map<number, BuildingSample> | null {
  const bins = new Map<number, BuildingSample>();
  const mpd = metresPerDegree(observer.lat);

  for (const b of wallsOf(buildings)) {
    // Ground under the building, so height is measured from the right datum.
    const mid = b.ring[Math.floor(b.ring.length / 2)];
    const groundElev = sampleElevation(mid[0], mid[1]);
    const topElev = groundElev + b.height;

    for (let i = 0; i < b.ring.length; i++) {
      const [lng1, lat1] = b.ring[i];
      const [lng2, lat2] = b.ring[(i + 1) % b.ring.length];

      // Local planar offsets are plenty accurate over <2 km.
      const dx1 = (lng1 - observer.lng) * mpd.lng;
      const dy1 = (lat1 - observer.lat) * mpd.lat;
      const dx2 = (lng2 - observer.lng) * mpd.lng;
      const dy2 = (lat2 - observer.lat) * mpd.lat;

      // Check the closest point on the segment, even if it falls between rays.
      const ex = dx2 - dx1;
      const ey = dy2 - dy1;
      const lengthSquared = ex * ex + ey * ey;
      if (!lengthSquared) continue; // Repeated vertex closing a ring.
      const t = Math.max(0, Math.min(1, -(dx1 * ex + dy1 * ey) / lengthSquared));
      if (Math.hypot(dx1 + t * ex, dy1 + t * ey) <= OUTLINE_TOLERANCE_M) return null;

      // Walk the azimuth range this edge spans and fill EVERY bin in it. Sampling
      // the edge at fixed spacing instead would leave gaps: a wall 76 m away with
      // 3 m sample spacing skips ~2.3° between samples while bins are 0.5° wide,
      // which renders as a picket fence of phantom gaps between buildings.
      const az1 = azimuthOf(dx1, dy1);
      const az2 = azimuthOf(dx2, dy2);

      let sweep = az2 - az1;
      if (sweep > 180) sweep -= 360;
      if (sweep < -180) sweep += 360;

      const steps = Math.max(1, Math.ceil(Math.abs(sweep) / azimuthStep));
      // A wall seen exactly end-on spans no azimuth and cannot occlude anything.
      if (Math.abs(sweep) < 1e-6) continue;

      for (let s = 0; s <= steps; s++) {
        const azimuth = normaliseAzimuth(az1 + (sweep * s) / steps);
        const ux = Math.sin((azimuth * Math.PI) / 180);
        const uy = Math.cos((azimuth * Math.PI) / 180);

        // Exact ray/segment intersection gives the true distance to the wall in
        // this direction, rather than the distance to the nearest sampled vertex.
        const det = ex * uy - ux * ey;
        if (Math.abs(det) < 1e-9) continue;
        const dist = (ex * dy1 - dx1 * ey) / det;
        const along = (ux * dy1 - uy * dx1) / det;
        if (dist <= OUTLINE_TOLERANCE_M || along < -0.001 || along > 1.001) continue;

        const drop = (dist * dist) / (2 * REFRACTED_RADIUS);
        const altitude =
          (Math.atan2(topElev - observer.eyeElevation - drop, dist) * 180) / Math.PI;

        const bin = normaliseAzimuth(Math.round(azimuth / azimuthStep) * azimuthStep);
        const prev = bins.get(bin);
        if (!prev || altitude > prev.altitude) {
          bins.set(bin, { azimuth: bin, altitude, distance: dist });
        }
      }
    }
  }

  return bins;
}

/** Load the DEM tiles the building footprints sit on. */
export async function preloadBuildingTiles(buildings: BuildingRing[]): Promise<void> {
  const pts = wallsOf(buildings).map((b) => {
    const mid = b.ring[Math.floor(b.ring.length / 2)];
    return { lng: mid[0], lat: mid[1] };
  });
  if (!pts.length) return;
  await preloadTiles(pts);
  await settleTiles();
}

/**
 * The footprint containing a point, if any (even-odd ray casting; Overpass `out
 * geom` rings are closed and stored as [lng, lat]).
 *
 * Geocoding a house number can return the building's centroid, and an
 * indoor GPS fix does the same. The observer's own walls are then 6-14 m away and
 * would be modelled as a wrap-around obstruction tens of degrees high, producing a
 * confident and completely wrong "hidden" for the most common way people arrive.
 */
export function containingBuilding(
  lng: number,
  lat: number,
  buildings: BuildingRing[],
): BuildingRing | null {
  return buildings.find(b => inRing(lng, lat, b.ring) && !b.holes?.some(h => inRing(lng, lat, h))) ?? null;
}
