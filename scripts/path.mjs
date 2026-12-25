// Builds src/limits.json from NASA's path table and src/path.json, a clipped coastline for the map.
// node scripts/path.mjs
import { writeFile } from 'node:fs/promises';

const NASA = 'https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html';
const EARTH = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const [WEST, SOUTH, EAST, NORTH] = [-13, 14.5, 47, 42];
const MIN_STEP = 0.12; // degrees between kept points, about two pixels on a desktop

const get = async url => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
};
const round = (n, places = 2) => Number(n.toFixed(places));

function nasaRows(html) {
  const angle = (deg, min, side) => round((Number(deg) + Number(min) / 60) * (/[SW]/.test(side) ? -1 : 1), 3);
  const pair = String.raw`(\d+) (\d+\.\d)([NS]) (\d+) (\d+\.\d)([EW])\s+`;
  const line = new RegExp(String.raw`^\s*(\d\d:\d\d)\s+${pair}${pair}${pair}.*?(\d\d)m([\d.]+)s`);
  return html.split('\n').map(text => text.match(line)).filter(Boolean).map(m => ({
    ut: m[1],
    north: [angle(m[2], m[3], m[4]), angle(m[5], m[6], m[7])],
    south: [angle(m[8], m[9], m[10]), angle(m[11], m[12], m[13])],
    centre: [angle(m[14], m[15], m[16]), angle(m[17], m[18], m[19])],
    seconds: round(Number(m[20]) * 60 + Number(m[21])),
  }));
}

/** Sutherland–Hodgman against each side of the map frame. */
function clip(ring) {
  const sides = [
    [p => p[0] >= WEST, (a, b) => cut(a, b, 0, WEST)], [p => p[0] <= EAST, (a, b) => cut(a, b, 0, EAST)],
    [p => p[1] >= SOUTH, (a, b) => cut(a, b, 1, SOUTH)], [p => p[1] <= NORTH, (a, b) => cut(a, b, 1, NORTH)],
  ];
  const cut = (a, b, axis, at) => {
    const t = (at - a[axis]) / (b[axis] - a[axis]);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  return sides.reduce((points, [inside, cross]) => points.flatMap((p, i) => {
    const before = points.at(i - 1);
    if (inside(p)) return inside(before) ? [p] : [cross(before, p), p];
    return inside(before) ? [cross(before, p)] : [];
  }), ring);
}

function thin(points) {
  const kept = [];
  for (const p of points) {
    const last = kept.at(-1);
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= MIN_STEP) kept.push(p.map(n => round(n)));
  }
  return kept;
}

const rows = nasaRows(await (await get(NASA)).text());
if (rows.length < 80) throw new Error('NASA table not understood');
const land = await (await get(EARTH + 'ne_50m_land.geojson')).json();
const coast = land.features.flatMap(({ geometry: g }) => g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
  .flatMap(polygon => polygon.map(ring => thin(clip(ring.slice(0, -1))))).filter(ring => ring.length > 4);

await writeFile(new URL('../src/limits.json', import.meta.url), JSON.stringify(rows) + '\n');
await writeFile(new URL('../src/path.json', import.meta.url),
  JSON.stringify({ frame: [WEST, SOUTH, EAST, NORTH], coast }) + '\n');
console.log(rows.length, 'NASA rows,', coast.length, 'coastlines');
