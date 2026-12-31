/** The built planner, searched the way people search: ambiguous names, wrong names, and services that fail or hang. */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asked, clock, locations, openPage, services, silence } from './page.mjs';
import { ADVICE_READ } from '../site/facts.ts';
import { site } from '../site/model.ts';
import { countryAt } from '../src/zones.ts';
import { findPlace, places } from '../src/places.ts';
import { circumstances, duration, observerAt } from '../src/eclipse.ts';
import { destination } from '../src/horizon.ts';
import { visible } from './read.mjs';

const usual = { ...services };
const unfold = file => file.replace(/\r\n /g, '').replaceAll('\\,', ',');
const page = await openPage();
// The working draft has no answer of its own beside the planner's.
const plain = /Will I see the eclipse\?<\/h1>/.test(readFileSync('dist/index.html', 'utf8'));
const hits = (...rows) => () => new Response(JSON.stringify(rows.map(([lat, lon, display_name, importance = 0.5]) => ({ lat: String(lat), lon: String(lon), display_name, importance }))));
const done = () => page.until(() => /No buildings mapped|Check your exact spot|couldn’t check the hills or buildings/.test(page.report()), 'a finished report');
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

test('a link with a blank or broken coordinate clears the old answer and says the link is broken', async () => {
  for (const hash of ['#lat=&lng=91', '#lat=&lng=', '#lat=25&lng=', '#lng=5', '#lat=0x10&lng=5', '#lat=1e1&lng=5', '#lat=95&lng=5']) {
    await tarifa();
    page.open(hash);

    nothingShown();
    assert.match(page.hint(), /That link is broken/, hash);
    assert.equal(page.box(), '', hash);
  }
});

test('a jump to another part of the page leaves the answer alone', async () => {
  await tarifa();
  const before = page.report();
  page.open('#safety');
  assert.equal(page.report(), before);
});

test('a location that comes late never replaces a newer question, found or refused', async () => {
  await tarifa();
  await page.locate();
  nothingShown();
  await page.search('London');
  await done();
  const [answer, address] = [said(), page.address()];

  locations.pop().found(25.7, 32.65);
  assert.equal(said(), answer);
  assert.equal(page.address(), address);
  assert.equal(page.box(), 'London');

  for (const next of [() => page.search('Tarifa'), () => page.open('#lat=36.0143&lng=-5.6044')]) {
    await page.locate();
    await next();
    await done();
    const hint = page.hint();
    locations.pop().refused();
    assert.equal(page.hint(), hint);
    assert.match(said(), /4 min 41 s/);
  }

  // Somebody already typing doesn't want it either.
  await page.locate();
  await page.type('Lon');
  locations.pop().found(25.7, 32.65);
  assert.equal(page.box(), 'Lon');
  nothingShown();
});

