/**
 * The pages around the planner: every face is the same site, so every face must keep the same
 * promises. These read the pages as the generator writes them, so no build is needed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { calendars } from '../site/blocks.ts';
import { calendar } from '../site/calendar.ts';
import { litSun } from '../site/answer.ts';
import { eyeRule, eyeWords } from '../site/eyes.ts';
import { ADVICE_READ, day, expiryScript, READ, stale, travelWarning, WARNINGS } from '../site/facts.ts';
import { visible, withoutAdviceFacts } from './read.mjs';
import { site } from '../site/model.ts';
import { context, document, loadFace, pages, FACES } from '../site/render.ts';

const s = site();
const built = Object.fromEntries(FACES.map(id => {
  const face = loadFace(id);
  const ctx = context(face, false);
  const all = pages(face, ctx);
  return [id, { face, all, html: Object.fromEntries(all.map(p => [p.path, document(face, p, ctx)])) }];
}));
const files = new Set(Object.keys(calendars(s)));
const TRUST = ['about.html', 'contact.html', 'privacy.html', 'how-we-check.html', 'report-a-mistake.html'];
const town = name => s.all.find(p => p.name === name);

/** Where a link on a page leads, as a path from the top of the site. */
function target(from, href) {
  const url = new URL(href, `https://site.test/${from}`);
  return url.origin === 'https://site.test' ? decodeURIComponent(url.pathname.slice(1)) || 'index.html' : null;
}
const links = html => [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(m => m[1].replaceAll('&amp;', '&'));

for (const id of FACES) {
  const { face, all, html } = built[id];
  const open = all.filter(p => !p.hidden);

  test(`${id}: every page has its own title, a description and British English`, () => {
    const titles = open.map(p => p.title);

    assert.equal(new Set(titles).size, titles.length);
    for (const p of all) {
      assert.ok(p.title.length <= 60, `${p.path}: "${p.title}" is ${p.title.length} long`);
      assert.ok(p.description.length >= 50, `${p.path}: description too short`);
      assert.match(html[p.path], /<html lang="en-GB"/);
      assert.doesNotMatch(html[p.path], /\b(color|center|gray|favorite)\b(?![-:;"=.(])/, p.path);
    }
  });

  test(`${id}: every open page carries search labels that parse, and a canonical address`, () => {
    for (const p of open) {
      const labels = [...html[p.path].matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));

      assert.ok(labels.length >= 1, p.path);
      for (const label of labels) assert.equal(label['@context'], 'https://schema.org');
      assert.match(html[p.path], /<link rel="canonical" href="https:\/\/eclipse\.hammantlabs\.com\//);
    }
    for (const p of all.filter(x => x.hidden)) assert.match(html[p.path], /<meta name="robots" content="noindex">/);
  });

  test(`${id}: every link inside the site leads to a page or a file that is written`, () => {
    const known = new Set([...all.map(p => p.path), ...files, '2026/', 'index.html']);

    for (const p of all.filter(x => x.kind !== 'notfound')) {
      for (const href of links(html[p.path])) {
        const to = target(p.path, href);
        if (to !== null) assert.ok(known.has(to), `${p.path} links to ${href}`);
      }
    }
  });

  test(`${id}: about, contact, privacy, how we check and report a mistake are one tap from every page`, () => {
    for (const p of all) {
      const here = new Set(links(html[p.path]).map(h => (p.kind === 'notfound' ? h : target(p.path, h))));
      for (const t of TRUST) assert.ok(here.has(t), `${p.path} has no link to ${t}`);
    }
  });

  test(`${id}: the contact page gives an email address and no street address or telephone number`, () => {
    const page = html['contact.html'];

    assert.match(page, /mailto:hello@hammantlabs\.com/);
    assert.match(page, /ROLOZOLO LTD/);
    assert.doesNotMatch(page, /href="tel:|\+44|\b0\d{3,4} ?\d{3} ?\d{3,4}\b|[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}\b/);
  });

  test(`${id}: every place page gives its answer, who says so and the day it was read`, () => {
    for (const p of all.filter(x => x.kind === 'place')) {
      const page = html[p.path];

      assert.equal(page.replace(/<script[\s\S]*?<\/script>/g, '').match(/data-answer/g)?.length, 1, p.path);
      assert.match(page, /data-fact data-source="https?:\/\/[^"]+" data-read="\d{4}-\d\d-\d\d" data-lasts="\d+"/, p.path);
      assert.match(page, new RegExp(`<a href="https://[^"]+">[^<]+</a>, (?:[a-z ]+, )?read ${day(READ)}`), p.path);
      assert.ok(page.includes(`calendar/${p.place.slug}.ics`), p.path);
    }
  });

  test(`${id}: travel advice is a link to the Foreign Office with its day, and its warnings are dated facts`, () => {
    for (const p of all) {
      assert.doesNotMatch(withoutAdviceFacts(html[p.path]), /essential travel only|do not travel|avoid all travel|against all (but essential )?travel/i, p.path);
    }
    assert.match(html['places/tripoli.html'], new RegExp(`href="https://www\\.gov\\.uk/foreign-travel-advice/libya">[^<]+</a>, read ${day(ADVICE_READ)}`));
    assert.doesNotMatch(html['places/london.html'], /foreign-travel-advice/);
  });

  test(`${id}: a town that misses the dark is shown the nearest one that gets it, beside its answer`, { skip: id === 'plain' }, () => {
    for (const name of ['Granada', 'Tripoli', 'Seville']) {
      const page = html[`places/${town(name).slug}.html`];
      const line = page.match(/<p class="nearest">(.*?)<\/p>/s)?.[1] ?? '';
      const near = s.all.find(p => p.name === town(name).nearest.place.name);

      assert.ok(line.startsWith(`The nearest town on our list that goes dark is <a href="${near.slug}.html">${near.name}</a>`), `${name}: ${line}`);
    }
    assert.doesNotMatch(html['places/tarifa.html'], /class="nearest"/);
    assert.doesNotMatch(html['places/london.html'], /class="nearest"/);
  });

  test(`${id}: the list of Foreign Office pages is one dated fact that leaves together`, () => {
    const front = html['index.html'];
    const list = front.split('<ul class="advice-links">')[1].split('</ul>')[0];

    assert.equal(front.match(new RegExp(`data-fact data-source="https://www\\.gov\\.uk/foreign-travel-advice" data-read="${ADVICE_READ}" data-lasts="31" data-gone="[^"]+"`, 'g')).length, 1);
    assert.equal(list.match(/href="https:\/\/www\.gov\.uk\/foreign-travel-advice\/[a-z-]+"/g).length, 12);
    assert.doesNotMatch(list, /data-fact/);
  });

  test(`${id}: the front page leads to every place and uses no dots or arrows as decoration`, () => {
    const front = html['index.html'];
    const places = new Set(links(front).filter(h => h.startsWith('places/')));

    assert.equal(places.size, s.all.length);
    assert.doesNotMatch(front.replace(/<script[\s\S]*?<\/script>/g, ''), / · |→|←|➜|»/);
    assert.ok(face.promise.split(' ').length <= 8);
  });

  test(`${id}: the page for a wrong address says so and offers every place`, () => {
    const page = html['404.html'];

    assert.match(page, /<base href="\/">/);
    assert.match(page, /no page at this address/i);
    assert.equal(new Set(links(page).filter(h => h.startsWith('places/'))).size, s.all.length);
  });

  test(`${id}: no fact is still standing 401 days after it was read, and the rule about eyes never leaves`, () => {
    const facts = factsOf(html['places/tarifa.html']);

    expire(facts, Date.parse(ADVICE_READ) + 401 * 86_400_000);

    assert.ok(facts.length >= 4);
    for (const f of facts) {
      assert.notEqual(f.textContent, 'as written');
      assert.ok('data-out' in f.attrs);
      assert.equal('data-answer' in f.attrs, false);
      assert.deepEqual(f.kept, f.keep);
    }
    assert.ok(facts.some(f => f.keep.length), 'the answer holds the rule');
  });

  test(`${id}: a fact read today is left alone`, () => {
    const facts = factsOf(html['places/tarifa.html']);

    expire(facts, Date.parse(ADVICE_READ) + 86_400_000);

    for (const f of facts) assert.equal(f.textContent, 'as written');
  });

  test(`${id}: the rule about eyes stands beside every answer and on the front page, dated by nothing`, () => {
    for (const p of all.filter(x => x.kind === 'place')) {
      const total = p.place.answer.kind === 'total';
      const answer = html[p.path].slice(html[p.path].indexOf('data-answer>'));

      assert.ok(answer.includes(eyeRule(total)), p.path);
      assert.ok(answer.indexOf('class="eyes"') < 900, `${p.path}: the rule is not beside the answer`);
      assert.ok(!html[p.path].includes(eyeRule(!total)), p.path);
    }
    const front = html['index.html'];
    assert.ok(front.includes(eyeRule(true)));
    assert.ok(front.indexOf('class="eyes"') < front.indexOf('id="safety"'), 'not only at the foot');
    for (const page of [front, html['2026/index.html']]) {
      const safety = page.split('id="safety"')[1].split('</section>')[0];
      assert.match(safety, /<div data-keep>/);
      assert.doesNotMatch(safety, /data-fact/);
      assert.match(safety, /href="https:\/\/science\.nasa\.gov\/eclipses\/safety\/"/);
    }
  });

  test(`${id}: nothing invites anybody to look because of a drawing, a clock or the colander`, () => {
    for (const p of all) {
      const said = visible(html[p.path]);

      assert.doesNotMatch(said, /look up(?! (your|a) )|you can look|look (to the|east|west|north|south)|good to a few seconds|(take|come) off (at|when the (little|clock))|put the colander down/i, p.path);
      // Taking glasses off is spoken of in the rule itself, and where something is said to be no guide to it.
      for (const [sentence] of said.matchAll(/[^.]*\b(?:glasses|they)\b[^.]*\boff\b[^.]*\./g)) {
        assert.match(sentence, /Only inside the path of totality, and only while the Moon covers the Sun’s bright face completely, may they come off|When to take your glasses off|never use (a time from this page|it or its clock)/i, `${p.path}: ${sentence}`);
      }
    }
  });

  test(`${id}: the rule is the same words wherever it stands, and nothing says a dark filter is proof`, () => {
    for (const p of all) {
      for (const [rule] of html[p.path].matchAll(/<p class="eyes"[\s\S]*?<\/p>/g)) assert.ok([eyeRule(true), eyeRule(false)].includes(rule), p.path);
      assert.doesNotMatch(visible(html[p.path]), /nothing else tells you|no longer see any/i, p.path);
    }
    for (const path of ['index.html', '2026/index.html']) assert.match(visible(html[path]), /A cloud can hide the Sun from you in a partial phase too/);
  });

  test(`${id}: beside every length stands how far it can be out`, () => {
    for (const p of all.filter(x => x.kind === 'place' && x.place.answer.kind === 'total')) {
      const near = p.place.name === 'Sana’a';
      assert.match(visible(html[p.path]), near ? /Totality here can be about 35 seconds shorter than we say/ : /How long totality lasts can be 10 seconds out/, p.path);
      assert.match(`${p.title} ${p.description}`, /about \d+ ?m/, p.path);
    }
    assert.match(visible(html['index.html']), /A length of totality can be 10 seconds out, and about 35 seconds too long within 50 km of the southern edge/);
  });

  test(`${id}: a search label promises no kind of eclipse at the edge`, () => {
    const name = path => html[path].match(/"@type":"WebPage","name":"([^"]*)"/)[1];
    assert.match(name('places/tripoli.html'), /On the edge/);
    assert.doesNotMatch(name('places/tripoli.html'), /total|partial/i);
    assert.match(name('places/tarifa.html'), /Total from about 10:44/);
    assert.match(name('places/granada.html'), /Partial/);
  });

  test(`${id}: the 2026 page isn’t shared with a picture of 2027`, () => {
    assert.match(html['2026/index.html'], /og:image" content="[^"]*\/icon-512\.png"/);
    assert.doesNotMatch(html['2026/index.html'], /(share|eclipse-2027)\.png/);
    assert.match(html['index.html'], /og:image" content="[^"]*\/(share|eclipse-2027)\.png"/);
  });

  test(`${id}: once their readings are too old, How we check keeps no comparison and no animals`, () => {
    const page = html['how-we-check.html'];
    const left = visible(page.replace(/<(p|div)\b[^>]*\bdata-fact\b[\s\S]*?<\/\1>/g, ''));
    assert.match(visible(page), /13 seconds before NASA/);
    assert.doesNotMatch(left, /\d+ seconds|6 minutes|3 km to spare|crickets/);
    assert.match(left, /never use a time from this page to decide when to take glasses off/);
  });

  test(`${id}: every time is called an estimate, with a margin`, () => {
    for (const p of all.filter(x => x.kind === 'place')) {
      const { dark, margin } = p.place.answer;
      const text = visible(html[p.path]);
      assert.ok(text.includes(`allow ${margin} seconds either way`), p.path);
      assert.ok(text.includes(`rounded down to the minute, so allow ${margin + 60} seconds either way`), p.path);
      if (!dark) {
        assert.match(text, /nearest minute/, p.path);
        assert.ok(text.includes(`allow ${margin + 30} seconds either way`), p.path);
      }
    }
    assert.equal(town('Sana’a').answer.margin, 30);
    assert.match(visible(html['index.html']), /15 seconds either way.*30 within 50 km of the edge/);
    assert.match(visible(html['index.html']), /nearest minute.*45 seconds either way.*60 within 50 km of the edge/);
    assert.match(visible(html['index.html']), /rounded down to the minute.*75 seconds either way.*90 within 50 km of the edge/);
  });

  test(`${id}: where the Foreign Office advises against going, the page says that first`, () => {
    for (const name of Object.keys(WARNINGS)) {
      const page = html[`places/${town(name).slug}.html`];
      const main = visible(page.split('<main>')[1]);

      assert.ok(main.startsWith(WARNINGS[name].words), main.slice(0, 120));
      assert.match(page, new RegExp(`class="warning" data-fact data-source="https://www\\.gov\\.uk/foreign-travel-advice/[a-z-]+" data-read="${ADVICE_READ}" data-lasts="31" data-gone="`));
    }
    for (const p of s.all.filter(x => !WARNINGS[x.name])) assert.doesNotMatch(html[p.path], /class="warning"/, p.name);
  });

  test(`${id}: nobody is told to book anything, or sent to a town under a warning`, () => {
    for (const p of all) {
      assert.doesNotMatch(visible(html[p.path]), /\bbook\b/i, p.path);
      const near = html[p.path].match(/nearest town on our list that goes dark is <a[^>]*>([^<]+)/)?.[1];
      assert.ok(!near || !WARNINGS[near], `${p.path} points to ${near}`);
    }
  });

  test(`${id}: the 2026 page names its own day at the top`, { skip: id === 'plain' }, () => {
    const top = visible(html['2026/index.html'].split('<header')[1].split('</header>')[0]);

    assert.match(top, /12 August 2026/);
    assert.doesNotMatch(top, /2027/);
  });

  test(`${id}: the page for a wrong address says where the site starts before any address that needs to know`, () => {
    const page = html['404.html'];

    assert.ok(page.indexOf('<base href="/">') < page.search(/\b(href|src)="(?!\/")/));
    assert.equal(page.match(/<base/g).length, 1);
  });
}

/** The dated facts of a page, with just enough of an element for the expiry script. */
function factsOf(page) {
  return [...page.matchAll(/<(\w+)\b([^>]*\bdata-fact\b[^>]*)>/g)].map(m => {
    const attrs = Object.fromEntries([...m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(a => [a[1], a[2] ?? '']));
    const inside = page.slice(m.index, page.indexOf(m[1] === 'div' ? '\n      </div>' : `</${m[1]}>`, m.index));
    const kept = [];
    return {
      attrs, textContent: 'as written', kept, keep: inside.match(/<p class="eyes" data-keep>/g) ?? [],
      getAttribute: k => attrs[k] ?? null,
      setAttribute: (k, v) => { attrs[k] = v; },
      removeAttribute: k => { delete attrs[k]; },
      querySelectorAll() { return this.keep; },
      appendChild: child => kept.push(child),
    };
  });
}

/** Run the page's own expiry script as if it were `now`. */
function expire(facts, now) {
  vm.runInNewContext(expiryScript(), {
    Date: { now: () => now, UTC: Date.UTC }, setInterval() {},
    document: { readyState: 'complete', querySelectorAll: () => facts.filter(f => !('data-out' in f.attrs)), addEventListener() {} },
  });
}

test('a page left open lets go of a fact when its time comes', () => {
  const facts = factsOf('<p data-fact data-source="x" data-read="2026-12-24" data-lasts="31">');
  const later = [];
  const clock = { now: Date.parse('2026-12-24') };
  vm.runInNewContext(expiryScript(), {
    Date: { now: () => clock.now, UTC: Date.UTC }, setInterval: f => later.push(f),
    document: { readyState: 'complete', querySelectorAll: () => facts, addEventListener() {} },
  });
  assert.equal(facts[0].textContent, 'as written');

  clock.now += 32 * 86_400_000;
  later[0]();

  assert.match(facts[0].textContent, /We last read this on 24 December 2026/);
});

test('a warning too old to repeat turns into a request to read the page itself', () => {
  const late = Date.parse(ADVICE_READ) + 32 * 86_400_000;

  assert.match(travelWarning('Sana’a', Date.parse(ADVICE_READ)), /advises against all travel to Yemen/);
  assert.doesNotMatch(travelWarning('Sana’a', late), /advises against/);
  assert.match(travelWarning('Sana’a', late), /gov\.uk\/foreign-travel-advice\/yemen/);
  assert.equal(travelWarning('Tarifa'), '');
});

test('the release check knows which readings are too old', () => {
  assert.deepEqual(stale(Date.parse(ADVICE_READ)), []);
  const january = stale(Date.parse(ADVICE_READ) + 32 * 86_400_000).map(x => x.url);

  assert.ok(january.includes('https://www.gov.uk/foreign-travel-advice/yemen'));
  assert.ok(!january.some(url => url.includes('nasa.gov')));
});

test('Privacy names every service the code calls, how exactly, and the counter only when it is on', () => {
  const face = loadFace('a');
  const privacy = counts => { const ctx = context(face, counts); return visible(document(face, pages(face, ctx).find(p => p.path === 'privacy.html'), ctx)); };
  const code = ['dem', 'buildings', 'weather', 'main'].map(f => readFileSync(`src/${f}.ts`, 'utf8')).join('\n');
  const hosts = [...new Set([...code.matchAll(/https:\/\/([\w.-]+)\/(?!terrain-tiles)/g)].map(m => m[1]))].sort();
  const named = {
    'api.open-meteo.com': 'Open-Meteo', 'nominatim.openstreetmap.org': 'Nominatim', 'overpass-api.de': 'overpass-api.de',
    'overpass.kumi.systems': 'overpass.kumi.systems', 's3.amazonaws.com': 'AWS Terrain Tiles', 'tiles.openfreemap.org': 'OpenFreeMap', 'registry.opendata.aws': 'AWS Terrain Tiles',
  };

  for (const host of hosts) assert.ok(named[host] && privacy(false).includes(named[host]), `${host} is not on the Privacy page`);
  assert.match(privacy(false), /even for a town from our list.*only asks for heights and buildings when you choose a precise spot/);
  assert.match(privacy(false), /coordinates, to about 10 metres/);
  assert.match(privacy(false), /coordinates, to about 1 kilometre/);
  assert.match(readFileSync('src/buildings.ts', 'utf8'), /lat\.toFixed\(4\)\},\$\{lng\.toFixed\(4\)\}\);\n/);
  assert.match(readFileSync('src/weather.ts', 'utf8'), /lat\.toFixed\(2\), longitude: lng\.toFixed\(2\)/);
  assert.match(privacy(false), /ask for another place of that name does the name go to the address service/);
  assert.match(privacy(false), /counts nothing/);
  assert.doesNotMatch(privacy(false), /PostHog/);
  assert.match(privacy(true), /PostHog, at eu\.i\.posthog\.com/);
  assert.doesNotMatch(privacy(true), /counts nothing|fetched from anybody else/);
});

test('the built counter and the built Privacy page say the same', { skip: !existsSync('dist/privacy.html') }, () => {
  const bundle = readFileSync('dist/index.html', 'utf8').match(/assets\/main-[\w-]+\.js/)[0];
  const counts = /\/i\/v0\/e\//.test(readFileSync(`dist/${bundle}`, 'utf8'));

  assert.equal(/PostHog/.test(readFileSync('dist/privacy.html', 'utf8')), counts);
  // Vite's .env files would switch on one and not the other.
  assert.match(readFileSync('vite.config.ts', 'utf8'), /envDir: false/);
  assert.doesNotMatch(readFileSync('src/analytics.ts', 'utf8'), /import\.meta\.env/);
});

test('each face draws the answer in its own way, from the same figures', () => {
  const [tarifa, london] = ['places/tarifa.html', 'places/london.html'];

  assert.match(built.a.html[tarifa], /class="shadow is-dark"/);
  assert.match(built.a.html[london], /class="shadow" [^>]*aria-label="The shadow of a colander in London at 10:00/);
  assert.equal(built.b.html[tarifa].match(/<span class="roman">I{1,3}V?<\/span> (First|Second|Third|Fourth)/g).length, 4);
  assert.equal(built.b.html[london].match(/<span class="roman">I{1,3}V?<\/span> (First|Second|Third|Fourth)/g).length, 2);
  assert.match(built.c.html[tarifa], /class="street is-night"/);
  assert.match(built.c.html[london], /class="street is-day"/);
  for (const id of ['plain', 'a', 'b', 'c']) {
    assert.ok(built[id].html[tarifa].includes('Total for about 4 min 41 s from about 10:44:59 CEST at the centre of Tarifa. Mid-eclipse at about 10:47 CEST.'), id);
  }
});

test('each face has its own stylesheet, fonts with their licences, icon and share picture', () => {
  for (const id of ['a', 'b', 'c']) {
    for (const file of ['face.css', 'icon.svg', 'favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'share.png']) {
      assert.ok(existsSync(`site/faces/${id}/public/${file}`), `${id}/${file}`);
    }
  }
  const names = FACES.map(id => built[id].face.name);
  assert.equal(new Set(names).size, names.length);
});

test('the lit part of the Sun: nothing when it is dark, the whole disc when the Moon is clear of it', () => {
  const tarifa = town('Tarifa').answer;
  const clear = { dark: false, moonX: 3, moonY: 0, moonR: 1.05, fraction: 0 };

  assert.equal(litSun(tarifa), '');
  assert.equal(litSun(clear), 'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0-1 0Z');
  assert.match(litSun(town('London').answer), /^M[-\d. ]+A1 1 0 [01] 1 [-\d. ]+A[\d.]+ [\d.]+ 0 [01] 0 [-\d. ]+Z$/);
});

test('the five moments of a place run in order, with the deepest in the middle', () => {
  for (const { name, answer: a } of s.all) {

    assert.equal(a.steps.length, 5);
    assert.equal(a.steps[2].clock, a.maxClock, name);
    assert.equal(a.steps[2].dark, a.dark, name);
    assert.deepEqual([...a.steps].map(x => x.clock).sort(), a.steps.map(x => x.clock), name);
  }
});

test('Morocco’s clock is called GMT, Spain’s CEST', () => {
  assert.equal(town('Tangier').answer.zoneName, 'GMT');
  assert.equal(town('Tarifa').answer.zoneName, 'CEST');
});

test('calendar files: one for the day and one for booking, for every place', () => {
  const all = calendars(s);

  for (const p of s.all) {
    for (const path of [`calendar/${p.slug}.ics`, `calendar/${p.slug}-before.ics`]) {
      const body = all[path];
      assert.ok(body, path);
      assert.ok(body.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'), path);
      assert.ok(body.endsWith('END:VCALENDAR\r\n'), path);
      assert.equal(body.replaceAll('\r\n', '').includes('\n'), false, path);
      for (const line of body.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, `${path}: ${line}`);
      assert.equal(body.match(/BEGIN:VEVENT/g).length, body.match(/END:VEVENT/g).length);
      // A whole-day entry shows all day. Only the eclipse itself rings.
      assert.equal(/BEGIN:VALARM/.test(body), !path.endsWith('-before.ics'), path);
    }
  }
  assert.match(all['calendar/tarifa.ics'], /DTSTART:20270802T074048Z/);
  assert.match(all['calendar/tarifa.ics'], /SUMMARY:Total eclipse in Tarifa: about 4 min 41 s from about 10:44:59/);
  assert.match(all['calendar/granada-before.ics'], /DTSTART;VALUE=DATE:20270202/);
  const flat = body => body.replace(/\r\n /g, '').replace(/\\,/g, ',');
  for (const [path, body] of Object.entries(all)) {
    const changed = ['calendar/eclipse-2027.ics', 'calendar/decide-by.ics'].includes(path) ? '20261224' : '20261230';
    assert.ok(body.includes('DTSTAMP:' + changed + 'T000000Z'), path);
    assert.doesNotMatch(body, /METHOD:/, path);
    assert.doesNotMatch(flat(body), /\bbook\b/i, path);
    assert.ok(flat(body).includes('https://science.nasa.gov/eclipses/safety/'), path);
  }
  assert.ok(flat(all['calendar/eclipse-2027.ics']).includes(eyeWords(true)));
  // The live forecast is in the planner, not on the town's own page.
  for (const p of s.all) {
    const forecast = flat(all[`calendar/${p.slug}-before.ics`]).split('BEGIN:VEVENT').find(e => e.includes('forecast-'));
    assert.ok(forecast.includes(`https://eclipse.hammantlabs.com/#lat=${p.lat}&lng=${p.lng}`), p.name);
  }
  assert.match(flat(all['calendar/sana-a.ics']), /Totality here can be about 35 seconds shorter than we say/);
  assert.match(flat(all['calendar/sana-a-before.ics']), /Totality here can be about 35 seconds shorter than we say/);
  for (const p of s.route) {
    const before = flat(all[`calendar/${p.slug}-before.ics`]);
    assert.match(before, /SUMMARY:Check travel advice and decide where to watch\r\n/, p.name);
    assert.match(before, /https:\/\/www\.gov\.uk\/foreign-travel-advice\/[a-z-]+/, p.name);
    assert.ok(flat(all[`calendar/${p.slug}.ics`]).includes(eyeWords(p.answer.dark).replaceAll(';', '\\;')), p.name);
  }
});

test('a calendar file escapes commas and folds long lines', () => {
  const body = calendar([{ uid: 'x@example.test', start: '2027-08-02', summary: 'One, two; three', description: 'word '.repeat(40).trim() }], '2026-12-23');
  const lines = body.split('\r\n');

  assert.ok(lines.includes('SUMMARY:One\\, two\\; three'));
  assert.ok(lines.some(line => line.startsWith(' ')));
  for (const line of lines) assert.ok(Buffer.byteLength(line) <= 75);
});

test('Bring a Colander puts the short search notice after the answer and links to the full details', () => {
  const front = built.a.html['index.html'];
  const notice = front.match(/<p class="privacy" id="search-privacy">([^\n]+?)<\/p>/);
  assert.ok(notice.index > front.indexOf('id="face-answer"'));
  assert.match(notice[1], /OpenStreetMap.*house number.*exact spot/);
  assert.match(notice[1], /href="privacy.html"/);
  assert.match(visible(built.a.html['privacy.html']), /town from our own list.*another place of that name.*OpenStreetMap’s address service.*names and your house number/);
});

test('the colander gives the punched figure one visible, accessible duration', () => {
  const figure = built.a.html['places/luxor.html'].match(/class="figure">([\s\S]*?)<\/div>/)[1];

  assert.equal(visible(figure), '6 min 25 s of darkness');
  assert.match(figure, /<svg [^>]*aria-hidden="true"/);
  assert.doesNotMatch(figure, /aria-label=/);
});

test('the colander offers a town to try under the search box', () => {
  const finder = built.a.html['index.html'].split('</form>')[1].split('</section>')[0];

  assert.match(finder, /<button [^>]*data-town="Luxor"[^>]*>Try Luxor<\/button>/);
  assert.match(visible(finder), /kitchen colander.*hundreds of little suns with a bite out of them/);
});

test('the colander names the planning dates in each download', () => {
  const files = calendars(s);
  for (const p of s.all) {
    const words = visible(built.a.html[p.path].split('class="remind">')[1].split('</section>')[0]);
    const dates = [...files['calendar/' + p.slug + '-before.ics'].matchAll(/DTSTART;VALUE=DATE:(\d{4})(\d{2})(\d{2})/g)];

    assert.match(words, /Save the eclipse day/, p.name);
    assert.equal(dates.length, 3, p.name);
    assert.match(words, /Save three planning dates/, p.name);
    for (const [, year, month, date] of dates) assert.ok(words.includes(day([year, month, date].join('-')).replace(' 2027', '')), p.name);
    assert.doesNotMatch(words, /Decide by/);
  }
});

test('partial eclipse calendar summaries use the coverage and local time from the answer', () => {
  const files = calendars(s);
  for (const { slug, answer } of s.all.filter(p => p.answer.kind === 'partial')) {
    const file = files['calendar/' + slug + '.ics'].replace(/\r\n /g, '');
    const summary = file.match(/^SUMMARY:(.+)$/m)[1];
    assert.ok(summary.includes(answer.covered + ' covered at about ' + answer.maxClock + ' ' + answer.zoneName), summary);
  }
});
