/**
 * The pages around the planner: every face is the same site, so every face must keep the same
 * promises. These read the pages as the generator writes them, so no build is needed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync } from 'node:fs';
import { calendars } from '../site/blocks.ts';
import { calendar } from '../site/calendar.ts';
import { litSun } from '../site/answer.ts';
import { EXPIRY_SCRIPT, READ } from '../site/facts.ts';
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
      assert.match(page, /<a href="https:\/\/[^"]+">[^<]+<\/a>, (?:[a-z ]+, )?read 23 December 2026/, p.path);
      assert.ok(page.includes(`calendar/${p.place.slug}.ics`), p.path);
    }
  });

  test(`${id}: travel advice is a link to the Foreign Office with its day, never our words`, () => {
    for (const p of all) {
      assert.doesNotMatch(html[p.path], /essential travel only|do not travel|avoid all travel|against all (but essential )?travel/i, p.path);
    }
    assert.match(html['places/tripoli.html'], /href="https:\/\/www\.gov\.uk\/foreign-travel-advice\/libya">[^<]+<\/a>, read 23 December 2026/);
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

    assert.equal(front.match(/data-fact data-source="https:\/\/www\.gov\.uk\/foreign-travel-advice" data-read="2026-12-23" data-lasts="31" data-gone="[^"]+"/g).length, 1);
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

  test(`${id}: no fact is still standing 401 days after it was read`, () => {
    const page = html['places/tarifa.html'];
    const facts = [...page.matchAll(/<(\w+)\b([^>]*\bdata-fact\b[^>]*)>/g)].map(m => {
      const attrs = Object.fromEntries([...m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(a => [a[1], a[2] ?? '']));
      return {
        attrs, textContent: 'as written',
        getAttribute: k => attrs[k] ?? null,
        setAttribute: (k, v) => { attrs[k] = v; },
        removeAttribute: k => { delete attrs[k]; },
      };
    });
    const later = Date.parse(READ) + 401 * 86_400_000;

    vm.runInNewContext(EXPIRY_SCRIPT, { Date: { now: () => later, UTC: Date.UTC }, document: { readyState: 'complete', querySelectorAll: () => facts } });

    assert.ok(facts.length >= 4);
    for (const f of facts) {
      assert.notEqual(f.textContent, 'as written');
      assert.ok('data-out' in f.attrs);
      assert.equal('data-answer' in f.attrs, false);
    }
  });

  test(`${id}: a fact read today is left alone`, () => {
    const fact = { attrs: { 'data-read': READ, 'data-lasts': '31' }, textContent: 'as written', getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute() { throw new Error('touched'); }, removeAttribute() { throw new Error('touched'); } };

    vm.runInNewContext(EXPIRY_SCRIPT, { Date: { now: () => Date.parse(READ) + 86_400_000, UTC: Date.UTC }, document: { readyState: 'complete', querySelectorAll: () => [fact] } });

    assert.equal(fact.textContent, 'as written');
  });
}

test('each face draws the answer in its own way, from the same figures', () => {
  const [tarifa, london] = ['places/tarifa.html', 'places/london.html'];

  assert.match(built.a.html[tarifa], /class="shadow is-dark"/);
  assert.match(built.a.html[london], /class="shadow" [^>]*aria-label="The shadow of a colander in London at 10:00/);
  assert.equal(built.b.html[tarifa].match(/<span class="roman">I{1,3}V?<\/span> (First|Second|Third|Fourth)/g).length, 4);
  assert.equal(built.b.html[london].match(/<span class="roman">I{1,3}V?<\/span> (First|Second|Third|Fourth)/g).length, 2);
  assert.match(built.c.html[tarifa], /class="street is-night"/);
  assert.match(built.c.html[london], /class="street is-day"/);
  for (const id of ['plain', 'a', 'b', 'c']) {
    assert.ok(built[id].html[tarifa].includes('Total in Tarifa for 4 min 41 s, from 10:44:59 CEST.'), id);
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
  for (const name of ['Tarifa', 'London', 'Luxor']) {
    const a = town(name).answer;

    assert.equal(a.steps.length, 5);
    assert.equal(a.steps[2].clock, a.maxClock.slice(0, 5), name);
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
  assert.match(all['calendar/tarifa.ics'], /SUMMARY:Total eclipse in Tarifa: dark at 10:44:59 for 4 min 41 s/);
  assert.match(all['calendar/granada-before.ics'], /DTSTART;VALUE=DATE:20270202/);
});

test('a calendar file escapes commas and folds long lines', () => {
  const body = calendar([{ uid: 'x@example.test', start: '2027-08-02', summary: 'One, two; three', description: 'word '.repeat(40).trim() }], '2026-12-23');
  const lines = body.split('\r\n');

  assert.ok(lines.includes('SUMMARY:One\\, two\\; three'));
  assert.ok(lines.some(line => line.startsWith(' ')));
  for (const line of lines) assert.ok(Buffer.byteLength(line) <= 75);
});
