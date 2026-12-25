/** Our times against NASA's, worked out separately in nasa.mjs, off the centre line as well as on it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nasa } from './nasa.mjs';
import { answerFrom, longLength } from '../site/answer.ts';
import { destination } from '../src/horizon.ts';
import { circumstances, kmInside, observerAt } from '../src/eclipse.ts';
import { findPlace, places } from '../src/places.ts';

const limits = JSON.parse(readFileSync('src/limits.json', 'utf8'));
const ours = (lat, lng) => circumstances(observerAt(lat, lng, 0));
const apart = (a, b) => Math.abs(+a.time - +b) / 1000;

test('the second opinion gives NASA’s own figures for greatest eclipse', () => {
  const g = nasa(25 + 30.3 / 60, 33 + 11 / 60);

  assert.ok(Math.abs(+g.peak - Date.parse('2027-08-02T10:06:37.7Z')) < 1000);
  assert.ok(Math.abs(g.seconds - 382.6) < 0.5, String(g.seconds));
});

test('every town: contacts within the margin we state, same answer, share covered within 0.2%', () => {
  for (const p of places) {
    const [c, n] = [ours(p.lat, p.lng), nasa(p.lat, p.lng)];

    assert.ok(apart(c.partialBegin, n.first) <= c.margin && apart(c.partialEnd, n.last) <= c.margin, p.name);
    assert.ok(Math.abs(c.peakObscuration - n.covered) < 0.002, p.name);
    assert.equal(c.totalSeconds > 0 && !c.edge, n.seconds > 0, p.name);
    if (c.edge || !c.totalBegin) continue;
    assert.ok(apart(c.totalBegin, n.second) <= c.margin && apart(c.totalEnd, n.third) <= c.margin, p.name);
    assert.ok(c.totalSeconds - n.seconds <= c.tooLong && n.seconds - c.totalSeconds <= 10, p.name);
  }
});

test('the figures How we check gives for Sana’a and Luxor', () => {
  const [sanaa, luxor] = ['Sana’a', 'Luxor'].map(findPlace).map(p => ({ c: ours(p.lat, p.lng), n: nasa(p.lat, p.lng) }));

  assert.equal(Math.round(apart(sanaa.c.totalBegin, sanaa.n.second)), 13);
  assert.ok(Math.abs(sanaa.c.totalSeconds - sanaa.n.seconds - 16) < 1);
  assert.equal(sanaa.c.margin, 30);
  assert.ok(luxor.c.totalSeconds - luxor.n.seconds <= 5);
  assert.equal(luxor.c.margin, 15);
});

test('one distance decides the margin, with totality or without', () => {
  for (const p of places) {
    const inside = kmInside(limits, p.lat, p.lng);
    assert.equal(ours(p.lat, p.lng).margin, inside !== null && Math.abs(inside) < 50 ? 30 : 15, p.name);
  }
  assert.deepEqual(['Granada', 'Constantine', 'Málaga', 'London'].map(findPlace).map(p => ours(p.lat, p.lng).margin), [30, 30, 30, 15]);
  assert.deepEqual(['Sana’a', 'Málaga', 'Luxor', 'Granada'].map(findPlace).map(p => ours(p.lat, p.lng).tooLong), [35, 10, 10, 0]);
});

test('hundreds of spots across the path stay within the margin, up to the edge on both sides', () => {
  const worst = { 15: 0, 30: 0, length: 0, middle: 0 };
  let count = 0;

  for (const row of limits.slice(3, -3)) {
    for (const [side, inward] of [['north', -1], ['south', 1]]) {
      for (const km of [3.5, 5, 10, 20, 35, 60, 90, 120]) {
        const [lat, lng] = [row[side][0] + (inward * km) / 111.2, row[side][1]];
        const c = ours(lat, lng);
        if (!c?.totalSeconds || c.edge || c.peak.sun.altitude < 5) continue;
        const n = nasa(lat, lng);
        const off = Math.max(apart(c.totalBegin, n.second), apart(c.totalEnd, n.third));
        // The planner reserves the other 1.5 seconds for rounding and uncertainty in the location.
        const difference = c.totalSeconds - n.seconds;
        assert.ok(difference <= c.tooLong - 1.5 && -difference <= 8.5, `${lat}, ${lng}: ${difference.toFixed(1)} s`);
        assert.ok(n.seconds > 0, `${lat}, ${lng}: we promise totality and NASA gives none`);
        assert.ok(off <= c.margin, `${lat}, ${lng}, ${kmInside(limits, lat, lng).toFixed(1)} km inside: ${off.toFixed(1)} s`);
        worst[c.margin] = Math.max(worst[c.margin], off);
        worst[c.margin === 15 ? 'middle' : 'length'] = Math.max(worst[c.margin === 15 ? 'middle' : 'length'], c.totalSeconds - n.seconds);
        count++;
      }
    }
  }

  assert.ok(count > 500, String(count));
  // What How we check tells visitors: up to 10 and 22 seconds, and totality up to 33 seconds longer.
  assert.ok(worst[15] <= 10.5 && worst[30] <= 22.5 && worst.length <= 33.5, JSON.stringify(worst));
});

test('within 3 km of a limit on either side nothing is decided', () => {
  // The reviewer's pin, 0.8 km outside the northern limit near Málaga.
  assert.equal(ours(36.81, -4.42).edge, true);
  for (const row of limits.slice(6, -6).filter((_, i) => i % 8 === 0)) {
    for (const [side, inward] of [['north', -1], ['south', 1]]) {
      const [lat, lng] = row[side];
      for (const km of [-2, -0.5, 0.5, 2]) assert.equal(ours(lat + (inward * km) / 111.2, lng).edge, true, `${side} ${row.ut} ${km}`);
      assert.equal(ours(lat - (inward * 60) / 111.2, lng).edge, false);
    }
  }
});

test('a 12 km circle spans both sides of the pin and follows the slant of the path', () => {
  const at = (lat, radius) => circumstances(observerAt(lat, 32.65, 0), undefined, radius);
  const rough = at(27.1, 12000);

  assert.ok(rough.totalRange);
  const { shortest, longest } = rough.totalRange;
  assert.ok(shortest < ours(27.2, 32.65).totalSeconds);
  assert.ok(longest > ours(27, 32.65).totalSeconds);
  // The extremes are roughly north-east and south-west, beyond the north and south readings.
  assert.ok(shortest < 110 && longest > 240);
  assert.equal(at(27.1, 100).totalRange, null);
  const crossing = at(27.2, 12000);
  assert.ok(crossing.edge);
  assert.equal(crossing.totalRange, null);
});

// Check the words shown to visitors against a finer sweep than the planner uses.
for (const [lat, lng, radius, low, high] of [
  [25.83, 30.955, 25000, 60, 330],   // Southern limit, short totality on the rim.
  [33.528, 11.783, 25000, 90, 330],  // Shortest between two sampled bearings.
  [36.346, -10.922, 1000, 90, 150],  // Northern limit, NASA gives a longer maximum.
  [26.628, 32.408, 25000, 270, 390],
  [31.464, 20.146, 2108, 300, 360], // Location and model errors together exceed 10 seconds.
]) {
  test(`the stated range covers NASA’s durations around ${lat}, ${lng}`, () => {
    const c = circumstances(observerAt(lat, lng, 0), undefined, radius);
    const answer = answerFrom(c, 'UTC', 'this spot');

    assert.equal(answer.length, `between ${longLength(low)} and ${longLength(high)}, depending on where you stand`);
    for (let bearing = 0; bearing < 360; bearing += 5) {
      const point = destination(lat, lng, bearing, radius);
      const { seconds } = nasa(point.lat, point.lng);
      assert.ok(low <= seconds && seconds <= high, `${bearing}°: ${seconds} s`);
    }
  });
}

for (const lat of [27.24, 24.47, 25.7]) {
  test(`no duration jump at a kilometre of uncertainty at ${lat}`, () => {
    const lengths = [];
    for (const radius of [999, 1001]) {
      const c = circumstances(observerAt(lat, 32.65, 0), undefined, radius);
      assert.equal(c.edge, false);
      lengths.push(answerFrom(c, 'UTC', 'this spot').length);
      const low = c.totalRange?.shortest ?? Math.round(c.totalSeconds) - c.tooLong;
      const high = c.totalRange?.longest ?? Math.round(c.totalSeconds) + 10;
      for (let bearing = 0; bearing < 360; bearing += 5) {
        const point = destination(lat, 32.65, bearing, radius);
        const { seconds } = nasa(point.lat, point.lng);
        assert.ok(low <= seconds && seconds <= high, `${radius} m at ${bearing}°: ${seconds} outside ${low}–${high}`);
      }
    }
    assert.equal(lengths[0], lengths[1]);
  });
}

test('a steady duration can still put the start or end outside the clock allowance', () => {
  for (const [lat, lng, radius] of [
    [25.6872, 32.6396, 15000], [25.6872, 32.6396, 10000],
    [25.5, 33.2, 25000], [34.7406, 10.7603, 10000],
  ]) {
    const c = circumstances(observerAt(lat, lng, 0), undefined, radius);
    let worst = 0;
    for (let bearing = 0; bearing < 360; bearing += 5) {
      const point = destination(lat, lng, bearing, radius);
      const n = nasa(point.lat, point.lng);
      worst = Math.max(worst, apart(c.totalBegin, n.second), apart(c.totalEnd, n.third));
    }

    assert.ok(worst > c.margin, 'the circle exceeds the allowance for one spot');
    assert.ok(c.totalRange, `${lat} at ${radius} m: contacts up to ${worst} s away`);
  }
});
