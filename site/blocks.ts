/**
 * The parts every face shares: the words that must be the same whoever draws the page.
 * A face decides where they stand and what stands beside them.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { duration, formatTime } from '../src/eclipse.ts';
import { estimate, lengthMargin, longLength, plainAnswer, toMinute, type Answer, type Contact } from './answer.ts';
import { calendar, calendarAdvice, type CalendarEvent } from './calendar.ts';
import { counter } from './counter.ts';
import { eyeRule, eyeWords, NASA_SAFETY } from './eyes.ts';
import { advice, ADVICE_READ, adviceCountries, cite, day, entry, expires, mark, READ, sources, WARNINGS, type Source } from './facts.ts';
import type { PlaceData, Site } from './model.ts';

export const ORIGIN = 'https://eclipse.hammantlabs.com';
export const MAIL = 'hello@hammantlabs.com';
export const REPO = 'https://github.com/jhammant/eclipse-planner';
/** The day we suggest deciding by: six months before. Nobody publishes one. */
export const DECIDE_BY = '2027-02-02';
export const GLASSES_BY = '2027-07-01';
export const FORECAST_FROM = '2027-07-27';

export interface Page {
  /** "index.html" for the front page, "places/tarifa.html", "2026/index.html". */
  path: string;
  kind: 'front' | 'place' | 'trust' | 'archive' | 'notfound';
  title: string;
  description: string;
  /** What goes inside <main>. */
  main: string;
  labels: object[];
  /** Loads the planner itself. */
  tool?: boolean;
  /** Kept out of search engines and out of the page list. */
  hidden?: boolean;
  place?: PlaceData;
}

/** "../" as often as the page is deep, so every link works under any address. */
export const rootOf = (path: string) => '../'.repeat(path.split('/').length - 1);
export const urlOf = (path: string) => `${ORIGIN}/${path.replace(/index\.html$/, '')}`;
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const read = (name: string) => readFileSync(fileURLToPath(new URL(`../src/${name}`, import.meta.url)), 'utf8');

/** The question box and the planner under it. `#face-answer` is where a face writes its own answer. */
export function spot(words: { placeholder?: string; button?: string; label?: string; answerFirst?: boolean; example?: string } = {}): string {
  let template = read('spot.html');
  let privacy = '';
  if (words.answerFirst) {
    // Keep the input still when typing removes the countdown for the old pin.
    template = template
      .replace(/(<div class="status"[^>]*>[\s\S]*?<\/div>)([\s\S]*?<\/section>)/, '$2\n    $1')
      .replace(/<p class="privacy" id="search-privacy">.*?<\/p>/, '');
    privacy = `<p class="privacy" id="search-privacy">OpenStreetMap gets searches for unlisted places and namesakes. Leave out names and your house number. Map, height, building and weather services get your area or exact spot. <a href="privacy.html">Privacy</a></p>`;
  }
  return template
    .replace('<div class="finder-actions">', `<div class="finder-actions">${words.example ?? ''}`)
    .replace('placeholder="Town or postcode"', `placeholder="${words.placeholder ?? 'Town or postcode'}"`)
    .replace('<label class="sr-only" for="place-search">Town, street or postcode</label>', `<label class="sr-only" for="place-search">${words.label ?? 'Town, street or postcode'}</label>`)
    .replace('<button type="submit" id="search-go">Check</button>', `<button type="submit" id="search-go">${words.button ?? 'Check'}</button>`)
    .replace('<div class="layout" hidden>', `<div id="face-answer" class="face-answer" aria-live="polite"></div>
    ${privacy}
    <div class="layout" hidden>`);
}

// ---------------------------------------------------------------- safety

/** Never a dated fact: this part may not leave a page, whatever the day and with or without scripts. */
export function safety(): string {
  return `<div data-keep>
  ${eyeRule(true)}
  <p>That rule is for a place inside the path. Outside it, and so everywhere in the UK, glasses stay on from start to finish.</p>
  <p>Use undamaged eclipse glasses marked <strong>ISO 12312-2</strong> from a reputable supplier for every partial phase. Sunglasses won’t protect you.</p>
  <p>A cloud can hide the Sun from you in a partial phase too, and through the glasses that looks the same as totality. A cloud or a moved hand also puts out the little suns under a colander. Our times are estimates, and our pictures are drawings.</p>
  <p>Supervise children. Never look through binoculars, a telescope or a camera wearing eclipse glasses. These instruments need special front filters. Without glasses, stand with your back to the Sun and project its image through a pinhole onto white card. Watch the card, never look through the hole.</p>
  <p class="source">Source: ${cite(sources.safety)}. This part stays on the page whatever the day.</p>
</div>`;
}

