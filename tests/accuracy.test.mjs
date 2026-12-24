/** Our times against NASA's, worked out separately in nasa.mjs, off the centre line as well as on it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nasa } from './nasa.mjs';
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
        assert.ok(c.totalSeconds - n.seconds <= c.tooLong && n.seconds - c.totalSeconds <= 10, `${lat}, ${lng}: ${(c.totalSeconds - n.seconds).toFixed(1)} s, we allow ${c.tooLong}`);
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
