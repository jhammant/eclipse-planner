import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { circumstances, coverage, current, kmInside, observerAt } from '../src/eclipse.ts';
import { destination } from '../src/horizon.ts';
import { nasa } from './nasa.mjs';
import { asked, openPage, services } from './page.mjs';
import { visible } from './read.mjs';

const page = await openPage();
const usual = { ...services };
const finished = () => page.until(() => /No buildings mapped|couldn’t check the hills/.test(page.report()), 'a verdict');

beforeEach(() => {
  Object.assign(services, usual);
  asked.length = 0;
  page.texts();
});

test('the finder distinguishes no place, a calculation in progress and no eclipse', async () => {
  await page.findBest();
  assert.match(page.hint(), /Check a place first/);

  page.open('#lat=36.25&lng=-5.8');
  await page.findBest();
  assert.match(page.hint(), /Still working/);
  await finished();
  const completed = page.hint();

  page.open('#lat=-40&lng=170');
  assert.match(page.report(), /No solar eclipse/);
  await page.findBest();
  assert.match(page.hint(), /no eclipse.*another town/i);
  assert.doesNotMatch(completed, /Still working/);
});

// A narrow wall across the bearing of the Sun. Give each footprint its own spot in the cache.
let spot = 0;
async function wall(distance, { endOn = false, lat = 36 + ++spot / 1000, lng = -5.6 } = {}) {
  const sun = circumstances(observerAt(lat, lng, 0)).peak.sun;
  const angle = sun.azimuth * Math.PI / 180;
  const back = distance + 0.5;
  const corners = endOn ? [[1, 0], [2, 0], [3, 0], [1, 0]] :
    [[distance, -2], [distance, 2], [back, 2], [back, -2], [distance, -2]];
  const geometry = corners.map(([along, across]) => ({
    lat: lat + (along * Math.cos(angle) - across * Math.sin(angle)) / 110540,
    lon: lng + (along * Math.sin(angle) + across * Math.cos(angle)) / (111320 * Math.cos(lat * Math.PI / 180)),
  }));
  services['overpass-api.de'] = () => Response.json({ elements: [{ type: 'way', tags: { height: '35' }, geometry }] });

  page.open(`#lat=${lat}&lng=${lng}`);
  await page.until(() => /Skyline includes|inside a building|too close to a building/.test(page.report()), 'the wall');
}

for (const metres of [1, 3, 4.9, 5.1]) {
  test(`a 35 m wall ${metres} m towards the Sun hides maximum`, async () => {
    await wall(metres);
    assert.match(page.report(), /Hidden at maximum|not from here/);
    assert.doesNotMatch(page.texts().join(' '), /Clear at maximum/);
  });

  test(`a wall ${metres} m behind the observer leaves the Sun in view`, async () => {
    await wall(-metres);
    assert.match(page.report(), /Clear at maximum/);
  });
}

test('a nearby wall can hide even a Sun over 80 degrees up', async () => {
  await wall(3, { lat: 25.701, lng: 32.65 });
  assert.match(page.report(), /Hidden at maximum|not from here/);
});

