import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../scripts/weather.mjs';
import { findPlace } from '../src/places.ts';

const points = ['Tarifa', 'London', 'Luxor'].map(findPlace);
test('ERA5 samples the right UTC hour, with a strict cloud threshold and paced calls', async () => {
  let waits = 0;
  const request = async url => {
    const params = new URL(url).searchParams;
    const date = waits + 1996 + '-08-02';
    assert.equal(params.get('start_date'), date);
    assert.equal(params.get('end_date'), date);
    assert.equal(params.get('models'), 'era5');
    const time = Array.from({ length: 24 }, (_, h) => date + 'T' + String(h).padStart(2, '0') + ':00');
    const cloud_cover = time.map((_, h) => h === 9 ? 29 : h === 10 ? 30 : 90);
    return { ok: true, status: 200, json: () => points.map(() => ({ hourly: { time, cloud_cover } })) };
  };

  const data = await collect(points, request, ms => { assert.equal(ms, 1000); waits++; });

  assert.equal(waits, 29);
  assert.deepEqual(data.Tarifa, { clear: 30, years: 30 });
  assert.deepEqual(data.London, { clear: 30, years: 30 });
  assert.deepEqual(data.Luxor, { clear: 0, years: 30 });
});

test('waits out the rate limit once, then gives up', async () => {
  const waits = [];
  let calls = 0;
  const busy = async () => { calls++; return { ok: false, status: 429 }; };

  await assert.rejects(collect(points, busy, async ms => { waits.push(ms); }), /429/);

  assert.equal(calls, 2);
  assert.ok(waits[0] > 60_000);
});

test('forty places a year stay under 600 calls a minute', async () => {
  const many = Array.from({ length: 41 }, (_, i) => ({ ...points[0], name: 'P' + i }));
  const waits = [];
  await assert.rejects(collect(many, async () => {
    if (waits.length) throw new Error('second year reached');
    const time = Array.from({ length: 24 }, (_, h) => '1996-08-02T' + String(h).padStart(2, '0') + ':00');
    return { ok: true, status: 200, json: () => many.map(() => ({ hourly: { time, cloud_cover: time.map(() => 0) } })) };
  }, async ms => { waits.push(ms); }), /second year/);
  assert.ok(41 * 60_000 / waits[0] < 600);
});

test('committed cloud record covers every place for 30 years', async () => {
  const { default: cloud } = await import('../src/cloud.json', { with: { type: 'json' } });
  const { places } = await import('../src/places.ts');
  assert.deepEqual(Object.keys(cloud).sort(), places.map(p => p.name).sort());
  for (const { clear, years } of Object.values(cloud)) {
    assert.equal(years, 30);
    assert.ok(clear >= 0 && clear <= 30);
  }
});

test('no partial dataset or missing values counted as clear sky', async () => {
  const response = rows => async () => ({ ok: true, status: 200, json: () => rows });
  await assert.rejects(collect(points, response([])), /Incomplete/);
  const time = { 9: '1996-08-02T09:00' };
  await assert.rejects(collect(points, response(points.map(() =>
    ({ hourly: { time, cloud_cover: { 9: null } } })))), /invalid cloud/);
});

test('short-range forecast uses the contact window in UTC, not a fixed evening', async t => {
  const { fetchCloudForecast } = await import('../src/weather.ts');
  const { circumstances, observerAt, current } = await import('../src/eclipse.ts');
  const c = circumstances(observerAt(points[0].lat, points[0].lng, 0));
  const time = Array.from({ length: 24 }, (_, h) => current.date + 'T' + String(h).padStart(2, '0') + ':00');
  const request = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, json: async () => ({ hourly: { time, cloud_cover: time.map(() => 20) } }),
  }));
  const now = t.mock.method(Date, 'now', () => Date.parse('2027-01-01'));
  const forecast = () => fetchCloudForecast(points[0].lat, points[0].lng, current.date, c);

  assert.equal(await forecast(), 'not-now');
  // The page and the calendar files name 27 July, so the whole of that day counts, not just its afternoon.
  now.mock.mockImplementation(() => Date.parse('2027-07-26T23:59Z'));
  assert.equal(await forecast(), 'not-now');
  assert.equal(request.mock.callCount(), 0);
  now.mock.mockImplementation(() => Date.parse('2027-07-27T00:00Z'));
  assert.ok(Array.isArray(await forecast()));
  now.mock.mockImplementation(() => Date.parse('2027-08-01'));
  const rows = await forecast();

  assert.deepEqual(rows.map(row => row.time.getUTCHours()), [7, 8, 9, 10]);
  const params = new URL(request.mock.calls[0].arguments[0]).searchParams;
  assert.equal(params.get('timezone'), 'GMT');
  assert.equal(params.get('start_date'), current.date);
  // About a kilometre: no forecast is finer, and it isn't anybody's front door.
  assert.equal(params.get('latitude'), points[0].lat.toFixed(2));
  request.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.equal(await forecast(), 'failed');
});

test('timetable enables sorting only with a complete record and shows the sample size', async () => {
  const { timetable } = await import('../src/timetable.ts');
  const { places } = await import('../src/places.ts');
  const template = '<option value="clear" disabled></option><!-- route --><!-- uk --><!-- weather -->';
  const samples = Object.fromEntries(places.map(p => [p.name, { years: 30, clear: 15 }]));

  const complete = timetable(template, samples);
  const missing = timetable(template, {});

  assert.doesNotMatch(complete, /disabled|unavailable/);
  assert.equal(complete.match(/50%<small>15 of 30/g).length, places.length);
  assert.match(complete, /data-clear="0.5"/);
  assert.match(missing, /disabled/);
  assert.match(missing, /unavailable/);
  assert.doesNotMatch(missing, /of 30/);
});