/** The rule again and what to buy, for a place page. The full text stays on the front page. */
export function safetyShort(a: Answer, r: string): string {
  return `${eyeRule(a.dark)}
  <p data-keep>Buy glasses marked ISO 12312-2 and check them for damage. Sunglasses won’t protect you. <a href="${r || './'}#safety">How to watch safely</a>. Source: ${cite(sources.safety)}.</p>`;
}

// ---------------------------------------------------------------- travel: links only

const GONE = (s: Source) => `${s.name}: ${s.url.replace('https://www.', '')} (not read by us lately)`;

/** One country's Foreign Office page, with the day we read it. */
export function adviceLink(country: string, text?: string): string {
  const s = advice(country);
  if (!s) return '';
  return `<span ${mark(s, GONE(s))}><a href="${s.url}">${text ?? s.name}</a>, read ${day(s.read)}</span>`;
}

const listed = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

export function travel(): string {
  const items = adviceCountries.map(c => `<li><a href="${advice(c)!.url}">${c === 'Chagos Islands' ? 'Chagos Islands (British Indian Ocean Territory)' : c}</a></li>`).join('\n    ');
  // One fact, so the whole list leaves together when nobody has opened the pages lately.
  return `<div ${mark(sources.adviceIndex, 'We have not opened the Foreign Office’s travel advice pages lately, so we no longer list them. Find the page for your country at gov.uk/foreign-travel-advice.')}>
  <p>Travel advice changes, so go by the Foreign Office’s own pages. These are the ones for every country under the path. We read each one on ${day(ADVICE_READ)}. Read them yourself before you pay and again before you leave. That day it advised against going to ${listed(Object.keys(WARNINGS))}, or against all but essential travel there. Each of those pages says so first.</p>
  <ul class="advice-links">
    ${items}
  </ul>
  <p>Start with the <a href="${sources.checklist.url}">Foreign Office travel checklist</a>, read ${day(READ)}.</p>
  </div>`;
}

/** For a place that misses totality: the nearest one on our list that gets it, as a link. The next step for somebody we can't promise the dark. */
export function nearestLine(p: PlaceData, link: (name: string) => string): string {
  const near = p.nearest;
  if (!near || p.inUK || p.answer.kind === 'total') return '';
  return `The nearest town on our list that goes dark is ${link(near.place.name)}, ${Math.round(near.km / 10) * 10} km to the ${near.compass}, for about ${near.length}.`;
}

// ---------------------------------------------------------------- what to do when

export function when(s: Site, r: string): string {
  const first = (name: string) => {
    const p = s.all.find(x => x.name === name)!;
    return formatTime(p.answer.first!.utc, p.zone);
  };
  const link = (x: Source, text: string) => `<a href="${x.url}">${text}</a>`;
  return `<ol class="when">
    <li ${mark(sources.passport, 'Passports: gov.uk/renew-adult-passport (not read by us lately)')}><strong>Now: passports.</strong> Check every passport against the entry rules of the country you’ll watch from:
      ${link(entry('Spain'), 'Spain')}, ${link(entry('Morocco'), 'Morocco')}, ${link(entry('Egypt'), 'Egypt')}. Renewing takes time: ${link(sources.passport, 'GOV.UK on renewing')}. Read ${day(READ)}.</li>
    <li><strong>By ${day(DECIDE_BY)}: check travel advice and decide where to watch.</strong> That is six months before, and it is our suggestion: nobody publishes a last day. Read the <a href="${sources.adviceIndex.url}">Foreign Office’s page</a> for the country first. A place well inside the band is safer than one near the edge, where a few kilometres decide between dark and not dark. <a href="${r}calendar/decide-by.ics">Put “decide by” in your calendar</a>.</li>
    <li ${mark(sources.insurance, 'Insurance: gov.uk/guidance/foreign-travel-insurance (not read by us lately)')}><strong>Before you pay for a trip: insurance.</strong> ${link(sources.insurance, 'GOV.UK on travel insurance')}, read ${day(READ)}.</li>
    <li data-keep><strong>By ${day(GLASSES_BY)}: glasses.</strong> Buy <a href="${r || './'}#safety">eclipse glasses marked ISO 12312-2</a> and check them for damage. They stay on for every partial phase.</li>
    <li><strong>From ${day(FORECAST_FROM)}: the forecast.</strong> Check your spot here. The hourly cloud forecast should show from that day, if the forecast service answers.</li>
    <li ${mark(sources.engine)}><strong>Monday 2 August: be in place early.</strong> The Moon first touches the Sun at about ${first('Tarifa')} in Tarifa and at about ${first('Luxor')} in Luxor, local time. <a href="${r}calendar/eclipse-2027.ics">Put the day in your calendar</a>.</li>
  </ol>`;
}

