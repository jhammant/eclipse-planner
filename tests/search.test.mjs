/** The built planner, searched the way people search: ambiguous names, wrong names, and services that fail or hang. */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asked, clock, locations, openPage, services, silence } from './page.mjs';
import { ADVICE_READ } from '../site/facts.ts';
import { countryAt } from '../src/zones.ts';
import { findPlace, places } from '../src/places.ts';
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
  services['nominatim.openstreetmap.org'] = hits([36.0151, -5.6051, 'Hotel Sol, Calle Luz, Tarifa, España'], [36.0153, -5.6053, 'Hotel Sol, Tarifa, España']);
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
  const row = (lat, lon, display_name, country_code) => ({ lat, lon, display_name, importance: 0.5, address: { country_code } });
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
  assert.match(page.hint(), /^We could check only 9\d% of the 8 km around you\. That part has the Sun/);
  assert.doesNotMatch(page.hint(), /\bAll\b|nowhere|100%/);

  // Once every square is there, "all" is true and may be said.
  answered = true;
  await page.findBest();
  assert.match(page.hint(), /^All of the 8 km around you has the Sun/);
});

test('a square with a gap in its skyline is not a checked square', async () => {
  // This tile lies at the end of a few rays only, so every square keeps 95% of its skyline and some are not whole.
  // Out at sea, far from every spot above: no tile is left over from them.
  services['s3.amazonaws.com'] = url => new Response('tile', { status: String(url).includes('12/1956/1608.png') ? 404 : 200 });
  page.open('#lat=36.005&lng=-8.2117');
  await page.until(() => /check the hills|No buildings/.test(page.report()), 'a report');
  await page.findBest();
  assert.match(page.hint(), /^We could check only 9\d% of the 8 km around you\. That part has the Sun/);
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

test('beside the southern edge the length has its own margin, in the face and in the report', async () => {
  page.open('#lat=31.76883&lng=17.495');
  await done();
  for (const text of plain ? [page.report()] : [page.report(), page.answer()]) {
    assert.match(visible(text), /Total .*for about 1 min 51 s/);
    assert.match(visible(text), /allow 30 seconds either way for the start and the end\. Totality here can be about 35 seconds shorter than we say/);
  }
  await page.search('Constantine');
  await done();
  assert.match(visible(page.report()), /allow 30 seconds either way\./);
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
