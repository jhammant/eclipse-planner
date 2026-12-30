import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findPlace, route, uk } from '../src/places.ts';
import * as sky from '../src/eclipse.ts';
import { otherClock, zoneAt } from '../src/zones.ts';
import { ADVICE_READ, day } from '../site/facts.ts';
import { townOnFront, withoutAdviceFacts } from './read.mjs';

const at = (lat, lng, event) => sky.circumstances(sky.observerAt(lat, lng, 0), event);
function close(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} expected ${expected} ± ${tolerance}`);
}

test('built homepage has the new date only', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  // Only the link to the archive may name the old day.
  assert.equal(html.replace(/<a href="2026\/">[^<]*<\/a>/, '').includes('12 August 2026'), false);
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
  assert.match(status(c.peak.time).detail, /Glasses on\..*can’t tell you when to take them off/);
  for (let t = +c.partialBegin.time; t < +c.partialEnd.time; t += 60_000) assert.doesNotMatch(status(new Date(t)).detail, /\blook\b/i);
  assert.doesNotMatch(status(new Date('2027-08-03')).detail, /next|2027/);
});

test('built planner includes a working archive, safety guidance and sources', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const archive = readFileSync('dist/2026/index.html', 'utf8');
  assert.match(html, /href="2026\/"/);
  assert.match(archive, /This eclipse is over/);
  assert.match(archive, /href="[^"]*"[^>]*>(Plan for|Read the notice for) 2 August 2027/);
  for (const p of [...route, ...uk]) assert.ok(townOnFront(html, p.name).length > p.name.length, p.name);
  const advice = html.matchAll(/gov\.uk\/foreign-travel-advice\/([a-z-]+)/g);
  assert.deepEqual([...new Set([...advice].map(m => m[1]))].sort(),
    ['algeria', 'british-indian-ocean-territory', 'egypt', 'gibraltar', 'libya', 'morocco', 'saudi-arabia', 'somalia', 'spain', 'sudan', 'tunisia', 'yemen']);
  assert.doesNotMatch(html, /<!-- (map|route|uk|weather|countries|spot|safety|footer) -->/);
  assert.doesNotMatch(html, /cloud figures are unavailable/);
  assert.match(archive, /<title>[^<]*12 August 2026/);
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
    const said = townOnFront(html, name);
    assert.match(said, new RegExp(`(?<![\\d:])${peak}(?![\\d:])`), said);
    // The almanac face gives the share of the Sun's width instead of its area.
    const p = findPlace(name);
    const { sun, moon, separation } = at(p.lat, p.lng).peak;
    const magnitude = ((sun.angularRadius + moon.angularRadius - separation) / (2 * sun.angularRadius)).toFixed(3);
    assert.ok(new RegExp(`(?<!\\d)${pct}%`).test(said) || said.includes(magnitude), said);
  }
});

const rows = JSON.parse(readFileSync('src/limits.json', 'utf8'));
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
    assert.equal(c.totalSeconds > 0 && !c.edge, inside, p.name);
  }
  assert.equal(at(findPlace('Tripoli').lat, findPlace('Tripoli').lng).edge, true);
  const html = readFileSync('dist/index.html', 'utf8');
  for (const p of route) {
    const said = townOnFront(html, p.name);
    const c = at(p.lat, p.lng);
    // A length of totality is the promise, in every face's words for it.
    assert.equal(/\d ?m(in)? \d+ ?s/.test(said), c.totalSeconds > 0 && !c.edge, said);
    assert.equal(/\bedge\b|too close to call|no promise/i.test(said), c.edge, said);
  }
  assert.doesNotMatch(townOnFront(html, 'Tripoli').replace('may miss totality', ''), /total|goes dark|dark at/i);
});

test('the front page never speaks for the Foreign Office outside its dated fact', () => {
  const html = readFileSync('dist/index.html', 'utf8');

  for (const name of ['Tripoli', 'Benghazi', 'Jeddah', 'Mecca', 'Sana’a', 'Tarifa']) assert.doesNotMatch(townOnFront(html, name), /travel|advice|advise/i);
  assert.doesNotMatch(withoutAdviceFacts(html), /Essential travel|Do not travel|avoid all travel|against (all travel|going)/i);
  const section = html.split('id="travel"')[1].split('</section>')[0];
  assert.ok(section.includes(`We read each one on ${day(ADVICE_READ)}`));
  assert.equal(section.match(/href="https:\/\/www\.gov\.uk\/foreign-travel-advice\/[a-z-]+"/g).length, 12);
  assert.ok(html.includes(`data-source="https://www.gov.uk/foreign-travel-advice" data-read="${ADVICE_READ}" data-lasts="31"`));
});

test('first contact times quoted in the booking steps are the computed ones', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const first = name => {
    const p = findPlace(name);
    return sky.formatTime(at(p.lat, p.lng).partialBegin.time, p.zone);
  };
  assert.ok(html.includes(`at about ${first('Tarifa')} in Tarifa and at about ${first('Luxor')} in Luxor`));
});

test('a page view carries the host and page, never the spot in the address', () => {
  const source = readFileSync('src/analytics.ts', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  assert.match(source, /\$host: location\.hostname/);
  assert.doesNotMatch(source, /location\.(href|hash)/);
  assert.doesNotMatch(readFileSync('dist/index.html', 'utf8'), /["'/]a\.js\b/);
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

test('no spot beyond NASA’s limits is promised totality, however long our sums make it', () => {
  // The reviewer's pin: 72 seconds by our sums, half a kilometre outside NASA's limit.
  const c = at(24.27, 32.867);
  assert.ok(c.totalSeconds > 60);
  assert.equal(c.edge, true);
  assert.doesNotMatch(sky.coverage(c.peakObscuration), /100/);
  assert.equal(at(25.6872, 32.6396).edge, false);

  // NASA's own points: on the line and 2 km inside are edge, 5 km inside is total.
  for (const [side, inward] of [['north', -1], ['south', 1]]) {
    for (const row of rows.slice(6, -6).filter((_, i) => i % 6 === 0)) {
      const [lat, lng] = row[side];
      const seen = km => at(lat + inward * km / 111.2, lng);
      const label = `${side} ${row.ut}`;
      assert.equal(seen(0).edge || seen(0).totalSeconds === 0, true, label);
      assert.equal(seen(2).edge, true, label);
      assert.equal(seen(6).edge, false, label);
      assert.ok(seen(6).totalSeconds > 0, label);
      assert.equal(seen(-2).edge, true, label);
    }
  }
});

test('limits between NASA’s two-minute points are good to a few hundred metres', () => {
  const half = rows.filter((_, i) => i % 2 === 0);
  for (let i = 9; i < rows.length - 11; i += 2) {
    for (const side of ['north', 'south']) close(sky.kmInside(half, ...rows[i][side]), 0, 0.3);
  }
  assert.equal(sky.kmInside(rows, 28.5, -43), null);
});

test('clocks follow the real border, not a grid', () => {
  for (const [name, lat, lng, zone] of [
    ['Playa Ribera, Ceuta', 35.88708, -5.31547, 'Africa/Ceuta'],
    ['Fnideq', 35.849, -5.357, 'Africa/Casablanca'],
    ['Melilla', 35.2923, -2.9381, 'Africa/Ceuta'],
    ['Nador', 35.1688, -2.9335, 'Africa/Casablanca'],
    ['Oujda', 34.6814, -1.9086, 'Africa/Casablanca'],
    ['Siwa', 29.2032, 25.5195, 'Africa/Cairo'],
    ['El Salloum', 31.555, 25.16, 'Africa/Cairo'],
    ['Hala’ib', 22.222, 36.648, 'Africa/Cairo'],
    ['Bosaso', 11.2842, 49.1816, 'Africa/Mogadishu'],
    ['Lampedusa', 35.5025, 12.609, 'Europe/Rome'],
    ['London', 51.5074, -0.1278, 'Europe/London'],
    ['Singapore', 1.284, 103.851, 'Asia/Singapore'],
  ]) assert.equal(zoneAt(lat, lng), zone, name);
  for (const p of [...route, ...uk]) assert.equal(zoneAt(p.lat, p.lng), p.zone, p.name);

  const c = at(35.88708, -5.31547);
  assert.equal(sky.formatTime(c.totalBegin.time, zoneAt(35.88708, -5.31547)), '10:45');
});

test('a pin beside a border is told about the other clock', () => {
  const noon = new Date('2027-08-02T10:00Z');
  assert.equal(otherClock(35.8715, -5.3435, noon), 'Africa/Casablanca');
  assert.equal(otherClock(35.262, -2.933, noon), 'Africa/Ceuta');
  // Spain and Gibraltar keep the same time, so there is nothing to say.
  assert.equal(otherClock(36.155, -5.347, noon), undefined);
  assert.equal(otherClock(25.6872, 32.6396, noon), undefined);
});

test('nothing below the horizon is offered as something to see', async () => {
  const { statusAt } = await import('../src/countdown.ts');
  // Sunset in Singapore is 19:16 that day. The true maximum is 19:37.
  const c = at(1.284, 103.851);
  assert.equal(c.peakAt, 'sunset');
  assert.equal(sky.peakTime(c, 'Asia/Singapore'), '19:16');
  close(100 * c.peakObscuration, 24.7, 0.5);
  close(+c.partialEnd.time, +c.peak.time, 1000);
  assert.match(statusAt(new Date('2027-08-01'), c, [c.peak], 'Asia/Singapore').detail, /most covered at sunset, 19:16/);
  assert.doesNotMatch(statusAt(c.partialBegin.time, c, [c.peak], 'Asia/Singapore').detail, /19:37/);

  const dawn = at(25, -55);
  assert.equal(dawn.peakAt, 'sunrise');
  close(+dawn.partialBegin.time, +dawn.peak.time, 1000);
  assert.match(statusAt(new Date('2027-08-01'), dawn, [dawn.peak], 'UTC').detail, /already past its deepest/);

  for (let lng = -60; lng <= 110; lng += 10) for (let lat = -40; lat <= 60; lat += 10) {
    const seen = at(lat, lng);
    if (!seen) continue;
    for (const f of [seen.partialBegin, seen.totalBegin, seen.peak, seen.totalEnd, seen.partialEnd]) {
      assert.ok(!f || f.sun.altitude > -0.3, `${lat}, ${lng}`);
    }
  }
  // Where the Sun stays up nothing is cut.
  const tarifa = at(36.0143, -5.6044);
  assert.deepEqual([tarifa.sunrise, tarifa.sunset, tarifa.peakAt], [false, false, null]);
});

test('visitors are warned before they search and before they share', () => {
  for (const file of ['dist/index.html', 'dist/2026/index.html']) {
    const html = readFileSync(file, 'utf8');
    assert.match(html, /aria-describedby="search-privacy"/);
    assert.match(html, /id="search-privacy">[^<]*OpenStreetMap[^<]*house number[^<]*exact spot/);
    assert.match(html, /aria-describedby="share-privacy"/);
    assert.match(html, /id="share-privacy">[^<]*exact spot/);
  }
});

test('the route and the travel links name Somalia and Sudan', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  assert.match(html, /The path crosses [^.]*Sudan[^.]*Somalia/);
  for (const country of ['somalia', 'sudan']) assert.match(html, new RegExp(`href="https://www.gov.uk/foreign-travel-advice/${country}"`));
});

test('the five pictures stay in daylight and in clock order, even near sunrise or sunset', async () => {
  const { answerFrom, plainAnswer } = await import('../site/answer.ts');
  for (const [lat, lng] of [
    [1.3521, 103.8198], [0, 103], [4, 103], [6, 103], [10, 103], [12, 103],
    [22, -55], [25, -55], [34, -55], [35, -50], [30, -43],
  ]) {
    const observer = sky.observerAt(lat, lng, 0);
    const c = sky.circumstances(observer);
    const zone = zoneAt(lat, lng);
    const a = answerFrom(c, zone, 'this spot', sky.timeline(c, observer));

    assert.ok(c.sunrise || c.sunset);
    const times = a.steps.map(s => s.clock);
    assert.equal(times.length, 5);
    assert.deepEqual(times, [...times].sort(), `${lat}, ${lng}: ${times.join(', ')}`);
    assert.equal(times[0], a.first.clock.slice(0, 5));
    assert.equal(times.at(-1), a.last.clock.slice(0, 5));
    if (!a.cut) continue;
    const best = a.cut === 'sunrise' ? a.steps[0] : a.steps.at(-1);
    assert.equal(best.clock, a.maxClock);
    assert.equal(best.fraction, a.fraction);
    assert.match(plainAnswer(a), new RegExp(`most covered at ${a.cut}`, 'i'));
  }
});