// ---------------------------------------------------------------- calendar files

const pageUrl = (p: PlaceData) => urlOf(p.path);
/** The planner itself, open at the town: the only place that shows the live forecast. */
const pinUrl = (p: PlaceData) => `${ORIGIN}/#lat=${p.lat}&lng=${p.lng}`;
const zoned = (c: Contact | null, a: Answer) => (c ? `${c.clock} ${a.zoneName}` : '');

function dayEvent(p: PlaceData): CalendarEvent {
  const a = p.answer;
  const summary = a.kind === 'total' ? `Total eclipse in ${p.name}: about ${a.length} from about ${zoned(a.second, a)}`
    : a.kind === 'edge' ? `Eclipse in ${p.name}: on the edge of the path, most covered at about ${a.maxClock} ${a.zoneName}`
    : `Partial eclipse in ${p.name}: ${a.covered} covered at about ${a.maxClock} ${a.zoneName}`;
  const lines = [
    eyeWords(a.dark),
    `Glasses marked ISO 12312-2. NASA on watching safely: ${NASA_SAFETY}`,
    `Local time in ${p.name} (${a.zoneName}). For the town centre at sea level. ${estimate(a)}`,
    `The Moon first touches the Sun: ${zoned(a.first, a)}.`,
    a.kind === 'total' ? `Totality: about ${zoned(a.second, a)} to ${zoned(a.third, a)}, about ${a.length}.` : `Most covered: ${a.maxClock} ${a.zoneName}, ${a.covered} of the Sun.`,
    a.kind === 'edge' ? 'This spot is too close to the edge of the path to promise totality.' : '',
    `Over: ${zoned(a.last, a)}.`,
    calendarAdvice(p.country),
    pageUrl(p),
  ];
  return {
    uid: `eclipse-2027-${p.slug}@eclipse.hammantlabs.com`, summary, description: lines.filter(Boolean).join('\n'),
    start: a.first!.utc, end: a.last!.utc, location: `${p.name}, ${p.country}`, url: pageUrl(p), alarms: [24 * 60, 60],
  };
}

const glasses = (who: string): CalendarEvent => ({
  uid: `eclipse-2027-glasses-${who}@eclipse.hammantlabs.com`, start: GLASSES_BY,
  summary: 'Buy eclipse glasses for 2 August 2027',
  description: `Glasses marked ISO 12312-2, from a reputable supplier. Check them for damage when they arrive.\n${NASA_SAFETY}`,
});
const forecast = (who: string, url: string, name?: string): CalendarEvent => ({
  uid: `eclipse-2027-forecast-${who}@eclipse.hammantlabs.com`, start: FORECAST_FROM,
  summary: `Look for the eclipse cloud forecast${name ? ` for ${name}` : ''}`,
  description: `Six days to go. The hourly cloud forecast for your spot should show from today, if the forecast service answers. If it doesn’t, try again later.\n${url}`,
});

/** The same words for every place abroad: we never tell anybody to book one. */
const DECIDE = 'Check travel advice and decide where to watch';