test('of two requests for the location only the last counts, and a location taken empties the box', async () => {
  await page.search('London');
  await done();
  await page.locate();
  await page.locate();
  const [first, second] = locations.splice(0);

  second.found(25.7, 32.65);
  await done();
  assert.equal(page.box(), '');
  assert.match(said(), /your location/);
  first.found(51.5, -0.12);
  assert.match(page.address(), /lat=25\.70000/);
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
  assert.deepEqual(page.choices(), ['Springfield, Sangamon County, Illinois, United States', 'Springfield, Illinois, United States', 'Springfield, Missouri, United States']);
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

test('two places in two countries are never one, however close and in whichever order', async () => {
  const [tarifaHotel, tangierHotel] = [[36.0143, -5.6044, 'Hotel Central, Tarifa, Cádiz, España'], [35.7843, -5.8126, 'Hotel Central, Tanger, Maroc']];
  for (const order of [[tarifaHotel, tangierHotel], [tangierHotel, tarifaHotel]]) {
    services['nominatim.openstreetmap.org'] = hits(...order);
    await page.search('Hotel Central');
    nothingShown();
    assert.deepEqual([...page.choices()].sort(), ['Hotel Central, España', 'Hotel Central, Maroc']);
  }

  // The border at Ceuta: 300 metres apart, two countries and two clocks.
  services['nominatim.openstreetmap.org'] = hits([35.8735, -5.3435, 'Café Frontera, Ceuta, España'], [35.8715, -5.3435, 'Café Frontera, Fnideq, Maroc']);
  await page.search('Café Frontera');
  nothingShown();
  assert.equal(page.choices().length, 2);
});

test('in one country only real doubles are one place, and every choice has a name of its own', async () => {
  const hotel = { lat: '36.0151', lon: '-5.6051', osm_type: 'way', osm_id: 42 };
  services['nominatim.openstreetmap.org'] = () => Response.json([
    { ...hotel, display_name: 'Hotel Sol, Calle Luz, Tarifa, España' },
    { ...hotel, display_name: 'Hotel Sol, Tarifa, España' },
  ]);
  await page.search('Hotel Sol');
  await done();
  assert.match(said(), /Hotel Sol, /);
  assert.deepEqual(page.choices(), []);

  // Three kilometres can be the edge of the path.
  services['nominatim.openstreetmap.org'] = hits([36.0143, -5.6044, 'Hotel Sol, España'], [36.04, -5.61, 'Hotel Sol, España']);
  await page.search('Hotel Sol');
  nothingShown();
  assert.deepEqual(page.choices(), ['Hotel Sol, España (36.0143, -5.6044)', 'Hotel Sol, España (36.0400, -5.6100)']);
});

test('the country the service names counts, whatever language its label is in', async () => {
  const row = (lat, lon, display_name, country_code) => ({ lat, lon, display_name, importance: 0.5, place_id: 7, address: { country_code } });
  services['nominatim.openstreetmap.org'] = () => new Response(JSON.stringify([row('36.0143', '-5.6044', 'Bar, España', 'es'), row('36.0144', '-5.6044', 'Bar, Spain', 'es')]));
  await page.search('Bar');
  await done();
  assert.deepEqual(page.choices(), []);
  assert.ok(asked.some(url => url.includes('addressdetails=1')));
});

test('Sana’a gets its warning with any apostrophe, by address and by pin', { skip: plain }, async () => {
  for (const spelling of ['Sana’a', "Sana'a", 'Sana‘a', 'Sanaʼa', 'SANAA']) assert.equal(findPlace(spelling)?.name, 'Sana’a', spelling);
  page.status(`${ADVICE_READ}T12:00Z`);
  try {
    services['nominatim.openstreetmap.org'] = hits([15.37, 44.19, 'Burj al Salam, Sana’a, Yemen']);
    for (const [ask, words] of [
      [() => page.search("Sana'a"), /^The Foreign Office advises against all travel to Yemen, and that includes Sana’a/],
      [() => page.search('Burj al Salam'), /^The Foreign Office advises against all travel to Yemen\./],
      [() => page.open('#lat=15.36&lng=44.2'), /^The Foreign Office advises against all travel to Yemen\./],
      [() => page.open('#lat=32.88&lng=13.18'), /^The Foreign Office advises against all travel to most of Libya, and against all but essential travel to the rest\./],
      [() => page.open('#lat=21.55&lng=39.17'), /^The Foreign Office advises against all but essential travel to Saudi Arabia/],
    ]) {
      await ask();
      await page.until(() => page.answer(), 'an answer');
      assert.match(visible(page.answer()), words);
      assert.doesNotMatch(visible(page.answer()), /Going there\?/);
    }
  } finally {
    page.status('2027-08-01T12:00Z');
  }
});

test('where the region decides, a standing link to that country’s page is there on any day', async () => {
  for (const [hash, link] of [['#lat=25.7&lng=32.65', 'foreign-travel-advice/egypt"'], ['#lat=36.02&lng=-5.61', 'foreign-travel-advice/spain"'], ['#lat=48.85&lng=2.35', 'foreign-travel-advice"']]) {
    page.open(hash);
    await page.until(() => page.answer(), 'an answer');
    assert.ok(page.answer().includes(`https://www.gov.uk/${link}`), hash);
    assert.doesNotMatch(page.answer(), /class="warning"/);
  }
  page.open('#lat=51.5&lng=-0.12');
  await done();
  assert.doesNotMatch(page.answer(), /gov\.uk/);
});

test('every town lies in its own country by its coordinates alone', () => {
  for (const p of places) assert.equal(countryAt(p.lat, p.lng), p.country, p.name);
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

test('one missing height tile is enough to say neither "all" nor "nowhere"', async () => {
  const missing = '12/1983/1607.png';
  let answered = true;
  services['s3.amazonaws.com'] = url => new Response('tile', { status: !answered && String(url).includes(missing) ? 404 : 200 });
  answered = false;
  page.open('#lat=36.005&lng=-5.6044');
  await page.until(() => /check the hills|No buildings/.test(page.report()), 'a report');
  await page.findBest();
  assert.match(page.hint(), /^We could check only 9\d% of the 8 km around you\. That part has at least part of the Sun in view/);
  assert.doesNotMatch(page.hint(), /\bAll\b|nowhere|100%/);

  // Once every square is there, "all" is true and may be said.
  answered = true;
  await page.findBest();
  assert.match(page.hint(), /^All of the 8 km around you has at least part of the Sun in view/);
});

test('a square with a gap in its skyline is not a checked square', async () => {
  // This tile lies at the end of a few rays only, so every square keeps 95% of its skyline and some are not whole.
  // Out at sea, far from every spot above: no tile is left over from them.
  services['s3.amazonaws.com'] = url => new Response('tile', { status: String(url).includes('12/1956/1608.png') ? 404 : 200 });
  page.open('#lat=36.005&lng=-8.2117');
  await page.until(() => /check the hills|No buildings/.test(page.report()), 'a report');
  await page.findBest();
  assert.match(page.hint(), /^We could check only 9\d% of the 8 km around you\. That part has at least part of the Sun in view/);
  assert.doesNotMatch(page.hint(), /\bAll\b|nowhere|100%/);
});

test('with part of the height data the scan speaks only for that part', async () => {
  let n = 0;
  services['s3.amazonaws.com'] = () => new Response('tile', { status: n++ % 2 ? 500 : 200 });
  page.open('#lat=31.6&lng=25.1');
  await page.until(() => /check the hills|No buildings/.test(page.report()), 'a report');
  await page.findBest();

  assert.match(page.hint(), /We could check only/);
  assert.doesNotMatch(page.hint(), /of the 8 km around you has/);
});

test('a forecast that fails is said to have failed, and the hills are still checked', async () => {
  for (const broken of [silence, () => new Response('', { status: 500 })]) {
    services['api.open-meteo.com'] = broken;
    clock.haste = 100;
    page.open('#lat=36.015&lng=-5.6044');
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

test('a building service that reports an error or sends no list has failed, and the second one is asked', async () => {
  const late = { elements: [], remark: 'runtime error: Query timed out in "query" at line 3 after 21 seconds.' };
  let spot = 0;
  for (const bad of [late, { elements: null }, {}, { version: 0.6 }]) {
    services['overpass-api.de'] = services['overpass.kumi.systems'] = () => new Response(JSON.stringify(bad));
    asked.length = 0;
    page.open(`#lat=36.${++spot}&lng=-5.5`);
    await page.until(() => /Couldn't load building data|No buildings mapped/.test(page.report()), 'the note');
    assert.match(page.report(), /Couldn't load building data/, JSON.stringify(bad));
    assert.ok(asked.some(url => url.includes('kumi')));

    services['overpass.kumi.systems'] = usual['overpass.kumi.systems'];
    await page.press('#report', { retry: '' });
    await done();
  }
});

test('what stands in front of you at one place does not follow you to the next', async () => {
  await page.go(36.015, -5.6044);
  await page.obstruct(30, 3);
  assert.match(page.report(), /not from here/);
  assert.match(page.address(), /nh=30&nd=3/);

  await page.go(36.722, -4.4214);
  assert.match(page.report(), /Clear at maximum/);
  assert.doesNotMatch(page.address(), /nh=/);

  // Only a link that says so brings an obstruction along, and only for its own spot.
  page.open('#lat=36.0143&lng=-5.6044&nh=30&nd=3');
  await done();
  assert.match(page.report(), /not from here/);
  page.open('#lat=36.0143&lng=-5.6044&exact=1');
  await done();
  assert.match(page.report(), /Clear at maximum/);
  page.open('#lat=36.0143&lng=-5.6044&nh=99&nd=0.1');
  await done();
  assert.match(page.address(), /nh=30&nd=3$/);
});

test('the rounded peak and the maximum with seconds have different allowances', async () => {
  await page.search('London');
  await done();

  const report = visible(page.report());
  assert.match(report, /at about 10:00 BST/);
  assert.match(report, /Maximum 10:00:02/);
  assert.match(report, /times shown with seconds, allow 15 seconds either way/);
  assert.match(report, /A peak shown without seconds is rounded to the nearest minute, so allow 45 seconds either way/);
});

test('beside the southern edge the length has its own margin, in the face and in the report', async () => {
  page.open('#lat=31.76883&lng=17.495');
  await done();
  for (const text of plain ? [page.report()] : [page.report(), page.answer()]) {
    assert.match(visible(text), /Total .*for about 1 min 51 s/);
    assert.match(visible(text), /allow 30 seconds either way for the start and the end\. Totality here can be about 35 seconds shorter than we say/);
  }
  await page.search('Constantine');
  await done();
  assert.match(visible(page.report()), /nearest minute.*allow 60 seconds either way\./);
  assert.doesNotMatch(said(), /How long totality lasts|Totality here/);
});

test('the rule about eyes stands beside a total answer, and the stricter one beside any other', async () => {
  await tarifa();
  const rule = /stay on through every partial phase\. Only inside the path of totality, and only while the Moon covers the Sun’s bright face completely, may they come off\. If cloud hides the Sun or you aren’t sure, keep them on\. Put them back on the moment any bright sunlight returns\. Never decide by a colander, a clock or this page/;
  assert.match(visible(page.report()), rule);
  assert.match(page.report(), /href="https:\/\/science\.nasa\.gov\/eclipses\/safety\/"/);
  assert.match(visible(page.report()), /allow 15 seconds either way for the start and the end\. How long totality lasts can be 10 seconds out/);
  assert.doesNotMatch(said(), /seconds shorter/);
  if (!plain) assert.match(visible(page.answer()), rule);
  assert.doesNotMatch(said(), /look up|and look\b/i);

  await page.search('Tripoli');
  await page.choose(0);
  await done();
  assert.match(said(), /stay on the whole time here/);
  assert.doesNotMatch(said(), /take them off/);
  assert.match(said(), /even if cloud hides the Sun/);
  if (!plain) // These tests run on 1 August 2027, when the reading of December is far too old to repeat.
    assert.match(visible(page.answer()), /^There was a Foreign Office warning here when we last looked\. Read its page for Libya/);
});

test('listed towns use all their page times without asking for heights or buildings', async () => {
  for (const { name, answer, path, slug } of site().all) {
    await page.town(name);
    if (!page.report()) await page.choose(0);
    await done();
    assert.match(page.report(), /Check your exact spot/, name);
    for (const contact of [answer.first, answer.second, answer.third, answer.last]) {
      if (contact) assert.ok(page.report().includes(contact.clock), name + ' ' + contact.clock);
    }
    const html = readFileSync('dist/' + path, 'utf8');
    const printed = visible(html.match(/data-answer>([\s\S]*?)<\/p>/)[1]);
    const planning = unfold(readFileSync('dist/calendar/' + slug + '-before.ics', 'utf8'));
    assert.ok(visible(page.report()).includes(printed), name);
    assert.ok(planning.includes(printed), name);
    assert.ok(page.report().includes('at the centre of ' + name), name);
    assert.ok(page.report().includes(answer.maxClock + ' ' + answer.zoneName), name);
    if (answer.dark) assert.ok(page.report().includes(answer.length), name);
  }
  assert.ok(!asked.some(url => /terrarium|overpass/.test(url)));
});

test('a listed town keeps its times and waits for an exact spot, including on reopening', async () => {
  await page.search('Luxor');
  await done();
  await page.press('#report', { exact: '' });
  assert.match(page.hint(), /move the pin/i);
  for (const open of [page.address(), '#lat=25.6872&lng=32.6396']) {
    page.open(open);
    await done();
    assert.match(said(), /Total for about 6 min 25 s from about 13:01:55 EEST/);
    assert.match(page.report(), /Check your exact spot/);
    assert.doesNotMatch(said(), /Clear at maximum|No buildings mapped/);
    await page.findBest();
    assert.match(page.hint(), /move the pin/i);
  }
  assert.ok(!asked.some(url => /terrarium|overpass/.test(url)));

  await page.go(25.689, 32.6396);
  assert.match(page.report(), /Clear at maximum/);
});

const area = { lat: '27.2', lon: '32.65', display_name: 'Sample Bay', type: 'town',
  boundingbox: ['27.19', '27.33', '32.64', '32.66'] };

test('repeated searches and choices keep one area even after an older address arrives', async () => {
  const old = Promise.withResolvers();
  const service = 'nominatim.openstreetmap.org';
  services[service] = () => old.promise;
  const previous = page.search('Sample House');
  const other = { ...area, display_name: 'Sample Hill', type: 'house' };
  services[service] = () => Response.json([area, area, other]);

  await Promise.all([page.search('Sample'), page.search('Sample')]);
  assert.equal(page.choices().length, 2);
  await Promise.all([page.choose(0), page.choose(0)]);
  await done();
  old.resolve(Response.json([other]));
  await previous;

  assert.match(said(), /too close to the edge/);
  assert.match(page.address(), /accuracy=14490/);
  assert.deepEqual(page.choices(), []);
});

test('a repeated address timeout and late reply cannot clear a newer town', async t => {
  const timers = [];
  const later = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, ms, ...args) => {
    if (ms === 10000) timers.push(callback);
    return later(callback, ms, ...args);
  });
  const old = Promise.withResolvers();
  services['nominatim.openstreetmap.org'] = () => old.promise;
  const previous = page.search('Sample Bay');
  const expire = timers[0];
  await page.town('Málaga');
  await page.until(() => page.report().includes('Cloud forecast'), 'the town forecast');
  const report = page.report();

  expire();
  expire();
  await previous;
  old.resolve(Response.json([area]));
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(page.report(), report);
  assert.doesNotMatch(page.hint(), /didn’t answer/);
});

test('repeated town taps supersede a pending spot and its local clock', async () => {
  page.open('#lat=27.1&lng=32.65&exact=1');
  await Promise.all([page.town('Málaga'), page.town('Málaga')]);
  await done();
  await new Promise(resolve => setImmediate(resolve));

  assert.match(said(), /Málaga.*Check your exact spot/);
  assert.match(said(), /1 min 50 s.*10:48:02/);
  assert.doesNotMatch(said(), /27\.1000/);
});

// Sample independently of the planner's search for the shortest duration.
function nearbyWarning({ lat, lng }) {
  const centre = circumstances(observerAt(lat, lng, 0));
  if (!centre.totalSeconds || centre.edge) return '';
  const shortest = Math.min(...Array.from({ length: 36 }, (_, i) => {
    const point = destination(lat, lng, i * 10, 10_000);
    const pin = circumstances(observerAt(point.lat, point.lng, 0));
    return pin?.edge ? 0 : pin?.totalSeconds ?? 0;
  }));
  if (!shortest) return 'The edge of the shadow is close: 10 km away it may not go dark at all.';
  return (centre.totalSeconds - shortest) / centre.totalSeconds >= 0.1
    ? `Towards the edge it gets shorter: 10 km away, about ${duration(shortest)}.` : '';
}

const warnings = new Map(places.map(p => [p.name, nearbyWarning(p)]));
function checkWarning(words, name) {
  const actual = words.match(/(?:The edge of the shadow is close|Towards the edge it gets shorter):[^.]*\./gi) ?? [];
  assert.deepEqual(actual, warnings.get(name) ? [warnings.get(name)] : [], name);
}

test('each whole town page describes the change in totality 10 km away', () => {
  for (const { name, path, answer } of site().all) {
    const words = visible(readFileSync('dist/' + path, 'utf8'));
    checkWarning(words, name);
    assert.equal(words.includes('Move a few kilometres and little changes.'), answer.dark && !warnings.get(name), name);
  }
});

for (const { name, slug, path, answer } of site().all.filter(p => p.answer.dark)) {
  test(name + ' has the same answer on its page, in the planner and when shared', async t => {
    const shared = t.mock.method(navigator, 'share', async () => {});
    const html = readFileSync('dist/' + path, 'utf8');
    const printed = visible(html.match(/data-answer>([\s\S]*?)<\/p>/)[1]);

    await page.town(name);
    if (page.choices().length) await page.choose(0);
    await done();
    const link = page.address();
    await page.share();
    const { url, text } = shared.mock.calls[0].arguments[0];
    const first = page.answer().match(/data-answer>([\s\S]*?)<\/p>/);
    page.open(link);
    await done();

    assert.equal(url, 'https://planner.test/' + path);
    for (const words of [printed, text, visible(page.report()), ...(first ? [visible(first[1])] : [])]) {
      for (const fact of ['at the centre of ' + name, answer.length, answer.second.clock, 'Mid-eclipse at about ' + answer.maxClock]) {
        assert.ok(words.includes(fact), fact + ' in ' + words);
      }
      checkWarning(words, name);
      assert.doesNotMatch(words, /depending on where you stand/);
    }
    if (page.answer().includes('class="figure"')) assert.ok(visible(page.answer()).includes(answer.length + ' of darkness'));
  });

  test(name + ' keeps the centre figures in the calendar downloads', async t => {
    const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
    const saved = unfold(readFileSync('dist/calendar/' + slug + '.ics', 'utf8'));
    const planning = unfold(readFileSync('dist/calendar/' + slug + '-before.ics', 'utf8'));

    await page.search(name);
    if (page.choices().length) await page.choose(0);
    await done();
    await page.press('#face-answer', { calendar: '' });
    const live = unfold(await downloads.mock.calls.at(-1).arguments[0].text());

    for (const file of [saved, live, planning]) {
      for (const fact of ['at the centre of ' + name, answer.length, answer.second.clock, answer.maxClock]) {
        assert.ok(file.includes(fact), fact);
      }
      checkWarning(file, name);
    }
    for (const line of saved.match(/^(?:UID|DTSTAMP|DTSTART|DTEND):.+$/gm)) assert.ok(live.includes(line), line);
    for (const contact of [answer.first, answer.third, answer.last]) {
      assert.ok(live.includes(contact.clock) && saved.includes(contact.clock));
    }
  });
}

const decision = slug => unfold(readFileSync('dist/calendar/' + slug + '-before.ics', 'utf8')).split('END:VEVENT')[0];

test('planning reminders say plainly where there is only a partial eclipse', () => {
  for (const { slug, answer } of site().all) {
    assert.equal(decision(slug).includes('It does not go dark here.'), answer.kind === 'partial', slug);
  }
});

test('the February reminder dates the eclipse separately from the decision', () => {
  for (const { slug } of site().all) assert.match(decision(slug), /on 2 August 2027/, slug);
});

test('the planner uses each town’s calendar title for the event and alarms', async t => {
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  for (const { name, slug } of site().all) {
    await page.town(name);
    if (!page.report()) await page.choose(0);
    await done();
    await page.press('#face-answer', { calendar: '' });
    const live = unfold(await downloads.mock.calls.at(-1).arguments[0].text());
    const saved = unfold(readFileSync('dist/calendar/' + slug + '.ics', 'utf8'));
    const title = saved.match(/^SUMMARY:(.+)$/m)[1];
    assert.equal(live.match(/^SUMMARY:(.+)$/m)[1], title, name);
    assert.deepEqual(live.split('BEGIN:VALARM').slice(1).map(alarm => alarm.match(/^DESCRIPTION:(.+)$/m)[1]), [title, title]);
    const printed = visible(readFileSync('dist/places/' + slug + '.html', 'utf8').match(/data-answer>([\s\S]*?)<\/p>/)[1]);
    assert.ok(live.match(/^DESCRIPTION:(.+)$/m)[1].includes(printed), name);
  }
});

test('a shared namesake identifies the country in the sentence even without the title', async t => {
  const shared = t.mock.method(navigator, 'share', async () => {});
  for (const query of ['Granada, Spain', 'Tripoli, Libya', 'Cádiz, Spain', 'Newcastle, UK']) {
    await page.search(query);
    await done();
    await page.share();
    assert.ok(shared.mock.calls.at(-1).arguments[0].text.includes('at the centre of ' + query), query);
  }
});

test('a matching region or country selects the listed town locally, leaving other addresses alone', async () => {
  for (const query of ['Málaga, Spain', '  MALAGA , spain ', 'Cadiz, Spain', "Sana'a, Yemen",
    'Málaga, Andalusia, Spain', 'Málaga,', 'Malaga, Andalucia', 'Granada, Andalusia',
    'Málaga, Málaga, Spain', 'Cádiz, Cádiz, Andalucía, Spain', 'Tarifa, Cádiz, Spain', 'Algeciras, Cadiz',
    'Marbella, Málaga', 'Granada, Granada', 'Seville, Sevilla', 'Seville, Seville', 'Ceuta, Ceuta, Spain',
    'Sevilla, Spain', 'Sevilla, Andalucía, España', 'Seville, España', 'Tarifa, Cádiz, España', 'Cadiz, espana',
    'Makkah, Saudi Arabia', 'Jeddah, Makkah']) {
    await page.search(query);
    assert.match(page.report(), /Check your exact spot/);
    assert.deepEqual(page.choices(), []);
  }
  for (const query of ['Newcastle, England, UK', 'London, United Kingdom', 'Edinburgh, Scotland, Great Britain', 'Belfast, United Kingdom']) {
    await page.search(query);
    assert.ok(page.report().includes('at the centre of ' + query.split(',')[0]), query);
  }
  await page.search('Granada,');
  assert.deepEqual(page.choices(), ['Granada, Spain', 'Granada, Nicaragua', 'Another Granada']);
  assert.ok(!asked.some(url => url.includes('nominatim')));
  assert.equal(findPlace('Sevilla, España'), findPlace('Seville'));
  assert.equal(findPlace('Cádiz, Philippines'), undefined);
  assert.equal(findPlace('Málaga, Spain, Other'), undefined);
  for (const query of ['Tarifa, Málaga, Spain', 'Belfast, Great Britain', 'Málaga, Galicia, Spain', 'Málaga, Hotel, Andalusia, Spain', 'Granada, Nicaragua', 'Sevilla, Colombia', 'London, España']) {
    asked.length = 0;
    await page.search(query);
    assert.ok(asked.some(url => url.includes('nominatim')), query);
  }
});

test('Seville without a country is ours at once, with a way to another Sevilla', async () => {
  services['nominatim.openstreetmap.org'] = hits([37.3891, -5.9845, 'Sevilla, España', 0.7], [4.2689, -75.9361, 'Sevilla, Colombia', 0.4]);
  for (const query of ['Seville', 'Sevilla', 'Sevilla,']) {
    asked.length = 0;
    await page.search(query);
    await done();
    assert.match(said(), /at the centre of Seville/, query);
    assert.ok(!asked.some(url => url.includes('nominatim')), query);
    assert.deepEqual(page.choices(), ['I meant another Seville'], query);

    await page.choose(0);
    await page.until(() => page.choices().length === 2, 'both places');
    nothingShown();
    assert.equal(new URL(asked.find(url => url.includes('nominatim'))).searchParams.get('q'), query);
    assert.ok(page.choices().some(label => label.includes('Colombia')), query);
  }
});

test('a bounded postcode keeps precise times without turning into a town link', async t => {
  const shared = t.mock.method(navigator, 'share', async () => {});
  services['nominatim.openstreetmap.org'] = () => Response.json([{
    ...area, lat: '36.7213', lon: '-4.4214', type: 'postcode',
    boundingbox: ['36.7212', '36.7214', '-4.4215', '-4.4213'],
  }]);

  await page.search('Sample postcode');
  await done();
  await page.share();

  assert.match(visible(page.report()), /1 min 50 s from about 10:48:02/);
  assert.match(shared.mock.calls[0].arguments[0].url, /area=1&accuracy=15/);
  assert.doesNotMatch(page.report(), /No buildings mapped|depending on where you stand/);
});

test('only the latest location callback counts, even when each arrives twice', async t => {
  const requests = [];
  t.mock.method(navigator.geolocation, 'getCurrentPosition', (found, refused) => requests.push({ found, refused }));
  await Promise.all([page.locate(), page.locate()]);
  const [old, latest] = requests;
  const fix = { coords: { latitude: 27.1, longitude: 32.65, accuracy: 201 } };
  latest.found(fix);
  latest.found(fix);
  await done();
  const answer = said();
  assert.match(answer, /depending on where you stand/);
  for (let i = 0; i < 2; i++) {
    old.found({ coords: { ...fix.coords, accuracy: 5 } });
    old.refused();
  }
  assert.equal(said(), answer);
  assert.match(page.address(), /accuracy=201/);
  assert.ok(!asked.some(url => /terrarium|overpass/.test(url)));
});

test('repeated links and status ticks ignore a late forecast for an earlier spot', async () => {
  const old = Promise.withResolvers();
  const service = 'api.open-meteo.com';
  services[service] = () => old.promise;
  page.open('#lat=1.35&lng=103.82&area=1');
  await done();
  services[service] = usual[service];
  const link = '#lat=27.1&lng=32.65&accuracy=201';
  page.open(link);
  page.open(link);
  await page.until(() => page.report().includes('<td>40%</td>'), 'the new forecast');
  const report = page.report();
  const now = '2027-08-01T12:00Z';
  const status = page.status(now);

  old.resolve(new Response('', { status: 500 }));
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(page.status(now), status);
  assert.equal(page.report(), report);
  assert.equal(report.match(/Cloud forecast from/g).length, 1);
  assert.match(said(), /between .*depending on where you stand/);
});

test('a town without usable bounds near the edge gives centre times without a precise duration', async t => {
  const shared = t.mock.method(navigator, 'share', async () => {});
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  services['nominatim.openstreetmap.org'] = () => Response.json([{ ...area, boundingbox: undefined }]);
  await page.search('Sample Bay');
  await done();
  const link = page.address();
  for (const reopen of [false, true]) {
    if (reopen) {
      page.open(link);
      await done();
    }
    await page.share();
    await page.press('#face-answer', { calendar: '' });
    const file = await downloads.mock.calls.at(-1).arguments[0].text();
    assert.match(file, /DTSTART:20270802T\d{4}00Z/);
    assert.match(file, /DTEND:20270802T\d{4}00Z/);
    const text = said() + shared.mock.calls.at(-1).arguments[0].text + file.replace(/\r\n /g, '');
    assert.match(text, /Times are for the centre/);
    assert.doesNotMatch(text, /\d\d:\d\d:\d\d|2 min 13 s|2m 13s|2:13 of darkness|10 seconds out/);
  }
});

test('a search area reaching across the path keeps its farthest corner in the link', async () => {
  services['nominatim.openstreetmap.org'] = () => Response.json([area]);
  await page.search('Sample Bay');
  await done();
  assert.match(page.address(), /accuracy=14490\b/);
  for (const reopen of [false, true]) {
    if (reopen) {
      page.open(page.address());
      await done();
    }
    assert.match(said(), /too close to the edge/);
    assert.doesNotMatch(said(), /Clear at maximum|Total for|2 min 13 s/);
  }
  assert.ok(!asked.some(url => /terrarium|overpass/.test(url)));
});

test('an area chosen from a list gives a range inside the path, a hotel gives a spot', async () => {
  const inland = { ...area, lat: '25.7', type: 'administrative', addresstype: 'village',
    boundingbox: ['25.69', '25.83', '32.64', '32.66'] };
  const hotel = { ...inland, display_name: 'Sample Bay Hotel', type: 'hotel', addresstype: 'tourism' };
  services['nominatim.openstreetmap.org'] = () => Response.json([inland, hotel]);

  await page.search('Sample Bay');
  assert.equal(page.choices().length, 2);
  await page.choose(0);
  await done();
  assert.match(said(), /between .*depending on where you stand/);
  assert.doesNotMatch(said(), /Clear at maximum/);

  await page.search('Sample Bay');
  await page.choose(1);
  await done();
  assert.match(said(), /Clear at maximum/);
  assert.doesNotMatch(page.address(), /accuracy/);
});

test('two hotels 330 m apart need a choice unless their full address agrees', async () => {
  const first = { lat: '25.71', lon: '32.65', type: 'hotel', display_name: 'Sample Inn, Test Town',
    address: { country_code: 'eg', town: 'Test Town', road: 'Example Road', house_number: '3' } };
  const second = { ...first, lat: '25.713', display_name: 'Sample Lodge, Test Town',
    address: { ...first.address, house_number: '5' } };
  services['nominatim.openstreetmap.org'] = () => Response.json([first, second]);
  await page.search('Sample');
  assert.equal(page.choices().length, 2);
  nothingShown();

  services['nominatim.openstreetmap.org'] = () => Response.json([first, { ...second, type: 'building', address: first.address }]);
  await page.search('Sample');
  await done();
  assert.deepEqual(page.choices(), []);
  assert.match(said(), /Sample Inn/);
});

test('small postcodes and islands without usable bounds still need a pin', async () => {
  for (const [type, boundingbox] of [
    ['postcode', ['27.1999', '27.2001', '32.6499', '32.6501']],
    ['island', ['27', 'bad', '32', '33']],
  ]) {
    services['nominatim.openstreetmap.org'] = () => Response.json([{ ...area, type, boundingbox }]);
    await page.search('Sample Bay');
    await done();
    if (type === 'postcode') assert.match(page.address(), /accuracy=15\b/);
    page.open(page.address());
    await done();
    assert.doesNotMatch(page.report(), /Clear at maximum|No buildings mapped/);
  }
  assert.ok(!asked.some(url => /terrarium|overpass/.test(url)));
});

test('a wide search result carries its extent whatever the map calls it', async () => {
  const reserve = { lat: '36.69455', lon: '-5.00939', display_name: 'Sample Ridge',
    boundingbox: ['36.5987', '36.7905', '-5.15', '-4.9'] };
  for (const type of ['nature_reserve', 'national_park', 'beach', 'mountain_range', undefined]) {
    services['nominatim.openstreetmap.org'] = () => Response.json([{ ...reserve, type }]);
    await page.search('Sample Ridge');
    await done();

    assert.match(page.address(), /accuracy=\d{5}\b/);
    assert.match(said(), /too close to the edge/);
    assert.doesNotMatch(said(), /Clear at maximum|Total for/);
  }
  assert.ok(!asked.some(url => /terrarium|overpass/.test(url)));

  for (const spot of [{ class: 'building', type: 'yes' }, { addresstype: 'house' }, { type: 'hotel' }]) {
    services['nominatim.openstreetmap.org'] = () => Response.json([{ ...reserve, ...spot }]);
    await page.search('Sample Ridge');
    await done();

    assert.doesNotMatch(page.address(), /accuracy|area=/);
    assert.match(said(), /Clear at maximum/);
  }
});

test('the About page explains when the view is checked', () => {
  const about = visible(readFileSync('dist/about.html', 'utf8'));
  assert.ok(/town or a postcode.*[Mm]ove the pin.*hill.*building/.test(about));
});