test('no clear verdict while the buildings are missing', async () => {
  services['overpass-api.de'] = services['overpass.kumi.systems'] = () => new Response('', { status: 500 });
  page.open('#lat=36.2&lng=-5.7');
  await page.until(() => /Couldn't load building data/.test(page.report()), 'a failed check');
  assert.doesNotMatch(page.texts().join(' '), /Clear at maximum/);
  assert.match(page.report(), /data-retry/);
});

// Hold the first reply until we have read the report, then let both mirrors fail.
async function withoutBuildings(hash) {
  const reply = Promise.withResolvers();
  services['overpass-api.de'] = () => reply.promise;
  services['overpass.kumi.systems'] = () => new Response('', { status: 500 });
  page.open(hash);
  await page.until(() => /Still checking OpenStreetMap/.test(page.report()), 'the building check');
  const pending = visible(page.report());
  reply.resolve(new Response('', { status: 500 }));
  await page.until(() => /Couldn't load building data/.test(page.report()), 'the failed check');
  assert.match(page.report(), /data-retry/);
  return [pending, visible(page.report())];
}

for (const [when, lat, lng] of [['sunrise', 25, -50], ['sunset', 1.35, 103.82]]) {
  test(`a flat horizon at ${when} is not high ground while buildings are pending or unavailable`, async () => {
    const reports = await withoutBuildings(`#lat=${lat}&lng=${lng}`);
    for (const report of reports) {
      assert.match(report, new RegExp('at about ' + when));
      assert.match(report, /View not confirmed/);
      assert.doesNotMatch(report, /high ground|Hidden at maximum|Clear at maximum|° blocked/);
    }
    await page.slide('#time', when === 'sunrise' ? 0 : page.steps());
    assert.doesNotMatch(page.label(), /hidden/);
    assert.doesNotMatch(page.texts().map(visible).join(' '), /Sun (?:—|×\d+,) hidden/);
  });
}

test('high ground still blocks the Sun while buildings are pending or unavailable', async t => {
  // An uncached tile. The pin is at column 185 and the ground rises 2816 m just east of it.
  const data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) data[i * 4] = i % 256 < 191 ? 128 : 139;
  t.mock.method(OffscreenCanvas.prototype, 'getContext', () => ({
    drawImage() {}, getImageData: () => ({ data }),
  }));

  const reports = await withoutBuildings('#lat=36.02&lng=-7.5831');

  for (const report of reports) {
    assert.match(report, /No — not from here.*behind high ground/);
    assert.match(report, /Sun’s direction.*Sun altitude.*First contact.*Last contact/);
  }
});

test('a described screen still blocks the Sun while buildings are pending or unavailable', async () => {
  const reports = await withoutBuildings('#lat=36.03&lng=-5.61&nh=30&nd=3');
  for (const report of reports) {
    assert.match(report, /No — not from here.*behind the trees or buildings you described/);
    assert.match(report, /First contact.*blocked.*Last contact.*blocked/);
    assert.match(report, /30 m screen at 3 m.*(?:Still checking|Couldn't load)/);
  }
});

test('a blocked maximum stays certain without promising a view later', async () => {
  const reports = await withoutBuildings('#lat=36.04&lng=-5.61&nh=6&nd=4');
  for (const report of reports) {
    assert.match(report, /Hidden at maximum/);
    assert.match(report, /Maximum .*blocked.*Last contact.*Unknown/);
    assert.doesNotMatch(report, /° clear|You may still see/);
  }
});

test('repeated pins can finish while a tile for the previous pin is still missing', async () => {
  const tile = Promise.withResolvers();
  const service = 's3.amazonaws.com';
  services[service] = () => {
    services[service] = usual[service];
    return tile.promise;
  };
  page.open('#lat=32&lng=-55');
  await page.until(() => services[service] === usual[service], 'the first tile request');

  const next = '#lat=1.34&lng=104.01&exact=1';
  page.open(next);
  page.open(next);
  try {
    await finished();
    assert.match(visible(page.report()), /Most covered at sunset/);
    const tiles = asked.filter(url => url.includes('terrarium'));
    assert.equal(new Set(tiles).size, tiles.length);
  } finally {
    tile.resolve(new Response('', { status: 500 }));
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.match(visible(page.report()), /Most covered at sunset/);
});

test('double retry and repeated screen changes keep the latest view after a late building reply', async () => {
  const old = Promise.withResolvers();
  const first = 'overpass-api.de';
  const mirror = 'overpass.kumi.systems';
  services[first] = services[mirror] = () => new Response('', { status: 500 });
  page.open('#lat=26&lng=-50');
  await page.until(() => page.report().includes('data-retry'), 'a failed check');
  services[mirror] = () => old.promise;
  await Promise.all([page.press('#report', { retry: '' }), page.press('#report', { retry: '' })]);
  await page.until(() => asked.filter(url => url.includes(mirror)).length >= 2, 'the retry');
  assert.equal(asked.filter(url => url.includes(first)).length, 2);

  Object.assign(services, usual);
  await page.go(1.32, 103.81);
  await page.obstruct(30, 3);
  await page.obstruct(30, 3);
  assert.match(page.report(), /behind the trees or buildings you described/);
  await page.obstruct(0, 20);
  const latest = page.report();
  old.resolve(new Response('', { status: 500 }));
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(page.report(), latest);
  assert.match(latest, /Most covered at sunset/);
  assert.doesNotMatch(latest, /high ground|screen at/);
});

test('a queued screen change cannot repaint a newer rough link', async () => {
  await page.go(1.32, 103.81);
  const slider = document.querySelector('#nf-height');
  slider.value = '30';
  await slider.fire('input');
  await slider.fire('input');

  page.open('#lat=27.1&lng=32.65&accuracy=201');
  await finished();
  page.paint();

  assert.match(visible(page.report()), /depending on where you stand/);
  assert.doesNotMatch(page.report(), /screen at|high ground/);
  assert.doesNotMatch(page.address(), /nh=/);
});

test('a wall seen end-on leaves the Sun in view', async () => {
  await wall(1, { endOn: true });
  assert.match(page.report(), /Clear at maximum/);
});

test('a pin just inside keeps the indoor warning, just outside is too close to call', async () => {
  await wall(-0.1);
  assert.match(page.report(), /This pin is inside a building/);
  await wall(0.1);
  assert.match(page.report(), /too close to a building/);
  assert.doesNotMatch(page.report(), /Clear at maximum|° clear/);

  await page.obstruct(30, 3);
  assert.match(page.report(), /No — not from here/);
  assert.match(page.report(), /too close to a building/);
});

async function locate(latitude, accuracy) {
  navigator.geolocation.getCurrentPosition = found => found({ coords: { latitude, longitude: 32.65, accuracy } });
  await page.locate();
  await finished();
}

// The two outer pins are clear of the limit even with 12 km of uncertainty.
for (const [lat, usualKind, kindAt12km] of [
  [25.7, 'total', 'total'],
  [27.2, 'total', 'edge'],
  [27.3, 'edge', 'edge'],
  [27.4, 'partial', 'edge'],
  [28, 'partial', 'partial'],
]) {
  const distance = kmInside(current.limits, lat, 32.65);
  for (const metres of [20, 500, 12000]) {
    const expected = metres === 12000 ? kindAt12km : usualKind;
    test(`within ${metres} m, ${distance.toFixed(1)} km inside the path: ${expected}`, async () => {
      await locate(lat, metres);
      const report = visible(page.report());
      if (expected === 'edge') {
        assert.match(report, metres > 100 ? /too close to the edge/i : /Further into the path is surer/);
        assert.doesNotMatch(page.texts().map(visible).join(' '), /Total for|Total at|Partial:|100%|Totality starts/);
      } else {
        assert.match(report, expected === 'total' ? /Total for/ : /Partial:/);
      }
      if (metres > 100) {
        const distanceNote = metres === 500 ? /within about 500 m/ : /within about 12 km/;
        assert.match(visible(page.hint()), distanceNote);
        assert.match(report, distanceNote);
        assert.match(report, /type an address or move the pin/i);
        assert.match(report, /couldn’t check the hills or buildings/);
        assert.doesNotMatch(report, /Clear at maximum|Checking the hills/);
        await page.findBest();
        assert.match(page.hint(), /move the pin/i);
        assert.ok(!asked.some(url => /overpass|terrarium/.test(url)));
      } else {
        assert.doesNotMatch(report, /within about/);
        assert.match(report, /No buildings mapped/);
      }
    });
  }
}

test('a precise device fix keeps the same edge advice as its link', async () => {
  const advice = /On the edge of the path.*NASA’s limits.*Further into the path is surer/;
  for (const metres of [5, 100]) {
    await locate(27.29, metres);
    assert.match(visible(page.report()), advice);
    page.open(page.address());
    await finished();
    assert.match(visible(page.report()), advice);
  }
});

for (const [lat, metres] of [[27.17, 10000], [27.38, 8000]]) {
  test(`a ${metres} m fix reaching the 3 km margin at ${lat} leaves totality undecided`, async () => {
    await locate(lat, metres);
    assert.match(page.report(), /too close to the edge/);
    assert.doesNotMatch(page.texts().map(visible).join(' '), /Total for|Total at|Partial:|100%/);
  });
}

test('100 m is the last fix precise enough for a skyline', async () => {
  await locate(25.7, 100);
  assert.match(page.report(), /No buildings mapped/);
  await locate(25.7, 101);
  assert.match(visible(page.report()), /within about 101 m/);
  assert.match(page.report(), /couldn’t check the hills or buildings/);
});

test('a link keeps the uncertainty, a typed place at the same coordinates clears it', async () => {
  await locate(27.2, 12000);
  page.open(page.address());
  await finished();
  assert.match(visible(page.report()), /within about 12 km/);

  services['nominatim.openstreetmap.org'] = () => Response.json([{ lat: '27.2', lon: '32.65', display_name: 'Pebble Lane' }]);
  await page.search('Pebble Lane');
  await finished();
  assert.doesNotMatch(page.report() + page.hint(), /within about|too close to the edge/);
  assert.doesNotMatch(page.address(), /accuracy/);
  assert.match(page.report(), /Total for/);
  assert.match(page.report(), /No buildings mapped/);
});

test('a wide skyline keeps the western wall and takes the nearer end outside the arc', async () => {
  const { horizonAt, obstructionAt } = await import('../src/horizon.ts');
  const samples = Array.from({ length: 521 }, (_, i) => {
    const azimuth = 50 + i / 2;
    return { azimuth, altitude: azimuth === 284 ? 80 : i === 0 ? 5 : i === 520 ? 10 : 0 };
  });
  for (const az of [284, -76, 644]) assert.equal(horizonAt({ samples }, az), 80);
  assert.equal(horizonAt({ samples }, 284.25), 40);
  assert.equal(horizonAt({ samples }, 200), 0);
  assert.equal(horizonAt({ samples }, 20), 5);
  assert.equal(horizonAt({ samples }, 350), 10);
  assert.equal(obstructionAt({ samples }, 5).azimuth, 50);
});

test('a full circle and a skyline across north keep buildings on the right bearing', async () => {
  const { horizonAt, obstructionAt, withBuildings } = await import('../src/horizon.ts');
  const samples = Array.from({ length: 721 }, (_, i) => ({ azimuth: i / 2, altitude: i === 568 ? 80 : 0 }));
  assert.equal(horizonAt({ samples }, -76), 80);
  const north = withBuildings({ samples: [{ azimuth: -1, altitude: 0 }, { azimuth: 0, altitude: 0 }] },
    new Map([[359, { altitude: 42, distance: 5 }]]));
  assert.equal(horizonAt(north, 359), 42);
  assert.equal(obstructionAt(north, 359).source, 'building');
});

for (const [lat, lng, bearing] of [[37, -1, 100], [14, 40, 284]]) {
  test(`a 35 m wall 6 m away at ${bearing}° hides maximum`, async () => {
    assert.equal(Math.round(circumstances(observerAt(lat, lng, 0)).peak.sun.azimuth), bearing);
    await wall(6, { lat, lng });
    assert.match(visible(page.report()), /Hidden at maximum|not from here/);
    assert.doesNotMatch(page.texts().map(visible).join(' '), /Clear at maximum/);
  });
}

test('mapped heights respect units, lists and the fallback to storeys', async () => {
  const { fetchBuildings } = await import('../src/buildings.ts');
  const cases = [
    ['35', 35], ['35 m', 35], ['35 ft', 10.668], ["35'", 10.668], [`5'10"`, 1.778],
    ['12 m;15 m', 15], ['35 ft; 12m', 12], ['about 20', 8], ['', 8], ['-3', 8],
    ['-3', 7.4, '2'], ['unknown', 8, 'about 3'], ['?', 10.6, '2;3'],
  ];
  const geometry = [{ lat: 1, lon: 1 }, { lat: 1, lon: 2 }, { lat: 2, lon: 2 }, { lat: 1, lon: 1 }];
  const elements = cases.map(([height, , levels]) => ({ type: 'way', tags: { height, 'building:levels': levels }, geometry }));
  services['overpass-api.de'] = () => Response.json({ elements });

  const buildings = await fetchBuildings(1, 1);

  assert.deepEqual(buildings.map(b => Number(b.height.toFixed(3))), cases.map(([, expected]) => expected));
});

test('a rough fix gives a range throughout the page and a precise one keeps its length', async () => {
  await locate(27.1, 12000);
  const range = /between 1 minute 30 seconds and 4 minutes 30 seconds, depending on where you stand/;
  assert.match(visible(page.report()), range);
  if (page.answer().includes('class="moments"')) assert.match(visible(page.answer()), range);
  assert.match(visible(page.report()), /about 3 min 10 s at the centre/);
  for (const step of [0, page.steps()]) await page.slide('#time', step);
  for (const text of page.texts().map(visible)) {
    const rest = text.replace('depending on where you stand. We estimate about 3 min 10 s at the centre.', '');
    assert.doesNotMatch(rest, /3 min 10 s|3 minutes 10 seconds|\b3:10\b|\d\d:\d\d:\d\d/);
  }

  await locate(27.1, 20);
  assert.match(visible(page.report()), /Total for about 3 min 10 s/);
});

test('the hills map counts a visible upper rim just as the report does', async () => {
  await page.go(1.35, 98.32);
  assert.match(visible(page.report()), /Part of the Sun is in view at maximum/);
  assert.doesNotMatch(page.label(), /hidden/);

  await page.findBest();

  assert.match(page.hint(), /part of the Sun in view/i);
  assert.doesNotMatch(page.hint(), /nowhere|hide the Sun|green square|clears it by -/);

  // The browser stand-in records the hint. Read the squares sent to the map as well.
  const { scanVisibility } = await import('../src/shadegrid.ts');
  const { peak } = circumstances(observerAt(1.35, 98.32, 0));
  const scan = await scanVisibility({ lat: 1.35, lng: 98.32 }, peak);
  assert.ok(scan.best.view.degrees < 0);
  assert.equal(scan.openFraction, 1);
  assert.ok(scan.grid.features.every(cell => cell.properties.view === 'marginal'));
});

test('the sunset answer ends at the best visible moment in Singapore', async () => {
  await page.go(1.3521, 103.8198);
  const report = visible(page.report());
  assert.match(report, /Most covered at sunset/);
  assert.match(report, /First contact 18:52:.*Sunset 19:16:/);
  if (page.answer().includes('class="moments"')) {
    const card = visible(page.answer());
    assert.match(card, /Most covered at sunset.*18:52 18:58 19:04 19:10 19:16/);
    assert.doesNotMatch(card, /Hold a colander|nearest minute/);
  }
});

test('a rough fix near either edge gives a range even below a kilometre', async () => {
  for (const metres of [201, 500, 999]) {
    await locate(27.1, metres);
    assert.match(visible(page.report()), /between 2 minutes 30 seconds and 3 minutes 30 seconds/);
    assert.doesNotMatch(visible(page.report() + page.answer()), /\d\d:\d\d:\d\d/);
  }

  // Across this 200 m circle the duration varies by 5.12 seconds before allowances.
  page.open('#lat=35.98348&lng=8.857&accuracy=200');
  await finished();
  assert.match(visible(page.report()), /depending on where you stand.*about 1 min 13 s at the centre/);
});

test('small fixes with a spread under five seconds keep their centre figures', async () => {
  for (const metres of [101, 150, 200]) {
    await locate(27.1, metres);
    assert.match(visible(page.report()), /3 min 10 s from about 13:01:20/);
    assert.doesNotMatch(visible(page.report()), /depending on where you stand|No buildings mapped/);
  }
  page.open('#lat=34.531&lng=2.518&accuracy=150');
  await finished();
  assert.match(visible(page.report()), /2 min 3 s from about 09:56:54.*35 seconds shorter/);
});

test('the displayed range includes the short totality between two compass bearings', async () => {
  const point = destination(26.77173, 30.303, 214, 75000);
  const { seconds } = nasa(point.lat, point.lng);
  assert.ok(seconds > 60 && seconds < 90);

  page.open('#lat=26.77173&lng=30.303&accuracy=75000');
  await finished();

  assert.match(visible(page.report()), /between 1 minute and 7 minutes/);
});

test('the rim reaches the southern allowance even when the centre is further inside', async () => {
  await locate(25.2, 25000);

  const check = html => {
    const text = visible(html);
    assert.match(text, /between 4 minutes and 6 minutes 30 seconds/);
    assert.match(text, /35 seconds shorter.*10 seconds longer/);
  };
  check(page.report());
  if (page.answer().includes('class="moments"')) check(page.answer());
});

test('every indoor contact is unknown, even behind a screen', async () => {
  await wall(-0.1);
  for (const height of [0, 30]) {
    await page.obstruct(height, 3);
    assert.match(page.report(), /Move the pin outside/);
    assert.equal(page.report().match(/<td>Unknown<\/td>/g)?.length, 5);
    assert.doesNotMatch(page.report(), /° clear|° blocked/);
  }
});

for (const [lat, shape] of [[36.11, 'split'], [36.12, 'courtyard'], [36.13, 'open']]) {
  test('building relation with ' + shape + ' outline', async () => {
    const lon = -5.6;
    function walls(role, radius) {
      const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, y]) =>
        ({ lat: lat + y * radius, lon: lon + x * radius }));
      return [[0, 1], [3, 2], [0, 3], [1, 2]].map(([a, b]) =>
        ({ type: 'way', role, geometry: [corners[a], corners[b]] }));
    }
    const members = walls('outer', 0.001);
    if (shape === 'courtyard') members.push(...walls('inner', 0.00005));
    if (shape === 'open') members.pop();
    services['overpass-api.de'] = services['overpass.kumi.systems'] =
      () => Response.json({ elements: [{ type: 'relation', tags: { height: '35' }, members }] });

    page.open(`#lat=${lat}&lng=${lon}`);
    await page.until(() => /Skyline includes|inside a building|Couldn't load|No buildings mapped/.test(page.report()), 'a building check');

    if (shape === 'split') assert.match(page.report(), /Move the pin outside/);
    if (shape === 'courtyard') assert.match(page.report(), /Hidden at maximum|not from here/);
    if (shape === 'open') assert.match(page.report(), /View not confirmed/);
    assert.doesNotMatch(page.report(), /No buildings mapped|Clear at maximum/);
  });
}

test('an open way cannot become an empty building check, and a retry reads the repair', async () => {
  const geometry = [{ lat: 36.15, lon: -5.6 }, { lat: 36.16, lon: -5.6 }, { lat: 36.15, lon: -5.61 }];
  services['overpass-api.de'] = () => Response.json({ elements: [{ type: 'way', geometry }] });
  page.open('#lat=36.151&lng=-5.601');
  await page.until(() => /Couldn't load|No buildings mapped|Move the pin outside/.test(page.report()), 'the open way');
  assert.match(page.report(), /View not confirmed/);
  assert.doesNotMatch(page.report(), /No buildings mapped/);

  geometry.push(geometry[0]);
  await page.press('#report', { retry: '' });
  await page.until(() => /Move the pin outside/.test(page.report()), 'the repaired outline');
});

test('a rough link near the centre line gives a range without a precise start', async () => {
  page.open('#lat=25.6872&lng=32.6396&accuracy=15000');
  await finished();

  assert.match(visible(page.report()), /between 6 minutes and 7 minutes/);
  assert.doesNotMatch(visible(page.answer() + page.report()), /13:01:55|allow 15 seconds either way for the start/);
});

test('a courtyard touching a corner keeps the surrounding building and its neighbour', async () => {
  const { fetchBuildings, containingBuilding } = await import('../src/buildings.ts');
  const geometry = points => points.map(([lon, lat]) => ({ lon, lat }));
  const outer = geometry([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
  const inner = geometry([[10, 0], [8, 5], [5, 2], [10, 0]]);
  const neighbour = geometry([[11, 0], [12, 0], [12, 1], [11, 0]]);
  services['overpass-api.de'] = () => Response.json({ elements: [
    { type: 'relation', members: [{ type: 'way', role: 'outer', geometry: outer }, { type: 'way', role: 'inner', geometry: inner }] },
    { type: 'way', geometry: neighbour },
  ] });

  const buildings = await fetchBuildings(2, 8);

  assert.equal(buildings?.length, 2);
  assert.equal(containingBuilding(8, 2, buildings), null);
  assert.ok(containingBuilding(2, 2, buildings));
  assert.ok(containingBuilding(11.8, 0.2, buildings));
});

test('a tall outer way still blocks the Sun when the relation supplies the courtyard', async () => {
  const lat = 36.2, lon = -5.6;
  const box = (west, east, halfWidth) => [
    [west, -halfWidth], [east, -halfWidth], [east, halfWidth], [west, halfWidth], [west, -halfWidth],
  ].map(([x, y]) => ({ lon: lon + x / 90000, lat: lat + y / 110540 }));
  const way = { type: 'way', id: 5, tags: { building: 'yes', height: '60' }, geometry: box(40, 80, 50) };
  const relation = { type: 'relation', id: 9, tags: { building: 'yes', type: 'multipolygon' }, members: [
    { type: 'way', role: 'outer', ref: 5, geometry: way.geometry },
    { type: 'way', role: 'inner', ref: 6, geometry: box(50, 70, 20) },
  ] };
  services['overpass-api.de'] = () => Response.json({ elements: [way, relation] });

  page.open(`#lat=${lat}&lng=${lon}`);
  await page.until(() => /Skyline includes|Couldn't load/.test(page.report()), 'the courtyard building');

  assert.match(visible(page.report()), /No — not from here.*Skyline includes 1 OpenStreetMap building within/);
  assert.doesNotMatch(page.texts().join(' '), /Clear at maximum/);
});

test('a relation keeps the tallest tagged outer height or storey estimate in either order', async () => {
  const { fetchBuildings } = await import('../src/buildings.ts');
  const geometry = [{ lat: 1, lon: 1 }, { lat: 1, lon: 2 }, { lat: 2, lon: 2 }, { lat: 1, lon: 1 }];
  const cases = [
    [{ height: '12' }, { 'building:levels': '10' }, 33],
    [{ height: '40' }, { height: '12' }, 40],
    [{}, { height: '5' }, 5],
    [{ height: '6' }, {}, 6],
    [{}, {}, 8],
  ];
  for (const [i, [tags, wayTags, expected]] of cases.entries()) {
    const way = { type: 'way', id: 5, tags: wayTags, geometry };
    const relation = { type: 'relation', tags, members: [{ type: 'way', role: 'outer', ref: 5, geometry }] };
    services['overpass-api.de'] = () => Response.json({ elements: i % 2 ? [way, relation] : [relation, way] });

    const buildings = await fetchBuildings(3 + i, 1);
    assert.deepEqual(buildings?.map(b => b.height), [expected]);
  }
});

test('a point member without a role is not a wall', async () => {
  const { fetchBuildings } = await import('../src/buildings.ts');
  const geometry = [{ lat: 1, lon: 1 }, { lat: 1, lon: 2 }, { lat: 2, lon: 2 }, { lat: 1, lon: 1 }];
  const members = [{ type: 'way', role: 'outer', geometry }, { type: 'node', role: '', lat: 1, lon: 1 }];
  services['overpass-api.de'] = () => Response.json({ elements: [{ type: 'relation', members }] });

  const buildings = await fetchBuildings(1, 2);

  assert.equal(buildings?.length, 1);
});

for (const [when, lat, lng] of [['sunrise', 25, -50], ['sunset', 1.35, 103.82]]) {
  test('the visible rim at ' + when + ' counts towards the best percentage after buildings load', async () => {
    const c = circumstances(observerAt(lat, lng, 0));

    await page.go(lat, lng);

    const report = visible(page.report());
    assert.ok(report.includes('up to ' + coverage(c.peakObscuration) + ' covered'), report);
    assert.doesNotMatch(report, /blocked|Hidden at maximum/);
    assert.doesNotMatch(page.label(), /hidden/);
  });
}

test('a screen cutting the centre leaves the upper rim visible throughout the building check', async () => {
  const reply = Promise.withResolvers();
  services['overpass-api.de'] = () => reply.promise;
  page.open('#lat=36.04&lng=-5.61&nh=9.481&nd=10');
  await page.until(() => /Still checking/.test(page.report()), 'pending');
  const pending = visible(page.report());

  reply.resolve(Response.json({ elements: [] }));
  await finished();

  assert.match(pending, /View not confirmed.*Maximum [^°]+° [^°]+° E Unknown/);
  assert.match(visible(page.report()), /Maximum [^°]+° [^°]+° E -0.1° marginal/);
  assert.doesNotMatch(page.report(), /Hidden at maximum|Clear at maximum/);
  assert.doesNotMatch(page.label(), /hidden/);
});

test('a fully hidden maximum still counts a visible rim later in totality', async () => {
  page.open('#lat=36.05&lng=-5.61&nh=9.566&nd=10');
  await finished();
  assert.match(visible(page.report()), /Hidden at maximum.*up to 100.0% covered.*Maximum .*blocked/);
  assert.match(page.label(), /hidden/);
});

test('rough answers name the rounding and the estimates in the report and calendar', async t => {
  const downloads = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  page.open('#lat=27.1&lng=32.65&accuracy=12000');
  await finished();
  await page.press('#face-answer', { calendar: '' });
  const file = (await downloads.mock.calls.at(-1).arguments[0].text()).replace(/\r\n /g, '');
  for (const words of [visible(page.report()), file]) {
    assert.match(words, /about 3 min 10 s at the centre/);
    assert.match(words, /Times are estimates/);
    assert.match(words, /rounded outwards.*half minute/);
    assert.match(words, /nearest minute.*rounded down/);
  }
});

test('a rough partial keeps the estimate warning', async () => {
  page.open('#lat=51.5&lng=-0.12&accuracy=500');
  await finished();
  assert.match(visible(page.report()), /Times are estimates.*nearest minute/);
});

test('a rough countdown stops at minutes even just before first contact', async () => {
  const c = circumstances(observerAt(51.5, -0.12, 0));
  page.open('#lat=51.5&lng=-0.12&accuracy=500');
  await finished();
  const status = page.status(+c.partialBegin.time - 24000);
  assert.match(status, /minute/);
  assert.doesNotMatch(status, /second/);
});