function beforeEvents(p: PlaceData): CalendarEvent[] {
  const later = [glasses(p.slug), forecast(p.slug, pinUrl(p), p.name)];
  const first = { uid: `eclipse-2027-decide-${p.slug}@eclipse.hammantlabs.com`, start: DECIDE_BY };
  if (p.inUK) return [{
    ...first, summary: `Choose where to watch the eclipse in ${p.name}`,
    description: `We suggest choosing a spot six months before the eclipse. Move this reminder if you like.\n${pageUrl(p)}`,
  }, ...later];
  const a = p.answer;
  const fcdo = advice(p.country)!;
  const why = a.kind === 'total' ? `You looked at ${p.name}, which gets about ${a.length} of totality. ${lengthMargin(a)}`
    : `${p.name} is not promised totality.${p.nearest ? ` ${p.nearest.place.name}, ${Math.round(p.nearest.km / 10) * 10} km to the ${p.nearest.compass}, gets about ${p.nearest.length}.` : ''}`;
  return [{
    ...first, summary: DECIDE,
    description: [`Read the Foreign Office’s advice for ${p.country} first: ${fcdo.url}`, why,
      'This day is our suggestion, six months before the eclipse of 2 August 2027. Nobody publishes a last day. Move it if you like.', 'Check every passport against the entry rules.', pageUrl(p)].filter(Boolean).join('\n'),
  }, ...later];
}

/** Every calendar file of the site, by its path. */
export function calendars(s: Site): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of s.all) {
    out[`calendar/${p.slug}.ics`] = calendar([dayEvent(p)], READ);
    out[`calendar/${p.slug}-before.ics`] = calendar(beforeEvents(p), READ);
  }
  out['calendar/eclipse-2027.ics'] = calendar([{
    uid: 'eclipse-2027-day@eclipse.hammantlabs.com', start: s.eclipse.date,
    summary: 'Solar eclipse: total from southern Spain to Somalia, partial in the UK',
    description: `Monday 2 August 2027. The Moon first touches the Sun at about 09:40 in southern Spain and 09:03 in London, local time. Check your own spot: ${ORIGIN}/\n${eyeWords(true)}\nOutside the path glasses stay on the whole time.\n${NASA_SAFETY}`,
    url: ORIGIN + '/', alarms: [24 * 60],
  }], READ);
  out['calendar/decide-by.ics'] = calendar([{
    uid: 'eclipse-2027-decide@eclipse.hammantlabs.com', start: DECIDE_BY,
    summary: DECIDE,
    description: `Read the Foreign Office’s advice for the country first: ${sources.adviceIndex.url}\nThis day is our suggestion, six months before the eclipse of 2 August 2027. Nobody publishes a last day. Compare places: ${ORIGIN}/\nCheck every passport against the entry rules.`,
    url: ORIGIN + '/',
  }, glasses('all'), forecast('all', ORIGIN + '/')], READ);
  return out;
}

/** The two links a place page offers. The wording is the face's. */
export function calendarHrefs(p: PlaceData, r: string) {
  return {
    day: `${r}calendar/${p.slug}.ics`,
    before: `${r}calendar/${p.slug}-before.ics`,
    beforeLabel: p.inUK ? `Glasses by ${day(GLASSES_BY).replace(' 2027', '')}` : `Decide by ${day(DECIDE_BY).replace(' 2027', '')}`,
  };
}

// ---------------------------------------------------------------- a place's own facts

export const hourWord = (h: number) => `${h} o’clock`;

/** One row for each moment, on the place's own clock. */
export function contactRows(a: Answer): { label: string; roman: string; c: Contact }[] {
  const rows: { label: string; roman: string; c: Contact | null }[] = [
    { label: a.cut === 'sunrise' ? 'Sunrise, already begun' : 'The Moon first touches the Sun', roman: 'I', c: a.first },
    { label: 'Totality begins', roman: 'II', c: a.second },
    { label: 'Totality ends', roman: 'III', c: a.third },
    { label: a.cut === 'sunset' ? 'Sunset, not yet over' : 'The Moon leaves the Sun', roman: 'IV', c: a.last },
  ];
  return rows.filter((row): row is { label: string; roman: string; c: Contact } => row.c !== null);
}

/** What 30 years of records say about the sky at that hour. */
export function skyRecord(p: PlaceData): string {
  if (!p.clear) return `<p>We have no cloud record for ${p.name}.</p>`;
  const { clear, years } = p.clear;
  const strait = p.strait ? ' An east wind can bring low cloud to the Strait of Gibraltar that this coarse record misses, so treat the figure with care.' : '';
  return `<p ${mark(sources.cloud)}>On 2 August the sky over ${p.name} had less than 30% cloud at this hour in <strong>${clear} of the ${years} years</strong> from 1996 to 2025. That is what happened before, not a forecast.${strait} Source: ${cite(sources.cloud)}.</p>`;
}

