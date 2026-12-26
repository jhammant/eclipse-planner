/** Check the HTML after both Vite and the static page writer have run. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { longLength } from '../site/answer.ts';
import { day, expires, sources } from '../site/facts.ts';
import { ORIGIN, placeText, urlOf } from '../site/blocks.ts';
import { site } from '../site/model.ts';
import { visible } from './read.mjs';

const files = readdirSync('dist', { recursive: true }).filter(path => path.endsWith('.html'));
const read = path => readFileSync('dist/' + path, 'utf8');
const labels = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));

function field(html, name) {
  const matches = name === 'title' ? [...html.matchAll(/<title>(.*?)<\/title>/gs)]
    : [...html.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, 'g'))];
  assert.equal(matches.length, 1, name);
  return visible(matches[0][1]);
}

test('each built page has distinct, short eclipse wording in search, sharing and structured data', () => {
  const titles = new Set();
  const descriptions = new Set();
  assert.ok(files.includes('index.html') && files.includes('2026/index.html') && files.includes('404.html'));
  for (const path of files) {
    const html = read(path);
    const title = field(html, 'title');
    const description = field(html, 'description');

    for (const [value, limit, seen] of [[title, 60, titles], [description, 155, descriptions]]) {
      assert.match(value, /\beclipse\b/i, path);
      assert.ok(value.length <= limit, `${path} (${value.length}) ${value}`);
      assert.ok(!seen.has(value), `Duplicate on ${path} ${value}`);
      seen.add(value);
    }
    for (const service of ['og', 'twitter']) {
      assert.equal(field(html, service + ':title'), title, path);
      assert.equal(field(html, service + ':description'), description, path);
    }
    const data = labels(html);
    assert.doesNotMatch(JSON.stringify(data), /Event|"organizer"|"offers"|"isAccessibleForFree"/, path);
    if (path !== '404.html') {
      assert.equal(data[0].name, title, path);
      assert.equal(data[0].description, description, path);
      assert.equal(data[0].url, urlOf(path), path);
    }
  }
});

test('home links and bookmarks use the directory address', () => {
  for (const path of files) {
    const html = read(path);
    for (const [, href] of html.matchAll(/\bhref="([^"]*)"/g)) {
      const url = new URL(href, urlOf(path));
      if (url.origin === ORIGIN) assert.notEqual(url.pathname, '/index.html', path + ' ' + href);
    }
    assert.ok(!html.includes(ORIGIN + '/index.html'), path);
  }
});

test('every place is a published guide with breadcrumbs and the local estimate shown on the page', () => {
  const { all, eclipse } = site();
  assert.equal(files.filter(path => path.startsWith('places/')).length, all.length);
  for (const { path, name, answer } of all) {
    const html = read(path);
    const [page, trail] = labels(html);
    const body = visible(html.split('<body')[1]);
    const time = answer.dark ? answer.second.clock.slice(0, 5) : answer.maxClock;

    assert.equal(page['@type'], 'WebPage', path);
    assert.equal(page.publisher.name, 'Hammant Labs', path);
    assert.equal(trail['@type'], 'BreadcrumbList', path);
    assert.deepEqual(trail.itemListElement.map(i => i.item), [ORIGIN + '/', urlOf(path)]);
    assert.ok(page.name.startsWith(name + ' solar eclipse ' + eclipse.date.slice(0, 4)), path);
    assert.ok(body.includes(time), path);
    assert.ok(page.description.includes(day(eclipse.date)), path);
    if (answer.dark) assert.ok(page.description.includes('about ' + longLength(answer.seconds)), path);
    if (answer.kind === 'partial') assert.ok(page.description.includes(answer.covered.replace('>', 'over ')), path);
    for (const text of [page.name, page.description]) {
      assert.match(text, answer.dark ? /\btotal\b/i : answer.kind === 'edge' ? /edge|uncertain/i : /partial/i, path);
      assert.ok(text.includes('about ' + time), path);
      if (name === 'Tangier') {
        assert.match(text, /08:44/);
        assert.doesNotMatch(text, /09:44/);
      }
    }
  }
});

test('the date follows the planner and missing or expired estimates leave no figures', () => {
  const { all, eclipse } = site();
  const until = expires(sources.engine);
  const tarifa = all.find(p => p.name === 'Tarifa');
  const changed = placeText(tarifa, '2030-05-17', until);
  assert.match(changed.title, /solar eclipse 2030/);
  assert.match(changed.description, /17 May 2030/);

  for (const place of all) {
    const missing = { ...place, answer: { ...place.answer, second: null, maxClock: '' } };
    const fallback = placeText(place, eclipse.date, until + 1);
    assert.deepEqual(placeText(missing, eclipse.date, until), fallback);
    assert.deepEqual(placeText(place, '', until), fallback);
    for (const value of [fallback.title, fallback.description]) {
      assert.ok(value.includes(place.name));
      assert.match(value, /solar eclipse/);
      assert.doesNotMatch(value, /\d/);
    }
  }
});

test('a place left open retires the estimates from its head along with the answer', () => {
  const place = site().all.find(p => p.name === 'Tangier');
  const html = read(place.path);
  const script = html.match(/<script>(.*?Date\.now\(\).*?)<\/script>/s)[1];
  const until = expires(sources.engine);
  let now = until;
  let refresh;
  const data = { textContent: JSON.stringify(labels(html)[0]) };
  const meta = [...html.matchAll(/<meta ((?:name|property)="(?:description|(?:og|twitter):(?:title|description))") content="([^"]*)"/g)]
    .map(([, key, content]) => ({ key, content }));
  const document = {
    title: field(html, 'title'), readyState: 'complete', addEventListener() {},
    querySelector: selector => selector === 'script[type="application/ld+json"]' ? data : null,
    querySelectorAll: selector => meta.filter(m => selector.includes(m.key)),
  };

  vm.runInNewContext(script, { document, Date: { now: () => now }, setInterval(fn) { refresh = fn; } });
  assert.match(document.title, /08:44/);
  now++;
  refresh();

  const fallback = placeText(place, site().eclipse.date, now);
  assert.equal(document.title, fallback.title);
  assert.equal(meta.length, 5);
  for (const m of meta) assert.equal(m.content, m.key.includes('title') ? fallback.title : fallback.description);
  assert.equal(JSON.parse(data.textContent).name, fallback.title);
  assert.equal(JSON.parse(data.textContent).description, fallback.description);
});
