import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findPlace, route, uk } from '../src/places.ts';
import * as sky from '../src/eclipse.ts';

const at = (lat, lng, event) => sky.circumstances(sky.observerAt(lat, lng, 0), event);
function close(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} expected ${expected} ± ${tolerance}`);
}

test('built homepage has the new date only', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  assert.equal(html.includes('12 August 2026'), false);
  assert.ok(html.includes('2 August 2027'));
});

test('London on Monday morning, BST', () => {
  const c = at(51.5074, -0.1278);
  assert.equal(c.peak.time.toISOString().slice(0, 10), '2027-08-02');
  assert.equal(Math.round(100 * c.peakObscuration), 42);
  assert.deepEqual([c.partialBegin, c.peak, c.partialEnd].map(f =>
    sky.formatTime(f.time, 'Europe/London')), ['09:03', '10:00', '10:59']);
});

test('do not substitute a later eclipse in Sydney', () => {
  assert.equal(at(-33.87, 151.21)?.peak.time.toISOString(), undefined);
});

test('archive still returns the August 2026 event', () => {
  const c = at(51.5074, -0.1278, sky.archive);
  assert.equal(c.peak.time.toISOString().slice(0, 10), '2026-08-12');
  assert.equal(Math.round(c.peakObscuration * 100), 91);
});

// NASA centre line, UT and degrees/minutes (east positive)
// https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html
for (const [ut, n, latMin, e, lonMin, seconds] of [
  ['08:46', 35, 39.6, -6, -43.3, 288.3],
  ['08:50', 35, 44.6, -3, -22.9, 299.1],
  ['09:00', 35, 28.6, 3, 49.1, 322.4],
  ['09:20', 33, 37.1, 15, 4.8, 356.8],
  ['09:40', 30, 38.3, 23, 48.5, 376.7],
  ['10:00', 26, 53.3, 31, 0.8, 383.2],
  ['10:02', 26, 28.7, 31, 40.6, 383.2],
  ['10:16', 23, 26.2, 36, 7.6, 379.6],
]) {
  test('NASA centre line at ' + ut, () => {
    const c = at(n + latMin / 60, e + lonMin / 60);
    assert.equal(c.kind, 'total');
    close(c.totalSeconds, seconds, 5);
    const middle = (+c.totalBegin.time + +c.totalEnd.time) / 2;
    close(middle, Date.parse('2027-08-02T' + ut + ':00Z'), 15000);
  });
}

for (const [name, start, length, altitude] of [
  ['Tarifa', '08:44:59', 281, 38],
  ['Cádiz', '08:45:17', 174, 37],
  ['Gibraltar', '08:45:25', 269, 38],
  ['Málaga', '08:48:02', 110, 39],
  ['Tangier', '08:44:34', 294, 38],
  ['Ceuta', '08:45:12', 291, 38],
  ['Oran', '08:50:55', 311, 43],
  ['Sfax', '09:08:38', 343, 56],
  ['Benghazi', '09:27:41', 373, 68],
  ['Luxor', '10:01:55', 385, 82],
  ['Jeddah', '10:22:05', 360, 76],
  ['Mecca', '10:24:02', 311, 75],
]) {
  test(name + ' totality at sea level', () => {
    const p = findPlace(name);
    const c = at(p.lat, p.lng);
    assert.equal(c.kind, 'total');
    close(+c.totalBegin.time, Date.parse('2027-08-02T' + start + 'Z'), 5000);
    close(c.totalSeconds, length, 5);
    assert.equal(Math.round(c.peak.sun.altitude), altitude);
  });
}

test('partial even near the path', () => {
  for (const [name, pct] of Object.entries({ Granada: 99.2, Seville: 98.3, Tunis: 97.1, Cairo: 94.8, Aswan: 99.8 })) {
    const p = findPlace(name);
    const c = at(p.lat, p.lng);
    assert.equal(c.kind, 'partial');
    assert.equal(c.totalSeconds, 0);
    close(100 * c.peakObscuration, pct, 0.1);
  }
  assert.doesNotMatch(sky.coverage(0.99999), /100/);
});

test('UK locations are all below half coverage', () => {
  assert.ok(uk.length >= 15);
  for (const p of uk) {
    const c = at(p.lat, p.lng);
    assert.equal(c.kind, 'partial');
    assert.ok(c.peakObscuration < 0.5, p.name);
  }
});

test('local clocks on either side of the Strait and in Egypt', () => {
  assert.equal(route.length, 25);
  assert.equal(findPlace('malaga').name, 'Málaga');
  for (const [name, time] of [['Tarifa', '10:44'], ['Tangier', '08:44'], ['Luxor', '13:01']]) {
    const p = findPlace(name);
    assert.equal(sky.formatTime(at(p.lat, p.lng).totalBegin.time, p.zone), time);
  }
});

test('status follows the pin and never suggests when to remove glasses', async () => {
  const { statusAt } = await import('../src/countdown.ts');
  const p = findPlace('Tarifa');
  const c = at(p.lat, p.lng);
  const status = when => statusAt(when, c, [c.peak], p.zone);
  assert.match(status(new Date('2027-08-01')).detail, /09:40/);
  assert.doesNotMatch(status(c.peak.time).headline, /100%/);
  assert.match(status(c.peak.time).detail, /glasses/);
  assert.doesNotMatch(status(new Date('2027-08-03')).detail, /next|2027/);
});

test('built planner includes a working archive, safety guidance and sources', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const archive = readFileSync('dist/2026/index.html', 'utf8');
  assert.match(html, /href="\/2026\/"/);
  assert.match(archive, /This eclipse is over/);
  assert.match(archive, /Plan for 2 August 2027/);
  assert.equal(html.match(/data-town=/g).length, route.length + uk.length);
  const advice = html.matchAll(/gov\.uk\/foreign-travel-advice\/([a-z-]+)/g);
  assert.deepEqual([...new Set([...advice].map(m => m[1]))].sort(),
    ['algeria', 'egypt', 'gibraltar', 'libya', 'morocco', 'saudi-arabia', 'spain', 'tunisia', 'yemen']);
  assert.doesNotMatch(html, /<!-- (map|route|uk|weather|countries|spot|safety|footer) -->/);
  assert.doesNotMatch(html, /cloud figures are unavailable/);
  for (const page of [html, archive]) {
    assert.match(page, /ISO 12312-2/);
    assert.match(page, /science.nasa.gov\/eclipses\/safety/);
    assert.doesNotMatch(page, /tiles.openfreemap.org|s3.amazonaws.com|maplibre-gl/);
  }
});

test('UK timetable rounds maximum to the nearest minute', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  for (const [name, peak, pct] of [
    ['Plymouth', '09:56', 46], ['Belfast', '09:57', 31], ['Edinburgh', '10:00', 27],
    ['Lerwick', '10:05', 15], ['London', '10:00', 42],
  ]) {
    const row = html.split('data-town="' + name + '"')[1].split('</tr>')[0];
    assert.ok(row.includes('<td>' + peak + '</td>'), name);
    assert.ok(row.includes('<td>' + pct + '%</td>'), name);
  }
});

const { rows } = JSON.parse(readFileSync('src/path.json', 'utf8'));
/** Latitude of NASA's north or south limit at a longitude. */
function limit(side, lng) {
  const i = rows.findIndex((r, n) => n && rows[n - 1][side][1] <= lng && lng <= r[side][1]);
  const [a, b] = [rows[i - 1][side], rows[i][side]];
  return a[0] + (lng - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
}

test('every town sold as total is inside NASA’s own limits, and the edge is marked', () => {
  for (const p of route) {
    const c = at(p.lat, p.lng);
    const inside = p.lat < limit('north', p.lng) && p.lat > limit('south', p.lng);
    assert.equal(c.totalSeconds > 0 && !sky.onEdge(c), inside, p.name);
  }
  assert.equal(sky.onEdge(at(findPlace('Tripoli').lat, findPlace('Tripoli').lng)), true);
  const html = readFileSync('dist/index.html', 'utf8');
  const row = html.split('data-town="Tripoli"')[1].split('</tr>')[0];
  assert.match(row, /Edge/);
  assert.doesNotMatch(row, /Total/);
});

test('rows carry the Foreign Office warning where one covers the town', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const row = name => html.split('data-town="' + name + '"')[1].split('</tr>')[0];
  for (const name of ['Tripoli', 'Benghazi', 'Jeddah', 'Mecca']) assert.match(row(name), /Essential travel only/);
  assert.match(row('Sana’a'), /Do not travel/);
  for (const name of ['Tarifa', 'Tangier', 'Luxor']) assert.doesNotMatch(row(name), /class="advice"/);
});

test('first contact times quoted in the booking steps are the computed ones', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const first = name => {
    const p = findPlace(name);
    return sky.formatTime(at(p.lat, p.lng).partialBegin.time, p.zone);
  };
  assert.ok(html.includes(`at ${first('Tarifa')} in Tarifa and at ${first('Luxor')} in Luxor`));
});

test('a page view carries the host and page, never the spot in the address', () => {
  const source = readFileSync('src/analytics.ts', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  assert.match(source, /\$host: location\.hostname/);
  assert.doesNotMatch(source, /location\.(href|hash)/);
  assert.doesNotMatch(readFileSync('dist/index.html', 'utf8'), /a\.js/);
});

test('clocks match the current time zone record, even on a machine with an old one', () => {
  // Hours ahead of UTC on 2 August 2027, from tz database 2026f.
  const hours = {
    'Europe/Madrid': 2, 'Europe/Gibraltar': 2, 'Africa/Ceuta': 2, 'Africa/Casablanca': 0, 'Africa/El_Aaiun': 0,
    'Africa/Algiers': 1, 'Africa/Tunis': 1, 'Africa/Tripoli': 2, 'Africa/Cairo': 3, 'Asia/Riyadh': 3,
    'Asia/Aden': 3, 'Europe/London': 1,
  };
  for (const p of [...route, ...uk]) assert.ok(p.zone in hours, p.zone);
  for (const [zone, ahead] of Object.entries(hours)) {
    assert.equal(sky.formatTime(new Date('2027-08-02T08:00Z'), zone), String(8 + ahead).padStart(2, '0') + ':00', zone);
  }
  // The 2026 archive is before the change.
  assert.equal(sky.formatTime(new Date('2026-08-12T17:00Z'), 'Africa/Casablanca'), '18:00');
});
