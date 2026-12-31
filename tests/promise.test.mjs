import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as sky from '../src/eclipse.ts';
import { openPage, services } from './page.mjs';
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

test('a visible rim outside the limits is not promised 100%', async () => {
  await page.go(34.373, 3.812);
  await page.obstruct(5, 3);

  assert.match(page.report(), /you may miss totality/);
  assert.match(page.report(), /Part of the Sun is in view at maximum/);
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
    for (const said of [/covered$/, /Happening now/, /It’s over/, /Solar eclipse on Monday 2 August 2027/, /Video saved/, /\.webm$/]) {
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

test('the skyline stays in the report while the link shares the eclipse', async t => {
  const shared = t.mock.method(navigator, 'share', async () => {});
  const words = 'Nothing in the way: no hill or building hides the Sun at maximum. Clouds are another matter.';
  await page.go(36.0143, -5.6044);
  t.mock.getter(location, 'href', () => 'https://planner.test/?example=private' + location.hash);
  await page.share();

  assert.ok(visible(page.report()).includes(words));
  assert.match(shared.mock.calls[0].arguments[0].text, /Total in Tarifa, Spain for about/);
  assert.doesNotMatch(shared.mock.calls[0].arguments[0].text, /Nothing in the way/);
  assert.equal(shared.mock.calls[0].arguments[0].url, 'https://planner.test/' + page.address());

  await page.obstruct(30, 3);
  await page.share();
  assert.doesNotMatch(shared.mock.calls[1].arguments[0].text ?? '', /Nothing in the way/);
});

const colander = readFileSync('dist/index.html', 'utf8').includes('<title>Bring a Colander');
test('the first answer offers its own local calendar and link, even away from a town', { skip: !colander }, async t => {
  const buttons = { append: t.mock.fn() };
  const face = document.querySelector('#face-answer');
  face.querySelector = selector => selector === '.answer-actions' ? buttons : null;
  t.after(() => { delete face.querySelector; });
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  for (const [lat, lng, zone] of [[36.0143, -5.6044, 'CEST'], [25.6872, 32.6396, 'EEST'], [51.5, -0.12, 'BST']]) {
    await page.go(lat, lng);
    const answer = page.answer();
    assert.match(answer, /class="answer-actions"/);
    assert.deepEqual(buttons.append.mock.calls.at(-1).arguments, [document.querySelector('#share'), document.querySelector('#share-privacy')]);
    assert.match(answer, /data-calendar/);
    await page.press('#face-answer', { calendar: '' });
    const blob = downloads.mock.calls.at(-1).arguments[0];
    assert.match(blob.type, /^text\/calendar/);
    const file = (await blob.text()).replace(/\r\n /g, '');
    const c = sky.circumstances(sky.observerAt(lat, lng, 0));
    const stamp = date => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
    assert.ok(file.includes('DTSTART:' + stamp(c.partialBegin.time)));
    assert.ok(file.includes('DTEND:' + stamp(c.partialEnd.time)));
    assert.match(file, /DTSTART:20270802T/);
    const time = visible(answer).match(new RegExp('([0-9:]+) ' + zone))[0];
    const title = c.totalBegin ? `Total eclipse, 2 August 2027, from about ${time}`
      : `Partial eclipse, 2 August 2027: ${visible(answer).match(/[0-9.]+% of the Sun covered/)[0].replace('of the Sun ', '')} at about ${time}`;
    assert.equal(file.match(/^SUMMARY:(.+)$/m)[1].replaceAll('\\,', ','), title);
    assert.match(file, /^DTSTAMP:20261231T000000Z$/m);
    assert.ok(file.includes('Eclipse glasses stay on'));
  }
  page.open('#lat=-40&lng=170');
  assert.match(page.answer(), /No eclipse/);
  assert.doesNotMatch(page.answer(), /data-calendar/);
});

test('calendar entries with the same town UID keep the same travel advice', { skip: !colander }, async t => {
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  const unfold = file => file.replace(/\r\n /g, '');
  const travel = file => file.split('\\n').find(line => line.startsWith('Before you travel'));

  for (const town of ['Tarifa', 'Luxor', 'London']) {
    const saved = unfold(readFileSync('dist/calendar/' + town.toLowerCase() + '.ics', 'utf8'));
    await page.search(town);
    await page.until(() => /Check your exact spot/.test(page.report()), 'the report');
    await page.press('#face-answer', { calendar: '' });
    const live = unfold(await downloads.mock.calls.at(-1).arguments[0].text());

    assert.ok(live.includes(saved.match(/^UID:.+$/m)[0]), town);
    assert.equal(Boolean(travel(saved)), town !== 'London', town);
    assert.equal(travel(live), travel(saved), town);
  }
});

test('a pin without a country page links to the list named in the explanation', { skip: !colander }, async () => {
  await page.go(48.85, 2.35);
  assert.match(page.answer(), /href="https:\/\/www.gov.uk\/foreign-travel-advice">Foreign Office travel advice</);
  assert.match(visible(readFileSync('dist/how-we-check.html', 'utf8')), /list of countries/);
});

const firstAnswer = () => visible(page.answer().match(/data-answer>([\s\S]*?)<\/p>/)[1]);
const savedDay = async downloads => {
  await page.press('#face-answer', { calendar: '' });
  return (await downloads.mock.calls.at(-1).arguments[0].text()).replace(/\r\n /g, '').replaceAll('\\,', ',');
};

for (const town of ['Luxor', 'Tarifa', 'London']) {
  test('sharing the first answer for ' + town, { skip: !colander }, async t => {
    const shared = t.mock.method(navigator, 'share', async () => {});
    const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
    await page.search(town);
    const answer = firstAnswer();
    const url = 'https://planner.test/places/' + town.toLowerCase() + '.html';

    await page.share();
    const data = shared.mock.calls[0].arguments[0];
    const file = await savedDay(downloads);

    assert.ok(data.text.includes(town === 'London' ? answer.replace('London.', 'London, UK.') : answer), data.text);
    assert.match(data.text, /2 August 2027/);
    assert.match(data.title, new RegExp(town));
    assert.equal(document.querySelector('#share').textContent, 'Share');
    assert.equal(data.url, url);
    assert.ok(file.match(/^DESCRIPTION:(.+)$/m)[1].includes(answer));
    assert.ok(file.includes('URL:' + url));
  });
}

test('copying a town link without a share menu', { skip: !colander }, async t => {
  const writeText = t.mock.fn();
  const phone = navigator;
  globalThis.navigator = { clipboard: { writeText } };
  t.after(() => { globalThis.navigator = phone; });
  await page.search('Luxor');

  assert.equal(document.querySelector('#share').textContent, 'Copy link');
  await page.share();
  assert.equal(writeText.mock.calls[0].arguments[0], 'https://planner.test/places/luxor.html');
});

test('a searched address stays out of the shared answer and calendar', { skip: !colander }, async t => {
  const shared = t.mock.method(navigator, 'share', async () => {});
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  t.mock.method(services, 'nominatim.openstreetmap.org', () => Response.json([
    { lat: '25.7', lon: '32.65', display_name: 'Example Cottage, Sample Town', type: 'house' },
  ]));
  await page.search('Example Cottage');
  await page.until(() => /Example Cottage/.test(page.answer()), 'the address');

  await page.share();
  const { title, text, url } = shared.mock.calls[0].arguments[0];
  const file = await savedDay(downloads);

  assert.match(text, /Total at this spot \(25.7000, 32.6500\) for about/);
  assert.equal(url, 'https://planner.test/' + page.address());
  assert.doesNotMatch(title + text + url + file, /Example Cottage|Sample Town/);
});

test('sharing an edge pin then a pin outside the eclipse', { skip: !colander }, async t => {
  const shared = t.mock.method(navigator, 'share', async () => {});
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  await page.go(34.373, 3.812);
  await page.share();
  const edge = shared.mock.calls[0].arguments[0];
  assert.ok(edge.text.includes(firstAnswer()));
  assert.match(edge.text, /may miss totality/);
  assert.equal(edge.url, 'https://planner.test/' + page.address());
  const file = await savedDay(downloads);
  assert.match(file, /^SUMMARY:Eclipse, 2 August 2027: you may miss totality$/m);
  assert.ok(file.match(/^DESCRIPTION:(.+)$/m)[1].includes(firstAnswer()));

  page.open('#lat=-12.0464&lng=-77.0428');
  await page.share();
  const outside = shared.mock.calls[1].arguments[0];
  assert.match(outside.text, /No eclipse.*-12.0464, -77.0428.*2 August 2027/);
  assert.equal(outside.url, 'https://planner.test/' + page.address());
  assert.doesNotMatch(page.answer(), /data-calendar/);
});

test('sharing a rough fix at town coordinates keeps the range and radius', { skip: !colander }, async t => {
  const shared = t.mock.method(navigator, 'share', async () => {});
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  page.open('#lat=25.6872&lng=32.6396&area=1&accuracy=12000');
  const answer = firstAnswer();
  assert.match(answer, /between .* and .*depending on where you stand/);
  const figure = page.answer().match(/class="figure">([\s\S]*?)<\/div>/)[1];
  assert.match(visible(figure), /between .* and .*depending on where you stand/);

  await page.share();
  const data = shared.mock.calls[0].arguments[0];
  const file = await savedDay(downloads);

  assert.ok(data.text.includes(answer));
  assert.match(data.url, /accuracy=12000/);
  assert.doesNotMatch(file, /^UID:eclipse-2027-luxor@/m);
  assert.match(file, /^SUMMARY:Total eclipse, 2 August 2027, from about 13:01 EEST$/m);
  assert.ok(file.match(/^DESCRIPTION:(.+)$/m)[1].includes(answer));
  for (const words of [data.text, file]) assert.match(words, /about 6 min 25 s at the centre/);
  assert.doesNotMatch(visible(figure), /6 min 25 s|6:25|6 minutes 25 seconds/);
});

test('a pin in Yemen keeps its travel advice in the calendar', { skip: !colander }, async t => {
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  page.open('#lat=15.36&lng=44.2');
  await page.until(() => /data-calendar/.test(page.answer()), 'the day button');

  const file = await savedDay(downloads);
  assert.match(file, /Foreign Office’s advice for Yemen: https:\/\/www.gov.uk\/foreign-travel-advice\/yemen/);
});

test('the first answer repeats each town’s own cloud record and source', { skip: !colander }, async t => {
  const { site } = await import('../site/model.ts');
  const front = readFileSync('dist/index.html', 'utf8');
  const records = new Map([...front.matchAll(/<div id="(sky-[\w-]+)" hidden>(.*?)<\/div>/g)]
    .map(([, id, innerHTML]) => [id, { innerHTML }]));
  t.mock.method(document, 'getElementById', id => records.get(id) ?? null);
  for (const p of site().all) {
    const own = readFileSync('dist/' + p.path, 'utf8');
    const record = own.match(/<p [^>]*>On 2 August the sky over .*?<\/p>/)?.[0];
    page.open('#lat=' + p.lat + '&lng=' + p.lng);
    assert.equal(Boolean(record), Boolean(p.clear), p.name);
    if (record) {
      assert.ok(page.answer().includes(record), p.name);
      assert.match(page.answer(), /href="#path">Compare towns/);
    }
  }

  records.clear();
  await page.town('Luxor');
  assert.doesNotMatch(page.answer(), /sky over|cloud record/);
});