/** Where to go instead, or how far inside the band this is. */
export function standing(p: PlaceData, link: (name: string) => string, withNearest = true): string {
  const a = p.answer;
  if (p.inUK) return '';
  if (a.kind === 'total' && p.inside !== null) {
    const km = Math.round(p.inside);
    return `<p ${mark(sources.path)}>${p.name} town centre is about ${km} km inside the edge of the path. ${km < 20 ? 'That is close. Nearer the middle of the band totality lasts longer.' : 'Move a few kilometres and little changes.'} Source: ${cite(sources.path)}.</p>`;
  }
  const near = p.nearest;
  const out = p.inside !== null ? Math.abs(Math.round(p.inside)) : null;
  const edge = a.kind === 'edge'
    ? `NASA’s table puts ${p.name} town centre about ${out} km outside the path, and our own sums put it just inside. We promise totality only where both agree with room to spare.`
    : out !== null ? `${p.name} town centre is about ${out} km outside the path.` : `${p.name} is outside the path.`;
  return `<p ${mark(sources.path)}>${edge}${near && withNearest ? ` The nearest town on our list that goes dark is ${link(near.place.name)}, ${Math.round(near.km / 10) * 10} km to the ${near.compass}, with about ${near.length}.` : ''} Source: ${cite(sources.path)}.</p>`;
}

/** Morocco's clocks, and nothing for anywhere else. */
export function clockNote(p: PlaceData): string {
  return p.country === 'Morocco'
    ? `<p ${mark(sources.clocks)}>Morocco went back to GMT for good on 20 September 2026, so its clocks are two hours behind Spain’s that day. A phone that hasn’t been updated may be an hour out. Source: ${cite(sources.clocks)}.</p>` : '';
}

/** What our own comparison with NASA supports. tests/accuracy.test.mjs holds the site to it. */
export const MARGINS = 'For times shown with seconds, allow 15 seconds either way, and 30 within 50 km of the edge of the path. For peaks rounded to the nearest minute, allow 45 seconds either way, and 60 within 50 km of the edge. Other times without seconds are rounded down to the minute, so allow 75 seconds either way, and 90 within 50 km of the edge. A length of totality can be 10 seconds out, and about 35 seconds too long within 50 km of the southern edge.';

export function method(): string {
  return `<p ${mark(sources.engine)}>Times are estimates, worked out for the town centre at sea level with ${cite(sources.engine)}, and tested against ${cite(sources.path)}. ${MARGINS}</p>`;
}

export const sentence = {
  plain: plainAnswer,
  long: longLength,
  minute: toMinute,
};

// ---------------------------------------------------------------- labels for search engines

const org = { '@type': 'Organization', name: 'Hammant Labs' };

export type SearchText = Pick<Page, 'title' | 'description'>;

export const placeFallback = (name: string): SearchText => ({
  title: `${name} solar eclipse guide`,
  description: `Read about the solar eclipse in ${name}, how to protect your eyes and how to check the view from your spot.`,
});

/** Starts are rounded down. The peak is already rounded to the nearest minute. */
export function placeText({ name, answer: a }: PlaceData, date: string, now = Date.now()): SearchText {
  const fallback = placeFallback(name);
  if (!date || !a?.maxClock || !a.first || !a.last || now > expires(sources.engine)) return fallback;

  const title = `${name} solar eclipse ${date.slice(0, 4)}`;
  const on = day(date);
  if (a.kind === 'total') {
    if (!a.second?.clock || !a.third || !a.length || !(a.seconds > 0)) return fallback;
    const start = toMinute(a.second.clock);
    return {
      title: `${title} | Total from about ${start}`,
      description: `${name} has a total solar eclipse on ${on}. Totality starts at about ${start} local time and lasts about ${longLength(a.seconds)}.`,
    };
  }
  if (a.kind === 'edge') return {
    title: `${title} | On the edge, peak about ${a.maxClock}`,
    description: `${name} is on the edge of the path and may miss totality. The solar eclipse on ${on} peaks at about ${a.maxClock} local time.`,
  };
  if (a.kind !== 'partial' || !a.covered) return fallback;
  return {
    title: `${title} | Partial, peak about ${a.maxClock}`,
    description: `The partial solar eclipse in ${name} on ${on} peaks at about ${a.maxClock} local time, when the Moon covers ${a.covered.replace('>', 'over ')} of the Sun.`,
  };
}

export const crumbs = (items: [string, string][]): object => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: urlOf(path) })),
});

