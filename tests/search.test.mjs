/** The built planner, searched the way people search: ambiguous names, wrong names, and services that fail or hang. */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asked, clock, openPage, services, silence } from './page.mjs';
import { visible } from './read.mjs';

const usual = { ...services };
const page = await openPage();
// The working draft has no answer of its own beside the planner's.
const plain = /Will I see the eclipse\?<\/h1>/.test(readFileSync('dist/index.html', 'utf8'));
const hits = (...rows) => () => new Response(JSON.stringify(rows.map(([lat, lon, display_name, importance = 0.5]) => ({ lat: String(lat), lon: String(lon), display_name, importance }))));
const done = () => page.until(() => /No buildings mapped/.test(page.report()), 'a finished report');
/** All the page says about a place, in the face's words and the planner's. */
const said = () => visible(page.answer() + page.report());

beforeEach(() => {
  Object.assign(services, usual);
  clock.haste = 1;
  asked.length = 0;
});

async function tarifa() {
  await page.search('Tarifa');
  await done();
  assert.match(said(), /Total for about 4 min 41 s/);
}
function nothingShown() {
  assert.equal(page.answer(), '');
  assert.equal(page.report(), '');
  assert.equal(page.panels(), false);
  assert.doesNotMatch(page.address(), /lat=/);
  assert.doesNotMatch(page.picture(), /Tarifa at|drawn for/);
}

test('one of our towns is answered with its country and without the address service', async () => {
  await page.search('luxor');
  await done();

  assert.match(said(), /Luxor, Egypt/);
  assert.match(said(), /Total for about 6 min 25 s from about 13:01:55 EEST/);
  assert.ok(!asked.some(url => url.includes('nominatim')));
});

