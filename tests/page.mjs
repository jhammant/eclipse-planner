/**
 * The built planner, run in Node on a stand-in for the browser. Every text it writes and
 * every circle it draws is kept, so a test can read all of them and not just the ones it
 * thought of. Ground is at sea level with no buildings, and nothing reaches the network.
 */
import { readdirSync } from 'node:fs';
import { mock } from 'node:test';

/** What each outside service answers. A test may replace any of them. */
const empty = () => new Response(JSON.stringify({ elements: [] }));
export const services = {
  's3.amazonaws.com': () => new Response('tile'),
  'api.open-meteo.com': () => new Response(JSON.stringify({ hourly: { time: ['2027-08-02T09:00'], cloud_cover: [40] } })),
  'nominatim.openstreetmap.org': () => new Response('[]'),
  'overpass-api.de': empty,
  'overpass.kumi.systems': empty,
};
/** A service that takes the call and never answers. */
export const silence = () => new Promise(() => {});
/** Requests for the visitor's location, answered when the test says so: { found, refused }. */
export const locations = [];
/** Every address the page asked for. */
export const asked = [];
/** The page's own time limits run this many times faster, so a test of them needn't last as long. */
export const clock = { haste: 1 };

const written = [];
const circles = [];
const wait = () => new Promise(resolve => setImmediate(resolve));

const context = new Proxy({}, {
  get: (own, key) => own[key] ?? (key === 'createLinearGradient' || key === 'createRadialGradient'
    ? () => ({ addColorStop() {} }) : () => {}),
  set: (own, key, value) => { own[key] = value; return true; },
});
let circle;
context.beginPath = () => { circle = undefined; };
context.arc = (x, y, r) => { circle = { x, y, r }; };
context.fill = () => { if (circle) circles.push(circle); };
context.fillText = text => written.push(String(text));

function element(name) {
  const own = { hidden: false, value: '', textContent: '', innerHTML: '', dataset: {}, relList: { supports: () => true } };
  const listeners = {};
  return new Proxy(own, {
    get(_, key) {
      if (key in own) return own[key];
      if (key === 'fire') return (type, event = {}) => Promise.all((listeners[type] ?? []).map(f => f({ preventDefault() {}, ...event })));
      if (key === 'addEventListener') return (type, f) => (listeners[type] ??= []).push(f);
      if (key === 'querySelectorAll') return () => [];
      if (key === 'getBoundingClientRect') return () => ({ top: 0, bottom: 0 });
      if (key === 'getContext') return () => context;
      if (key === 'captureStream') return () => ({ getTracks: () => [] });
      if (key === 'focus') return () => { document.activeElement = $(name); };
      if (key === 'requestSubmit') return () => $(name).fire('submit');
      if (key === 'clientWidth') return 390;
      if (key === 'clientHeight') return 300;
      return key === 'then' ? undefined : () => {};
    },
    set(_, key, value) {
      own[key] = value;
      if (key === 'textContent') own.innerHTML = value;
      // A slider's position is a value too, but nobody reads it. Outputs are named *-label and *-out.
      const read = ['textContent', 'innerHTML', 'download', 'title'].includes(key) || (key === 'value' && /-(label|out)$/.test(name));
      if (read) written.push(`${value}`);
      return true;
    },
  });
}

const elements = new Map();
const $ = selector => elements.get(selector) ?? elements.set(selector, element(selector)).get(selector);
const windowEvents = {};
const tickers = [];
let painting = [];

/** Run whatever waits for the next painted frame. `at` is the clock the animation sees. */
function paint(at = performance.now()) {
  const due = painting;
  painting = [];
  for (const f of due) f(at);
  return due.length;
}