export const pageLabel = (type: string, path: string, text: SearchText): object => ({
  '@context': 'https://schema.org', '@type': type, name: text.title, description: text.description,
  url: urlOf(path), inLanguage: 'en-GB', publisher: org,
});

// ---------------------------------------------------------------- pages about the site itself

export interface TrustPage { path: string; label: string; title: string; description: string; type: string; body: string }

/** Who gets what when the counter is on. src/analytics.ts sends exactly this. */
function countWords(): string {
  const { host } = counter();
  return `We count visits to the front page and to the page about 2026, without cookies. For that your browser sends PostHog, at ${new URL(host).hostname}, this site’s name, which of the two pages it was, the time, and a random number that is forgotten when you close the page. PostHog also receives your internet address, as any web server does. The place you check is never part of it.`;
}

/** About, contact, privacy, how we check, report a mistake. The words are the same in every face. */
export function trustPages(s: Site, name: string, counts: boolean): TrustPage[] {
  const rows = ([
    ['When it starts, how long it lasts, how much is covered, where the Sun stands', sources.engine],
    ['Where the path runs, and where its edges are', sources.path],
    ['How long this family of eclipses has lasted before', sources.saros],
    ['Clear sky in past years', sources.cloud],
    ['How to watch safely', sources.safety],
    ['Travel advice', { ...advice('Spain')!, name: 'The Foreign Office page for each country', url: 'https://www.gov.uk/foreign-travel-advice' }],
    ['What animals do', sources.animals],
    ['Local clocks', sources.clocks],
    ['The coastline on the map', sources.coast],
  ] as [string, Source][]).map(([what, src]) =>
    `<tr><th scope="row">${what}</th><td><a href="${src.url}">${src.name}</a></td><td>${day(src.read)}</td><td>${src === sources.safety ? 'Never' : `${day(new Date(Date.parse(src.read) + src.lasts * 86_400_000).toISOString().slice(0, 10))}, unless it is read again`}</td></tr>`).join('\n      ');
  return [{
    path: 'about.html', label: 'About', type: 'AboutPage',
    title: `About the solar eclipse planner | ${name}`,
    description: 'Find out who makes the solar eclipse planner, how to check the view from your spot and what the estimates can tell you.',
    body: `<h1>About ${name}</h1>
  <p>This site answers one question about one morning: what will the Sun do where you are on Monday 2 August 2027?</p>
  <p>Type a town or a postcode for local times and an estimate of how much of the Sun the Moon will cover. Move the pin to where you’ll stand or choose an exact address to check whether a hill or a building blocks your view. If a height or map service doesn’t answer, the planner says so.</p>
  <h2>Who makes it</h2>
  <p>Jon Hammant, who works alone as Hammant Labs. Hammant Labs is a trading name of ROLOZOLO LTD, a company registered in England and Wales, number 17027824.</p>
  <p>It costs nothing and needs no account. It sells nothing, carries no adverts and takes no commission from anybody it links to.</p>
  <p>The code is public under the MIT licence: <a href="${REPO}">${REPO.replace('https://', '')}</a>.</p>
  <h2>What it can’t tell you</h2>
  <ul>
    <li>When to take your glasses off. No clock, countdown, colander or drawing can. <a href="./#safety">The rule about eyes</a> says what does.</li>
    <li>The weather on the day. We show how often the sky was clear in past years, and a forecast from ${day(FORECAST_FROM)}.</li>
    <li>Trees and fences. No map has them, so the planner asks you.</li>
    <li>Whether it is safe or wise to travel somewhere. We link to the Foreign Office. We repeat only where it advises against going, with the day we read it.</li>
    <li>Totality within 3 km of the edge of the path. There we promise nothing.</li>
  </ul>
  <p>The planner for the eclipse of 12 August 2026 is <a href="2026/">kept here</a>.</p>`,
  }, {
    path: 'contact.html', label: 'Contact', type: 'ContactPage',
    title: `Contact us about the eclipse | ${name}`,
    description: 'How to email Hammant Labs with a question about the solar eclipse planner or report a mistake.',
    body: `<h1>Contact</h1>
  <p>Write to <a href="mailto:${MAIL}">${MAIL}</a>. One person reads it.</p>
  <p>Found something wrong? <a href="report-a-mistake.html">Report a mistake</a> says what to send so that we can check it fast.</p>
  <p>Hammant Labs is a trading name of ROLOZOLO LTD, a company registered in England and Wales, number 17027824.</p>`,
  }, {
    path: 'privacy.html', label: 'Privacy', type: 'WebPage',
    title: `Solar eclipse planner privacy | ${name}`,
    description: 'See what information leaves your device when you use the solar eclipse planner and which services receive it.',
    body: `<h1>Privacy</h1>
  <p>There are no accounts, no cookies and no adverts. We never learn who you are. This page says what leaves your device, and when.</p>
  <h2>When you only read</h2>
  <p>Our host, Amazon Web Services, receives your internet address in order to send you the page, as every web host does. The lettering and the pictures come from our own address.${counts ? '' : ' Nothing is fetched from anybody else.'}</p>
  <p>${counts ? countWords() : 'This copy of the site counts nothing.'}</p>
  <h2>When you check a spot</h2>
  <ul>
    <li><strong>A town from our own list</strong> needs no address search. Its times are worked out on your device. Only if you then ask for another place of that name does the name go to the address service, like any other search.</li>
    <li><strong>Any other search</strong>: the words you typed go to <a href="https://operations.osmfoundation.org/policies/nominatim/">OpenStreetMap’s address service</a>, Nominatim. Leave out names and your house number: a town, street or postcode is enough.</li>
    <li><strong>“Use my location”</strong> asks your browser first. We don’t store the answer.</li>
  </ul>
  <p>Your browser asks for the map even for a town from our list. It only asks for heights and buildings when you choose a precise spot. The forecast is available in the last week. We don’t see those requests.</p>
  <div class="scroll"><table class="sources">
    <thead><tr><th>Who</th><th>What for</th><th>What they get</th></tr></thead>
    <tbody>
      <tr><th scope="row"><a href="https://openfreemap.org/">OpenFreeMap</a></th><td>The map</td><td>Which squares of the map you look at. Zoomed in, a square is one or two kilometres wide.</td></tr>
      <tr><th scope="row"><a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a></th><td>The hills</td><td>Which squares of the height map lie round the spot, each several kilometres wide.</td></tr>
      <tr><th scope="row"><a href="https://wiki.openstreetmap.org/wiki/Overpass_API">Overpass</a>, at overpass-api.de, or at overpass.kumi.systems if that doesn’t answer</th><td>Buildings within 1.5 km</td><td>The spot’s coordinates, to about 10 metres.</td></tr>
      <tr><th scope="row"><a href="https://open-meteo.com/">Open-Meteo</a></th><td>The cloud forecast, from ${day(FORECAST_FROM)} until the eclipse is over</td><td>The spot’s coordinates, to about 1 kilometre.</td></tr>
    </tbody>
  </table></div>
  <p>Each of them also receives your internet address, as any web server does, and this site’s address without the spot. What they keep is up to them.</p>
  <h2>Links you copy</h2>
  <p>When you share a town from our list, the link opens its page. For a pin, the link and the shared text give the coordinates. If it is your home, anyone you send them to can find it. We leave out the words you typed.</p>
  <p>The part of a pin link after the # holds the coordinates, the radius if known, and the height and distance of anything you said stands in front of you. Your browser never sends that part to our host.</p>
  <h2>Calendar files</h2>
  <p>A calendar file from the planner includes the same link. Anyone you share the file with can find it. A calendar file is a plain file. Opening it tells us nothing, and it asks for no email address.</p>
  <h2>Questions</h2>
  <p>Write to <a href="mailto:${MAIL}">${MAIL}</a>. Hammant Labs is a trading name of ROLOZOLO LTD, registered in England and Wales, number 17027824.</p>`,
  }, {
    path: 'how-we-check.html', label: 'How we check', type: 'WebPage',
    title: `How we check the eclipse times | ${name}`,
    description: 'See the sources for the solar eclipse times, when we last checked them and how far the estimates can be out.',
    body: `<h1>How we check</h1>
  <p>Every fact on this site says where it comes from and the day we read it. When a reading gets too old, a small script in your browser takes the fact off the page and puts one plain line in its place. Without scripts, and in a calendar file you saved or a search result, the old words stay: go by the day beside them. We also refuse to publish a new version while any reading is too old.</p>
  <p>One thing never leaves: <a href="./#safety">the rule about eyes</a>.</p>
  <div class="scroll"><table class="sources">
    <thead><tr><th>What</th><th>Where from</th><th>Last read</th><th>Leaves the page</th></tr></thead>
    <tbody>
      ${rows}
    </tbody>
  </table></div>
  <h2>The times</h2>
  <div ${mark(sources.path)}>
  <p>Times are worked out for the town centre at sea level. They are estimates. We worked the whole eclipse out a second time from NASA’s own elements, for every town here and for hundreds of points across the path, and compared the two.</p>
  <ul>
    <li>Well inside the path our times are up to 10 seconds from NASA’s, and mostly early. We say: allow 15.</li>
    <li>Within 50 km of the edge they are up to 22 seconds away. We say: allow 30. In Sana’a we start totality about 13 seconds before NASA does.</li>
    <li>Our totality is usually longer than NASA’s, because we reckon with a slightly larger Moon: up to 5 seconds in the middle of the path, about 16 in Sana’a and up to 33 beside the southern edge. NASA’s longest anywhere is 6 minutes 23 seconds. We give Luxor 6 minutes 25. We say: a length can be 10 seconds out, and about 35 too long within 50 km of the southern edge.</li>
  </ul>
  </div>
  <p>So never use a time from this page to decide when to take glasses off or put them on.</p>
  <p ${mark(sources.path)}>Every town marked “total” lies inside NASA’s own limits with at least 3 km to spare. A spot within 3 km of those limits, on either side, is marked “on the edge”. So is any spot further out where our sums still give totality. No text there says 100%, and the picture keeps a thin rim of Sun. ${s.all.filter(p => p.answer.kind === 'edge').map(p => p.name).join(' and ')} is one.</p>
  <h2>The sky</h2>
  <p>“Clear” counts the years from 1996 to 2025 with less than 30% cloud on 2 August, at the full hour nearest to maximum. The record is a coarse grid. It can miss low cloud near the Strait of Gibraltar.</p>
  <h2>Your own spot</h2>
  <p>The planner follows the line from your spot to the Sun over the hills, with the curve of the Earth and the bending of light in the air. It adds mapped buildings within 1.5 km, and uses 8 m where a building has no height. Trees and fences are on no map: tell it what stands in front of you.</p>
  <h2>Travel</h2>
  <p>For each country on our list we give the Foreign Office’s page and the day we read it. We repeat one thing only: where it advises against going, at all or unless you must, to a town on our list or to a whole country. That line stands first and leaves with its reading, after 31 days. For other spots abroad, we link to the country’s page when we can identify it. Otherwise we link to the Foreign Office’s list of countries. Advice can differ between regions.</p>
  <h2>Animals</h2>
  <p ${mark(sources.animals)}>NASA says birds stop singing, crickets start chirping and bees return to their hives when it goes dark, and that the effects of an eclipse on animals are not fully understood. Any animal drawn on this site is a drawing. None was studied.</p>
  <p>Seen a mistake? <a href="report-a-mistake.html">Tell us</a>.</p>`,
  }, {
    path: 'report-a-mistake.html', label: 'Report a mistake', type: 'WebPage',
    title: `Eclipse planner corrections | ${name}`,
    description: 'Report an incorrect eclipse time, a misplaced town or a broken link. See what to send and how we check corrections.',
    body: `<h1>Report a mistake</h1>
  <p>Write to <a href="mailto:${MAIL}?subject=Mistake%20on%20the%20eclipse%20planner">${MAIL}</a> and tell us three things:</p>
  <ol>
    <li>the page, or the place you checked;</li>
    <li>what it says;</li>
    <li>what you think is right, and where you read that.</li>
  </ol>
  <p>We check it against NASA’s table and our own sums. If you are right, the page is corrected and the change is listed below with its day.</p>
  <p>Don’t send your home address. A town is enough.</p>
  <h2>Corrections</h2>
  <p>None so far, as of ${day(READ)}.</p>`,
  }];
}

export function trustLinks(r: string, pages: TrustPage[]): string {
  return pages.map(p => `<a href="${r}${p.path}">${p.label}</a>`).join('\n      ');
}

/** Where the map and the sums come from. Every face prints it at the foot of every page. */
export function credits(counts: boolean): string {
  return `Times and Sun positions are worked out in your browser with <a href="https://github.com/cosinekitty/astronomy">astronomy-engine</a>. Map and skyline data from <a href="https://openfreemap.org/">OpenFreeMap</a>, <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> and <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>.${counts ? ' We count visits to the front page and the 2026 page, without cookies. The place you check is never part of the count.' : ''}`;
}

export { duration };