test('a name in a link is never used: the name comes from the coordinates', async () => {
  for (const hash of ['#lat=25.6872&lng=32.6396&at=London', '#lat=25.6872&lng=32.6396&at=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E']) {
    page.open(hash);
    await done();

    assert.match(said(), /Luxor, Egypt/);
    assert.doesNotMatch(page.answer() + page.report() + page.picture(), /London|<img|onerror/);
    assert.doesNotMatch(page.address(), /[#&]at=/);
  }
});

test('a spot that is none of our towns is called by its coordinates', async () => {
  page.open('#lat=25.7&lng=32.65&at=Luxor');
  await done();

  assert.match(said(), /25\.7000, 32\.6500/);
  assert.doesNotMatch(said(), /Luxor/);
});

test('a link with a blank or broken coordinate opens nothing', async () => {
  await tarifa();
  const before = page.report();
  for (const hash of ['#lat=&lng=', '#lat=25&lng=', '#lat=0x10&lng=5', '#lat=1e1&lng=5', '#lat=95&lng=5', '#safety']) {
    page.open(hash);
    assert.equal(page.report(), before, hash);
  }
});

test('a name from the address service is shown as text, never as markup', async () => {
  services['nominatim.openstreetmap.org'] = hits([25.7, 32.65, '<img src=x onerror="alert(1)">, Egypt']);

  await page.search('trick');
  await done();

  assert.doesNotMatch(page.answer() + page.report() + page.picture(), /<img/);
  assert.match(page.report(), /&lt;img/);
});

test('Granada asks which one before it answers', async () => {
  await tarifa();

  await page.search('Granada');

  nothingShown();
  assert.match(page.hint(), /more than one Granada\. Which one/);
  assert.deepEqual(page.choices(), ['Granada, Spain', 'Granada, Nicaragua', 'Another Granada']);
  assert.ok(!asked.some(url => url.includes('nominatim')));

  await page.choose(0);
  await done();
  assert.match(said(), /Granada, Spain/);
  assert.match(said(), /Partial: 99\.2%/);
  assert.deepEqual(page.choices(), []);

  await page.search('Granada');
  await page.choose(1);
  assert.match(visible(page.report()), /Granada, Nicaragua No solar eclipse is visible here/);
  assert.doesNotMatch(said(), /Spain|99\.2/);
});

test('a name several places share is asked about, and places far down the ranking stay one tap away', async () => {
  services['nominatim.openstreetmap.org'] = hits(
    [39.8, -89.64, 'Springfield, Sangamon County, Illinois, United States', 0.6], [39.81, -89.65, 'Springfield, Illinois, United States', 0.5],
    [37.2, -93.29, 'Springfield, Greene County, Missouri, United States', 0.58]);
  await page.search('Springfield');
  assert.deepEqual(page.choices(), ['Springfield, Illinois, United States', 'Springfield, Missouri, United States']);
  nothingShown();

  services['nominatim.openstreetmap.org'] = hits([48.85, 2.35, 'Paris, France', 0.9], [33.66, -95.56, 'Paris, Lamar County, Texas, United States', 0.5]);
  await page.search('Paris');
  await done();
  assert.match(said(), /Paris, France/);
  assert.match(page.choices()[0], /another/);
  await page.choose(0);
  nothingShown();
  assert.deepEqual(page.choices(), ['Paris, France', 'Paris, United States']);
});

test('London is answered as London, UK, with a way to the others', async () => {
  services['nominatim.openstreetmap.org'] = hits([51.49, -0.14, 'Greater London, England, United Kingdom', 0.89], [42.98, -81.24, 'London, Ontario, Canada', 0.61]);
  await page.search('London');
  await done();
  assert.match(said(), /London, UK/);
  assert.match(said(), /Eclipse glasses stay on the whole time here/);

  await page.choose(0);
  await page.until(() => page.choices().length === 2, 'the other Londons');
  nothingShown();
  assert.deepEqual(page.choices(), ['Greater London, United Kingdom', 'London, Canada']);
});

test('an empty search, an unknown name and a refusal each say so and show no old answer', async () => {
  await tarifa();
  await page.search('   ');
  nothingShown();
  assert.match(page.hint(), /Type a town/);

  await tarifa();
  await page.search('asdfqwer');
  nothingShown();
  assert.match(page.hint(), /No match found/);

  for (const broken of [() => new Response('busy', { status: 503 }), () => { throw new TypeError('offline'); }, () => new Response('<html>')]) {
    services['nominatim.openstreetmap.org'] = broken;
    await tarifa();
    await page.search('Reykjavik');
    nothingShown();
    assert.match(page.hint(), /address service didn’t answer/);
  }
});

test('an address service that never answers is given up on, with a sentence', async () => {
  await tarifa();
  services['nominatim.openstreetmap.org'] = silence;
  clock.haste = 100;

  const search = page.search('Reykjavik');
  nothingShown();
  assert.match(page.hint(), /Looking that up/);
  await search;

  nothingShown();
  assert.match(page.hint(), /address service didn’t answer/);
});

test('without height data the page says it could not check, sends nobody away and still gives the forecast', async () => {
  for (const broken of [silence, () => new Response('', { status: 500 })]) {
    services['s3.amazonaws.com'] = broken;
    clock.haste = 100;
    // Far from every spot above, so no tile is left over from them.
    page.open(broken === silence ? '#lat=31.2&lng=29.9' : '#lat=21.0&lng=41.5');
    await page.until(() => /couldn’t check the hills/.test(page.report()) && /Cloud forecast/.test(page.report()), 'the honest sentence');

    assert.match(said(), /That is not a no/);
    assert.doesNotMatch(said(), /not from here|need to travel|Hidden/);
    assert.match(page.report(), /<td>40%<\/td>/);

    await page.findBest();
    assert.match(page.hint(), /couldn’t check the hills around here.*not a no/);
    assert.doesNotMatch(page.hint(), /travel|further|Nowhere/);

    // The service comes back, and "Try again" really asks again.
    Object.assign(services, usual);
    await page.press('#report', { retry: '' });
    await done();
    assert.match(page.report(), /Clear at maximum|Maybe/);
  }
});

test('with part of the height data the scan speaks only for that part', async () => {
  let n = 0;
  services['s3.amazonaws.com'] = () => new Response('tile', { status: n++ % 2 ? 500 : 200 });
  page.open('#lat=31.6&lng=25.1');
  await page.until(() => /check the hills|No buildings/.test(page.report()), 'a report');
  await page.findBest();

  assert.match(page.hint(), /we could check|not a no/);
  assert.doesNotMatch(page.hint(), /of the 8 km around you has/);
});

test('a forecast that fails is said to have failed, and the hills are still checked', async () => {
  for (const broken of [silence, () => new Response('', { status: 500 })]) {
    services['api.open-meteo.com'] = broken;
    clock.haste = 100;
    await page.search('Tarifa');
    await page.until(() => /forecast service didn’t answer/.test(page.report()) && /No buildings mapped/.test(page.report()), 'both');
    assert.match(page.report(), /Clear at maximum/);
  }
});

test('building services that hang are given up on too', async () => {
  services['overpass-api.de'] = services['overpass.kumi.systems'] = silence;
  clock.haste = 200;
  page.open('#lat=36.9&lng=-3.1');
  await page.until(() => /Couldn't load building data/.test(page.report()), 'the note');
  assert.match(page.report(), /data-retry/);
});

test('what stands in front of you at one place does not follow you to the next', async () => {
  await tarifa();
  await page.obstruct(30, 3);
  assert.match(page.report(), /not from here/);
  assert.match(page.address(), /nh=30&nd=3/);

  await page.search('Málaga');
  await done();
  assert.match(page.report(), /Clear at maximum/);
  assert.doesNotMatch(page.address(), /nh=/);

  // Only a link that says so brings an obstruction along, and only for its own spot.
  page.open('#lat=36.0143&lng=-5.6044&nh=30&nd=3');
  await done();
  assert.match(page.report(), /not from here/);
  page.open('#lat=36.0143&lng=-5.6044');
  await done();
  assert.match(page.report(), /Clear at maximum/);
  page.open('#lat=36.0143&lng=-5.6044&nh=99&nd=0.1');
  await done();
  assert.match(page.address(), /nh=30&nd=3$/);
});

test('the rule about eyes stands beside a total answer, and the stricter one beside any other', async () => {
  await tarifa();
  const rule = /stay on through every partial phase\. Only inside the path, and only while the bright Sun is completely covered, may they come off\. Put them back on the moment light returns\. Never decide by a colander, a clock or this page/;
  assert.match(visible(page.report()), rule);
  assert.match(page.report(), /href="https:\/\/science\.nasa\.gov\/eclipses\/safety\/"/);
  assert.match(visible(page.report()), /allow 15 seconds either way/);
  if (!plain) assert.match(visible(page.answer()), rule);
  assert.doesNotMatch(said(), /look up|and look\b/i);

  await page.search('Tripoli');
  await page.choose(0);
  await done();
  assert.match(said(), /stay on the whole time here/);
  assert.doesNotMatch(said(), /may they come off/);
  if (!plain) // These tests run on 1 August 2027, when the reading of December is far too old to repeat.
    assert.match(visible(page.answer()), /^There was a Foreign Office warning here when we last looked\. Read its page for Libya/);
});