export async function openPage() {
  mock.timers.enable({ apis: ['Date'], now: new Date('2027-08-01T12:00Z') });
  $('#zoom').value = '36';
  const town = element('button');
  const location = { hash: '', search: '', hostname: 'planner.test', pathname: '/', get href() { return 'https://planner.test/' + this.hash; } };
  const globals = {
    location,
    history: { replaceState: (_, __, url) => { location.hash = url; } },
    window: {
      devicePixelRatio: 1,
      addEventListener: (type, f) => (windowEvents[type] ??= []).push(f),
      setTimeout: f => tickers.push(f),
      clearTimeout() {},
    },
    document: {
      documentElement: { hasAttribute: () => false },
      querySelector: selector => (selector === '#sort' ? null : $(selector)),
      querySelectorAll: selector => selector === '[data-town]' ? [town] : [],
      getElementById: () => null,
      getElementsByTagName: () => [],
      createElement: element,
      head: { appendChild() {} },
    },
    navigator: {
      share: async data => { written.push(data.title, data.url); },
      geolocation: { getCurrentPosition: (found, refused) => locations.push({ found: (latitude, longitude) => found({ coords: { latitude, longitude } }), refused }) },
    },
    requestAnimationFrame: f => painting.push(f),
    cancelAnimationFrame: () => { painting = []; },
    createImageBitmap: async () => ({ close() {} }),
    OffscreenCanvas: class {
      // Red 128 is exactly sea level in these terrain tiles.
      getContext() {
        return { drawImage() {}, getImageData: () => ({ data: Uint8Array.from({ length: 256 * 256 * 4 }, (_, i) => (i % 4 ? 0 : 128)) }) };
      }
    },
    MediaRecorder: class {
      static isTypeSupported() { return true; }
      start() {}
      stop() { this.ondataavailable({ data: new Blob(['film']) }); this.onstop(); }
    },
    fetch: async url => {
      asked.push(String(url));
      const service = services[new URL(url).hostname];
      if (!service) throw new Error('No such service: ' + url);
      return service(url);
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  // The page clears up a saved video ten seconds later. The test run needn't wait for that.
  const later = setTimeout;
  globalThis.setTimeout = (f, ms, ...rest) => (ms >= 10_000 ? (clock.haste > 1 ? later(f, ms / clock.haste, ...rest) : later(f, ms, ...rest).unref()) : later(f, ms, ...rest));
  const main = readdirSync('dist/assets').find(name => /^main-.*\.js$/.test(name));
  await import(new URL('../dist/assets/' + main, import.meta.url));

  const slide = async (name, value) => {
    $(name).value = String(value);
    await $(name).fire('input');
    paint();
  };
  const page = {
    paint,
    scroll(distance) {
      window.scrollY += distance;
      for (const f of windowEvents.scroll ?? []) f();
    },
    town: name => { town.dataset.town = name; return town.fire('click'); },
    report: () => $('#report').innerHTML,
    label: () => $('#time-label').value,
    slide,
    async go(lat, lng) {
      location.hash = `#lat=${lat}&lng=${lng}&exact=1`;
      for (const f of windowEvents.hashchange) f();
      for (let i = 0; !/No buildings mapped/.test(page.report()); i++) {
        if (i > 5000) throw new Error('No answer for ' + location.hash + ': ' + page.report());
        await wait();
      }
      paint();
    },
    /** Type into the box and press Check. */
    async search(text) {
      $('#place-search').value = text;
      await $('#search-form').fire('submit');
    },
    /** The places on offer, and pressing one of them. */
    choices: () => ($('#search-choices').hidden ? [] : [...$('#search-choices').innerHTML.matchAll(/<button[^>]*>([^<]*)/g)].map(m => m[1])),
    choose: i => $('#search-choices').fire('click', { target: { dataset: { choice: String(i) } } }),
    press: (selector, dataset) => $(selector).fire('click', { target: { dataset } }),
    answer: () => $('#face-answer').innerHTML,
    picture: () => $('#hero-shadow').innerHTML,
    hint: () => $('#finder-hint').textContent,
    box: () => $('#place-search').value,
    type: text => { $('#place-search').value = text; return $('#place-search').fire('input'); },
    locate: () => $('#use-location').fire('click'),
    panels: () => !$('.layout').hidden,
    address: () => location.hash,
    open(hash) {
      location.hash = hash;
      for (const f of windowEvents.hashchange) f();
    },
    async until(ready, what) {
      const start = performance.now();
      while (!ready()) {
        if (performance.now() - start > 8000) throw new Error('Waited in vain for ' + what);
        await new Promise(resolve => later(resolve, 5));
      }
      paint();
    },
    /** Something this tall, this far in front of the visitor. */
    async obstruct(height, distance) {
      await slide('#nf-height', height);
      await slide('#nf-distance', distance);
    },
    steps: () => Number($('#time').max),
    /** The live line at a moment. */
    status(when) {
      mock.timers.setTime(+new Date(when));
      for (const f of tickers.splice(0)) f();
      return `${$('#status-headline').textContent} ${$('#status-detail').textContent}`;
    },
    /** Play the whole eclipse into the file the visitor downloads. */
    async saveVideo() {
      const pressed = performance.now();
      await $('#record').fire('click');
      for (let i = 0; i <= 200; i++) paint(pressed + i * 101);
      while ($('#record').textContent !== 'Save video') await new Promise(resolve => setTimeout(resolve, 20));
    },
    share: () => $('#share').fire('click'),
    findBest: () => $('#find-best').fire('click'),
    /** Everything written since the last call. */
    texts: () => written.splice(0),
    /** The Sun and the Moon on it, for each time they were drawn since the last call. */
    discs() {
      const all = circles.splice(0);
      return all.slice(1).map((moon, i) => ({ sun: all[i], moon }))
        .filter(({ sun, moon }) => moon.r / sun.r > 0.9 && moon.r / sun.r < 1.2);
    },
  };
  return page;
}
