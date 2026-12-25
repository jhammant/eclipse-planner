import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, services } from './page.mjs';

// The search field is usable while the planner's script is still downloading.
const opening = openPage();
const box = document.querySelector('#place-search');
box.value = 'Luxor';
const page = await opening;
const heading = document.querySelector('#report-title');
const record = document.querySelector('#record');
const scrolls = [];
const finder = document.querySelector('#spot');
const answer = document.querySelector('#face-answer [data-answer], #report strong');
finder.getBoundingClientRect = () => ({ top: 100 });
answer.getBoundingClientRect = () => ({ bottom: 800 });
finder.scrollIntoView = () => scrolls.push(page.report() || page.hint());
answer.scrollIntoView = options => scrolls.push(options.block);
const done = () => page.until(() => /No buildings mapped|Check your exact spot/.test(page.report()), 'the report');
const matches = () => Response.json([
  { lat: '25.7', lon: '32.65', display_name: 'Twin Square, Sample City' },
  { lat: '35.7', lon: '-5.8', display_name: 'Twin Square, Test Town' },
]);
const found = () => Response.json([{ lat: '25.7', lon: '32.65', display_name: 'Sample Square' }]);

beforeEach(() => {
  window.scrollY = 0;
  window.innerHeight = 844;
  scrolls.length = 0;
  services['nominatim.openstreetmap.org'] = found;
});

test('starting the planner keeps words typed before the script arrived', () => {
  assert.equal(page.box(), 'Luxor');
});

test('back from a section to the bare address keeps an unsubmitted search', async () => {
  await page.type('Lux');
  page.open('#safety');
  page.open('');

  assert.equal(page.box(), 'Lux');
  assert.equal(page.report(), '');
});

for (const [how, ask] of [
  ['typed town', () => page.search('Tarifa')],
  ['town button', () => {
    const click = page.town('Luxor');
    // The browser shifts the table as the report opens above it.
    window.scrollY += 1100;
    return click;
  }],
  ['address', () => page.search('Sample Square')],
  ['suggestion', async () => {
    await page.search('Granada');
    assert.equal(document.activeElement, document.querySelector('#search-choices button'));
    assert.match(scrolls.shift(), /Which one do you mean/);
    await page.choose(0);
  }],
]) {
  test(how + ' moves focus and scrolls once the answer is there', async () => {
    box.focus();
    await ask();
    await done();

    assert.equal(document.activeElement, heading);
    assert.equal(scrolls.length, 1);
    assert.match(scrolls[0], /Total for|Partial:|edge of the path/);
    if (how === 'town button') assert.match(scrolls[0], /Luxor/);
  });
}

for (const [source, ask] of [
  ['timetable button', () => page.town('Granada')],
  ['typed town', () => page.search('Cádiz')],
  ['address', () => page.search('Twin Square')],
]) {
  test('an ambiguous ' + source + ' brings the question and choices into view', async () => {
    services['nominatim.openstreetmap.org'] = matches;
    box.focus();
    await ask();

    assert.equal(scrolls.length, 1);
    assert.match(scrolls[0], /Which one do you mean/);
    assert.equal(document.activeElement, document.querySelector('#search-choices button'));
  });
}

test('late address choices leave the reader where they scrolled', async () => {
  const reply = Promise.withResolvers();
  services['nominatim.openstreetmap.org'] = () => reply.promise;
  box.focus();
  const search = page.search('Twin Square');
  page.scroll(200);
  reply.resolve(matches());
  await search;

  assert.equal(page.choices().length, 2);
  assert.equal(scrolls.length, 0);
  assert.equal(document.activeElement, box);
});

test('on a short screen the answer takes priority over the finder', async () => {
  window.innerHeight = 640;
  await page.search('London');
  await done();

  assert.deepEqual(scrolls, ['center']);
});

test('an unknown place returns focus to the box with the reason', async () => {
  services['nominatim.openstreetmap.org'] = () => Response.json([]);
  heading.focus();
  await page.search('Unknown Square');

  assert.equal(document.activeElement, box);
  assert.match(scrolls[0], /No match/);
});

test('a link or a late search never moves the reader back', async () => {
  box.focus();
  await page.go(25.7, 32.65);
  for (const action of ['scroll', 'type']) {
    const reply = Promise.withResolvers();
    services['nominatim.openstreetmap.org'] = () => reply.promise;
    const search = page.search('Sample Square');
    if (action === 'scroll') page.scroll(200);
    else await page.type('Somewhere else');
    reply.resolve(found());
    await search;
    if (action === 'scroll') await done();
  }
  assert.equal(scrolls.length, 0);
  assert.equal(document.activeElement, box);
});

