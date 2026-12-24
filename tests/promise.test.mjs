import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as sky from '../src/eclipse.ts';
import { openPage } from './page.mjs';
import { visible } from './read.mjs';

const page = await openPage();
/** Pixels of Sun left showing beside the Moon. None or less is full cover. */
const rim = ({ sun, moon }) => Math.hypot(moon.x - sun.x, moon.y - sun.y) + sun.r - moon.r;

const edges = [
  ['the reviewer’s pin, 440 m outside the southern limit', 34.373, 3.812],
  ['Tripoli, 2 km outside', 32.8872, 13.1913],
  ['1 km inside the northern limit', 33.893, 18.312],
  ['3.5 km outside, all but covered', 34.345, 3.812],
  ['at sea where the path ends at sunset', -13.5, 91],
];

test('a pin outside the limits with the maximum hidden is not promised 100%', async () => {
  await page.go(34.373, 3.812);
  await page.obstruct(5, 3);

  assert.match(page.report(), /you may miss totality/);
  assert.match(page.report(), /You may still see up to >99\.9% covered/);
  assert.doesNotMatch(page.report(), /100/);
});

for (const [name, lat, lng] of edges) {
  test('no text or picture gives full cover: ' + name, async () => {
    page.texts();
    page.discs();
    await page.obstruct(0, 20);
    await page.go(lat, lng);
    const verdicts = new Set();

    // Everything from an open view to a wall, so each sentence gets its turn.
    for (const [height, distance] of [[0, 20], [2, 8], [3, 3], [4, 3], [4.5, 3], [5, 3], [5.5, 3], [6, 3], [7, 3], [8, 3], [12, 3], [30, 3]]) {
      await page.obstruct(height, distance);
      verdicts.add(page.report().match(/class="big">([^<]*)/)[1]);
      assert.equal(page.report().includes('NASA’s limits'), sky.circumstances(sky.observerAt(lat, lng, 0)).edge);
    }
    await page.obstruct(0, 20);
    for (const zoom of [2, 36, 60]) {
      await page.slide('#zoom', zoom);
      for (let i = 0; i <= page.steps(); i++) await page.slide('#time', i);
    }
    await page.slide('#zoom', 36);
    for (let t = Date.parse('2027-08-02T07:00Z'); t < Date.parse('2027-08-02T12:30Z'); t += 20_000) page.status(new Date(t));
    page.status('2027-08-01T12:00Z');
    await page.saveVideo();
    await page.share();
    await page.findBest();

    const texts = page.texts();
    const discs = page.discs();
    assert.ok(verdicts.size >= 2, [...verdicts].join());
    for (const said of [/covered$/, /Happening now/, /It’s over/, /Will I see the eclipse/, /Video saved/, /\.webm$/]) {
      assert.ok(texts.some(text => said.test(text)), String(said));
    }
    assert.ok(texts.some(text => text.includes('>99.9%')), 'the deepest moment was reached');
    // Read as a visitor reads it: the coordinates inside a drawing promise nothing.
    // 100° is a compass bearing, and the scan button counts its own progress up to 100%.
    const full = texts.map(visible).filter(text => !text.startsWith('Scanning…')).flatMap(text => text.match(/.{0,40}100(?![.\d]*°).{0,20}/g) ?? []);
    assert.deepEqual([...new Set(full)], []);
    // The face's own picture keeps its rim of Sun too, wherever it draws one.
    assert.ok(!texts.some(text => /class="(shadow|punched|street)[^"]*(is-dark|is-night)/.test(text)));
    assert.ok(discs.length > 500);
    assert.ok(Math.min(...discs.map(rim)) > 0.99, 'a rim of Sun stays in the picture');
  });
}

test('well inside the path the page still says and shows full cover', async () => {
  await page.obstruct(0, 20);
  await page.go(25.6872, 32.6396);
  page.texts();
  page.discs();

  for (let i = 0; i <= page.steps(); i++) await page.slide('#time', i);

  assert.ok(page.texts().some(text => text.includes('100.0% covered')));
  assert.ok(Math.min(...page.discs().map(rim)) < 0);
});

test('every frame that leaves the sums is capped, in one place', () => {
  for (const [name, lat, lng] of edges) {
    const observer = sky.observerAt(lat, lng, 0);
    const c = sky.circumstances(observer);
    const frames = [c.partialBegin, c.totalBegin, c.peak, c.totalEnd, c.partialEnd, ...sky.timeline(c, observer, 2000)];
    assert.ok(Math.max(c.peakObscuration, ...frames.map(f => f?.obscuration ?? 0)) < 1, name);
  }
  assert.equal(sky.frameAt, undefined);
  assert.equal(sky.roughCoverage(0.9999), 'over 99%');
  // Nobody else turns a share of the Sun into words.
  for (const file of ['main', 'countdown', 'timetable', 'skyview', 'pathmap']) {
    const source = readFileSync(`src/${file}.ts`, 'utf8');
    assert.doesNotMatch(source, /[oO]bscuration[^\n]*(toFixed|\* 100)|Math\.round\([^\n]*[oO]bscuration/, file);
  }
});
