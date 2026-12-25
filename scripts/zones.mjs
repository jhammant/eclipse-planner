// Builds src/zones.json: simplified time zone outlines for the countries on and beside the path.
// tz-lookup alone is out by tens of kilometres at some of these borders.
//
//   curl -LO https://github.com/evansiroky/timezone-boundary-builder/releases/download/2026f/timezones.geojson.zip
//   unzip timezones.geojson.zip && node scripts/zones.mjs combined.json
import { readFile, writeFile } from 'node:fs/promises';

/** Degrees a simplified line may stray: about 10 m round Ceuta and Melilla, 200 m elsewhere. */
const FINE = 0.0001;
const COARSE = 0.002;
/** The first zone that holds a pin wins. Cairo comes before Khartoum because Egypt runs the Hala'ib Triangle. */
const ZONES = [
  'Africa/Ceuta', 'Europe/Gibraltar', 'Europe/Madrid', 'Europe/Lisbon', 'Africa/Casablanca', 'Africa/El_Aaiun',
  'Africa/Algiers', 'Africa/Tunis', 'Africa/Tripoli', 'Africa/Cairo', 'Africa/Khartoum',
  'Asia/Riyadh', 'Asia/Aden', 'Africa/Mogadishu', 'Europe/Rome',
];

function distance(p, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Douglas–Peucker. */
function simplify(points, tolerance) {
  const keep = new Set([0, points.length - 1]);
  const spans = [[0, points.length - 1]];
  while (spans.length) {
    const [from, to] = spans.pop();
    let [far, at] = [tolerance, 0];
    for (let i = from + 1; i < to; i++) {
      const d = distance(points[i], points[from], points[to]);
      if (d > far) [far, at] = [d, i];
    }
    if (at) {
      keep.add(at);
      spans.push([from, at], [at, to]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

const { features } = JSON.parse(await readFile(process.argv[2], 'utf8'));
const zones = ZONES.map(zone => {
  const { geometry: g } = features.find(f => f.properties.tzid === zone);
  const fine = zone === 'Africa/Ceuta';
  // Lampedusa sits just outside the path. The rest of Italy doesn't need an outline.
  const wanted = ring => zone !== 'Europe/Rome' || ring.every(([, lat]) => lat < 36.5);
  const rings = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
    .filter(([outer]) => wanted(outer))
    .map(([outer]) => simplify(outer, fine ? FINE : COARSE))
    .filter(ring => ring.length > 3)
    .map(ring => ring.slice(0, -1).flat().map(n => Number(n.toFixed(fine ? 5 : 3))));
  return { zone, rings };
});
await writeFile(new URL('../src/zones.json', import.meta.url), JSON.stringify(zones) + '\n');
for (const { zone, rings } of zones) console.log(zone, rings.length, 'outlines,', rings.flat().length / 2, 'points');