const Recorder = MediaRecorder;
const downloads = () => page.texts().filter(text => /^eclipse-.*\.(mp4|webm)$/.test(text));
async function prepare(t, type = 'video/webm') {
  await page.search('Tarifa');
  await done();
  page.texts();
  let rec;
  globalThis.MediaRecorder = class extends Recorder {
    mimeType = type;
    state = 'inactive';
    start() { rec = this; this.state = 'recording'; }
    stop() { this.state = 'inactive'; super.stop(); }
  };
  t.after(() => {
    if (rec?.state === 'recording') rec.stop();
    globalThis.MediaRecorder = Recorder;
  });
  return () => rec;
}

for (const [why, interrupt] of [
  ['pause', () => page.press('#play')],
  ['seek', () => page.slide('#time', 10)],
  ['new place', () => page.search('Luxor')],
  ['recorder error', rec => rec.onerror?.()],
  ['early stop', rec => rec.stop()],
]) {
  test(why + ' discards the clip and releases the button', async t => {
    const current = await prepare(t);
    await page.press('#record');
    assert.equal(record.disabled, true);
    const rec = current();
    await interrupt(rec);

    assert.equal(rec.state, 'inactive');
    assert.equal(record.disabled, false);
    assert.equal(record.textContent, 'Save video');
    const messages = page.texts();
    assert.ok(messages.some(text => /video.*not saved/i.test(text)));
    assert.ok(!messages.some(text => /\.(mp4|webm)$/.test(text)));
  });
}

for (const type of ['webm', 'mp4']) {
  test('a complete recording uses the recorded type ' + type, async t => {
    await prepare(t, 'video/' + type + ';codecs=test');
    await page.saveVideo();

    assert.equal(record.disabled, false);
    assert.deepEqual(downloads(), ['eclipse-2027-08-02.' + type]);
  });
}

test('a late stop from a cancelled recording cannot end the next one', async t => {
  const current = await prepare(t);
  await page.press('#record');
  const first = current();
  await page.press('#play');
  await page.press('#record');

  first.onstop();

  assert.notEqual(first, current());
  assert.equal(record.disabled, true);
  assert.deepEqual(downloads(), []);
  await page.press('#play');
});

test('recording during playback replaces the old animation', async t => {
  await prepare(t);
  await page.press('#play');
  await page.press('#record');

  assert.equal(page.paint(), 1);
  await page.press('#play');
});

test('an offline count is attempted once and its rejection is handled', async t => {
  globalThis.__COUNTER_KEY__ = 'test';
  globalThis.__COUNTER_HOST__ = 'https://counter.test';
  const { track } = await import('../src/analytics.ts');
  const send = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });

  track('$pageview');
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(send.mock.callCount(), 1);
});

test('a recorder that cannot start leaves the button available', async t => {
  await prepare(t);
  t.mock.method(MediaRecorder.prototype, 'start', () => { throw new Error('Cannot start'); });
  await page.press('#record');

  assert.equal(record.disabled, false);
  assert.deepEqual(downloads(), []);
});

test('one letter clears the answer, pin and address without moving the reader', async () => {
  await page.go(25.6872, 32.6396);
  box.focus();
  scrolls.length = 0;
  // A slider repaint queued just before typing must not put the pin back.
  await document.querySelector('#nf-height').fire('input');
  await page.type('Luxorx');
  page.paint();

  assert.equal(page.panels(), false);
  assert.equal(page.report(), '');
  assert.equal(page.answer(), '');
  assert.doesNotMatch(page.picture(), /Luxor/);
  assert.doesNotMatch(page.address(), /lat=|lng=/);
  assert.equal(document.activeElement, box);
  assert.deepEqual(scrolls, []);

  await page.search('Tarifa');
  await done();
  assert.match(page.report(), /Tarifa/);
  assert.doesNotMatch(page.answer() + page.report(), /Luxor/);
  assert.match(page.address(), /lat=36\.01430/);
});

test('back to a bare address clears the pin, back to a pin restores its own answer', async () => {
  await page.search('Luxor');
  await done();
  const pin = page.address();
  page.open('');
  assert.equal(page.panels(), false);
  assert.equal(page.box(), '');
  assert.equal(page.report(), '');
  page.open(pin);
  await done();
  assert.match(page.report(), /Luxor/);
});
