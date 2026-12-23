/**
 * The parts every face shares: the words that must be the same whoever draws the page.
 * A face decides where they stand and what stands beside them.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { duration, formatTime } from '../src/eclipse.ts';
import { longLength, toMinute, type Answer, type Contact } from './answer.ts';
import { calendar, type CalendarEvent } from './calendar.ts';
import { advice, adviceCountries, cite, day, entry, mark, READ, sources, spainHealth, type Source } from './facts.ts';
import type { PlaceData, Site } from './model.ts';

export const ORIGIN = 'https://eclipse.hammantlabs.com';
export const MAIL = 'hello@hammantlabs.com';
export const REPO = 'https://github.com/jhammant/eclipse-planner';
/** The day we suggest booking by: six months before. Nobody publishes one. */
export const BOOK_BY = '2027-02-02';
export const GLASSES_BY = '2027-07-01';
export const FORECAST_FROM = '2027-07-27';

export interface Page {
  /** "" for the front page, "places/tarifa.html", "2026/index.html". */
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
export function spot(words: { placeholder?: string; button?: string; label?: string } = {}): string {
  return read('spot.html')
    .replace('placeholder="Town or postcode"', `placeholder="${words.placeholder ?? 'Town or postcode'}"`)
    .replace('<label class="sr-only" for="place-search">Town, street or postcode</label>', `<label class="sr-only" for="place-search">${words.label ?? 'Town, street or postcode'}</label>`)
    .replace('<button type="submit" id="search-go">Check</button>', `<button type="submit" id="search-go">${words.button ?? 'Check'}</button>`)
    .replace('<div class="layout" hidden>', '<div id="face-answer" class="face-answer" aria-live="polite"></div>\n    <div class="layout" hidden>');
}

// ---------------------------------------------------------------- safety

export function safety(): string {
  return `<div ${mark(sources.safety)}>
  <p>Use undamaged eclipse glasses marked <strong>ISO 12312-2</strong> from a reputable supplier for every partial phase. In the UK that means the whole eclipse. Sunglasses won’t protect you.</p>
  <p>Only inside the path of totality, and only while the Moon completely covers the bright Sun, may you take them off. You’ll know because you can no longer see any of the Sun through them. Put them back on immediately as light reappears. Never use a timer or this simulation to decide when it’s safe.</p>
  <p>Supervise children. Never look through binoculars, a telescope or a camera wearing eclipse glasses. These instruments need special front filters. Without glasses, stand with your back to the Sun and project its image through a pinhole onto white card. Watch the card, never look through the hole.</p>
  <p class="source">Source: ${cite(sources.safety)}.</p>
</div>`;
}

/** Two sentences for a place page. The full text stays on the front page. */
export function safetyShort(a: Answer, r: string): string {
  const when = a.kind === 'total'
    ? `Wear ISO 12312-2 eclipse glasses for every partial phase in ${a.name}. They come off only while the Sun is completely covered, and go back on as light returns.`
    : `Wear ISO 12312-2 eclipse glasses the whole time in ${a.name}. No moment of this eclipse is safe to look at without them here.`;
  return `<p ${mark(sources.safety)}>${when} <a href="${r}index.html#safety">How to watch safely</a>. Source: ${cite(sources.safety)}.</p>`;
}

// ---------------------------------------------------------------- travel: links only

const GONE = (s: Source) => `${s.name}: ${s.url.replace('https://www.', '')} (not read by us lately)`;

/** One country's Foreign Office page, with the day we read it. We repeat none of it. */
export function adviceLink(country: string, text?: string): string {
  const s = advice(country);
  if (!s) return '';
  return `<span ${mark(s, GONE(s))}><a href="${s.url}">${text ?? s.name}</a>, read ${day(s.read)}</span>`;
}

export function travel(): string {
  const items = adviceCountries.map(c => `<li><a href="${advice(c)!.url}">${c === 'Chagos Islands' ? 'Chagos Islands (British Indian Ocean Territory)' : c}</a></li>`).join('\n    ');
  // One fact, so the whole list leaves together when nobody has opened the pages lately.
  return `<div ${mark(sources.adviceIndex, 'We have not opened the Foreign Office’s travel advice pages lately, so we no longer list them. Find the page for your country at gov.uk/foreign-travel-advice.')}>
  <p>We don’t repeat travel advice here, because it changes. These are the Foreign Office’s own pages for every country under the path. We read each one on ${day(READ)}. Read them yourself before you pay and again before you leave.</p>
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
  return `The nearest town on our list that goes dark is ${link(near.place.name)}, ${Math.round(near.km / 10) * 10} km to the ${near.compass}, for ${near.length}.`;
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
    <li><strong>By ${day(BOOK_BY)}: book.</strong> That is six months before, and it is our suggestion: nobody publishes a last day. Pick a place well inside the band. A few kilometres decide between dark and not dark near the edge. <a href="${r}calendar/book-by.ics">Put “book by” in your calendar</a>.</li>
    <li ${mark(sources.insurance, 'Insurance: gov.uk/guidance/foreign-travel-insurance (not read by us lately)')}><strong>The day you book: insurance.</strong> ${link(sources.insurance, 'GOV.UK on travel insurance')}, read ${day(READ)}.</li>
    <li ${mark(sources.safety)}><strong>By ${day(GLASSES_BY)}: glasses.</strong> Buy <a href="${r}index.html#safety">eclipse glasses marked ISO 12312-2</a> and check them for damage. For Spain, read the ${link(spainHealth, 'health page')} too.</li>
    <li><strong>From ${day(FORECAST_FROM)}: the forecast.</strong> Check your spot here. We show the hourly cloud forecast from six days before.</li>
    <li ${mark(sources.engine)}><strong>Monday 2 August: be in place early.</strong> The Moon first touches the Sun at ${first('Tarifa')} in Tarifa and at ${first('Luxor')} in Luxor, local time. <a href="${r}calendar/eclipse-2027.ics">Put the day in your calendar</a>.</li>
  </ol>`;
}

// ---------------------------------------------------------------- calendar files

const pageUrl = (p: PlaceData) => urlOf(p.path);
const zoned = (c: Contact | null, a: Answer) => (c ? `${c.clock} ${a.zoneName}` : '');

function dayEvent(p: PlaceData): CalendarEvent {
  const a = p.answer;
  const summary = a.kind === 'total' ? `Total eclipse in ${p.name}: dark at ${a.second!.clock} for ${a.length}`
    : a.kind === 'edge' ? `Eclipse in ${p.name}: on the edge of the path, most covered at ${a.maxClock}`
    : `Partial eclipse in ${p.name}: ${a.about} covered at ${a.maxClock}`;
  const lines = [
    `Local time in ${p.name} (${a.zoneName}).`,
    `The Moon first touches the Sun: ${zoned(a.first, a)}.`,
    a.kind === 'total' ? `Totality: ${zoned(a.second, a)} to ${zoned(a.third, a)}, ${a.length}.` : `Most covered: ${a.maxClock} ${a.zoneName}, ${a.covered} of the Sun.`,
    a.kind === 'edge' ? 'This spot is too close to the edge of the path to promise totality.' : '',
    `Over: ${zoned(a.last, a)}.`,
    a.kind === 'total' ? 'Wear ISO 12312-2 eclipse glasses for every partial phase.' : 'Wear ISO 12312-2 eclipse glasses the whole time.',
    'Times are for the town centre at sea level, good to a few seconds.',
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
  description: `Glasses marked ISO 12312-2, from a reputable supplier. Check them for damage when they arrive.\n${sources.safety.url}`,
});
const forecast = (who: string, url: string, name?: string): CalendarEvent => ({
  uid: `eclipse-2027-forecast-${who}@eclipse.hammantlabs.com`, start: FORECAST_FROM,
  summary: `Eclipse cloud forecast${name ? ` for ${name}` : ''} starts today`,
  description: `Six days to go. The hourly cloud forecast for your spot shows from today.\n${url}`,
});

function beforeEvents(p: PlaceData): CalendarEvent[] {
  if (p.inUK) return [glasses(p.slug), forecast(p.slug, pageUrl(p), p.name)];
  const a = p.answer;
  const fcdo = advice(p.country);
  const where = a.kind === 'total' ? `Book ${p.name} for the eclipse of 2 August 2027`
    : `Decide where to watch the eclipse: ${p.name} ${a.kind === 'edge' ? 'is on the edge of the path' : 'misses totality'}`;
  const why = a.kind === 'total' ? `${p.name} gets ${a.length} of totality from ${zoned(a.second, a)}.`
    : `${p.name} is not promised totality.${p.nearest ? ` ${p.nearest.place.name}, ${Math.round(p.nearest.km / 10) * 10} km to the ${p.nearest.compass}, gets ${p.nearest.length}.` : ''}`;
  return [{
    uid: `eclipse-2027-book-${p.slug}@eclipse.hammantlabs.com`, start: BOOK_BY, summary: where,
    description: [why, 'This day is our suggestion, six months before. Nobody publishes a last day to book. Move it if you like.',
      fcdo ? `Read the Foreign Office advice for ${p.country} first: ${fcdo.url}` : '', 'Check every passport against the entry rules.', pageUrl(p)].filter(Boolean).join('\n'),
  }, glasses(p.slug), forecast(p.slug, pageUrl(p), p.name)];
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
    description: `Monday 2 August 2027. The Moon first touches the Sun at about 09:40 in southern Spain and 09:03 in London, local time. Check your own spot: ${ORIGIN}/\nWear ISO 12312-2 eclipse glasses for every partial phase.`,
    url: ORIGIN + '/', alarms: [24 * 60],
  }], READ);
  out['calendar/book-by.ics'] = calendar([{
    uid: 'eclipse-2027-book@eclipse.hammantlabs.com', start: BOOK_BY,
    summary: 'Book for the eclipse of 2 August 2027',
    description: `This day is our suggestion, six months before. Nobody publishes a last day to book. Pick a place well inside the path: ${ORIGIN}/\nRead the Foreign Office advice for the country first: https://www.gov.uk/foreign-travel-advice\nCheck every passport against the entry rules.`,
    url: ORIGIN + '/',
  }, glasses('all'), forecast('all', ORIGIN + '/')], READ);
  return out;
}

/** The two links a place page offers. The wording is the face's. */
export function calendarHrefs(p: PlaceData, r: string) {
  return {
    day: `${r}calendar/${p.slug}.ics`,
    before: `${r}calendar/${p.slug}-before.ics`,
    beforeLabel: p.inUK ? `Glasses by ${day(GLASSES_BY).replace(' 2027', '')}` : p.answer.kind === 'total' ? `Book by ${day(BOOK_BY).replace(' 2027', '')}` : `Decide by ${day(BOOK_BY).replace(' 2027', '')}`,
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
    return `<p ${mark(sources.path)}>${p.name} town centre is about ${km} km inside the edge of the path. ${km < 20 ? 'That is close. Move towards the middle of the band and totality lasts longer.' : 'Move a few kilometres and little changes.'} Source: ${cite(sources.path)}.</p>`;
  }
  const near = p.nearest;
  const out = p.inside !== null ? Math.abs(Math.round(p.inside)) : null;
  const edge = a.kind === 'edge'
    ? `NASA’s table puts ${p.name} town centre about ${out} km outside the path, and our own sums put it just inside. We promise totality only where both agree with room to spare.`
    : out !== null ? `${p.name} town centre is about ${out} km outside the path.` : `${p.name} is outside the path.`;
  return `<p ${mark(sources.path)}>${edge}${near && withNearest ? ` The nearest town on our list that goes dark is ${link(near.place.name)}, ${Math.round(near.km / 10) * 10} km to the ${near.compass}, with ${near.length}.` : ''} Source: ${cite(sources.path)}.</p>`;
}

/** Morocco's clocks, and nothing for anywhere else. */
export function clockNote(p: PlaceData): string {
  return p.country === 'Morocco'
    ? `<p ${mark(sources.clocks)}>Morocco went back to GMT for good on 20 September 2026, so its clocks are two hours behind Spain’s that day. A phone that hasn’t been updated may be an hour out. Source: ${cite(sources.clocks)}.</p>` : '';
}

export function method(): string {
  return `<p ${mark(sources.engine)}>Times are worked out for the town centre at sea level with ${cite(sources.engine)}, and tested against ${cite(sources.path)}. They are good to a few seconds.</p>`;
}

export const sentence = {
  /** The answer in plain words, the same in every face. A face may say more beside it, never instead. */
  plain(a: Answer): string {
    if (a.kind === 'total') return `Total in ${a.name} for ${a.length}, from ${a.second!.clock} ${a.zoneName}.`;
    if (a.kind === 'edge') return `${a.name} is on the edge of the path and may miss totality. Most covered at ${a.maxClock} ${a.zoneName}.`;
    return `Partial in ${a.name}: ${a.covered} of the Sun covered at ${a.cut ? `${a.cut}, ` : ''}${a.maxClock} ${a.zoneName}.`;
  },
  long: longLength,
  minute: toMinute,
};

// ---------------------------------------------------------------- labels for search engines

const org = { '@type': 'Organization', name: 'Hammant Labs', url: 'https://hammantlabs.com/', email: MAIL };

export function eventLabel(p: PlaceData): object {
  const a = p.answer;
  return {
    '@context': 'https://schema.org', '@type': 'Event',
    name: `${a.kind === 'total' ? 'Total' : 'Partial'} solar eclipse in ${p.name}`,
    description: sentence.plain(a),
    startDate: a.first!.utc.toISOString(), endDate: a.last!.utc.toISOString(),
    eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    isAccessibleForFree: true,
    location: { '@type': 'Place', name: p.name, address: { '@type': 'PostalAddress', addressLocality: p.name, addressCountry: p.country }, geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng } },
    organizer: org, url: pageUrl(p),
  };
}

export const crumbs = (items: [string, string][]): object => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: urlOf(path) })),
});

export const siteLabel = (name: string, description: string): object => ({
  '@context': 'https://schema.org', '@type': 'WebSite', name, description, url: ORIGIN + '/', inLanguage: 'en-GB', publisher: org,
});

export const pageLabel = (type: string, name: string, path: string): object => ({
  '@context': 'https://schema.org', '@type': type, name, url: urlOf(path), inLanguage: 'en-GB', publisher: org, dateModified: READ,
});

// ---------------------------------------------------------------- pages about the site itself

export interface TrustPage { path: string; label: string; title: string; description: string; type: string; body: string }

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
    `<tr><th scope="row">${what}</th><td><a href="${src.url}">${src.name}</a></td><td>${day(src.read)}</td><td>${day(new Date(Date.parse(src.read) + src.lasts * 86_400_000).toISOString().slice(0, 10))}, unless it is read again</td></tr>`).join('\n      ');
  return [{
    path: 'about.html', label: 'About', type: 'AboutPage',
    title: `About ${name}`,
    description: `${name} answers one question about Monday 2 August 2027: what will the Sun do where you are? Who makes it and what it can’t tell you.`,
    body: `<h1>About ${name}</h1>
  <p>This site answers one question about one morning: what will the Sun do where you are on Monday 2 August 2027?</p>
  <p>Type a town or a postcode and it works out when the eclipse starts, how much of the Sun is covered and whether it goes fully dark. Then it checks whether a hill or a building stands between you and the Sun. The sums run in your own browser.</p>
  <h2>Who makes it</h2>
  <p>Jon Hammant, who works alone as Hammant Labs. Hammant Labs is a trading name of ROLOZOLO LTD, a company registered in England and Wales, number 17027824.</p>
  <p>It costs nothing and needs no account. It sells nothing, carries no adverts and takes no commission from anybody it links to.</p>
  <p>The code is public under the MIT licence: <a href="${REPO}">${REPO.replace('https://', '')}</a>.</p>
  <h2>What it can’t tell you</h2>
  <ul>
    <li>The weather on the day. We show how often the sky was clear in past years, and a forecast from ${day(FORECAST_FROM)}.</li>
    <li>Trees and fences. No map has them, so the planner asks you.</li>
    <li>Whether it is safe or wise to travel somewhere. We link to the Foreign Office and repeat none of it.</li>
    <li>Totality within 3 km of the edge of the path. There we promise nothing.</li>
  </ul>
  <p>The planner for the eclipse of 12 August 2026 is <a href="2026/">kept here</a>.</p>`,
  }, {
    path: 'contact.html', label: 'Contact', type: 'ContactPage',
    title: `Contact ${name}`,
    description: `Write to ${MAIL}. One person reads it. Where to send a correction, a question or a complaint about ${name}.`,
    body: `<h1>Contact</h1>
  <p>Write to <a href="mailto:${MAIL}">${MAIL}</a>. One person reads it.</p>
  <p>Found something wrong? <a href="report-a-mistake.html">Report a mistake</a> says what to send so that we can check it fast.</p>
  <p>Hammant Labs is a trading name of ROLOZOLO LTD, a company registered in England and Wales, number 17027824.</p>`,
  }, {
    path: 'privacy.html', label: 'Privacy', type: 'WebPage',
    title: `Privacy on ${name}`,
    description: `${name} has no accounts and sets no cookies. What leaves your device when you check a spot, and who receives it.`,
    body: `<h1>Privacy</h1>
  <p>There are no accounts, no cookies and no adverts. We never learn who you are. This page says what leaves your device, and when.</p>
  <h2>When you only read</h2>
  <p>Our host, Amazon Web Services, receives your internet address in order to send you the page, as every web host does. The lettering and the pictures come from our own address. Nothing is fetched from anybody else.</p>
  <p>${counts ? 'We count page views without cookies. The count holds the page and the site’s name. The place you check is never part of it.' : 'This copy of the site counts nothing.'}</p>
  <h2>When you check a spot</h2>
  <ul>
    <li><strong>A town from our own list</strong> is answered on your device. Nothing is sent.</li>
    <li><strong>Any other search</strong> goes to <a href="https://operations.osmfoundation.org/policies/nominatim/">OpenStreetMap’s address service</a>, Nominatim. Leave out names and your house number: a town, street or postcode is enough.</li>
    <li><strong>The exact spot</strong> is then sent to the services that draw it: <a href="https://openfreemap.org/">OpenFreeMap</a> for the map, <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> for the hills, <a href="https://wiki.openstreetmap.org/wiki/Overpass_API">Overpass</a> for buildings and <a href="https://open-meteo.com/">Open-Meteo</a> for the forecast in the last week.</li>
    <li><strong>“Use my location”</strong> asks your browser first. We don’t store the answer.</li>
  </ul>
  <h2>Links you copy</h2>
  <p>The link and the address bar hold the exact spot you checked. If it is your home, anyone you send the link to can find it. A town from our list is named in the link. An address you searched for never is.</p>
  <h2>Calendar files</h2>
  <p>A calendar file is a plain file. Opening it tells us nothing, and it asks for no email address.</p>
  <h2>Questions</h2>
  <p>Write to <a href="mailto:${MAIL}">${MAIL}</a>. Hammant Labs is a trading name of ROLOZOLO LTD, registered in England and Wales, number 17027824.</p>`,
  }, {
    path: 'how-we-check.html', label: 'How we check', type: 'WebPage',
    title: `How ${name} checks its facts`,
    description: `Where every figure on ${name} comes from, the day each source was last read, and what happens to a fact when nobody reads it again.`,
    body: `<h1>How we check</h1>
  <p>Every fact on this site says where it comes from and the day we read it. When a reading gets too old, the fact leaves the page by itself and one plain line takes its place.</p>
  <div class="scroll"><table class="sources">
    <thead><tr><th>What</th><th>Where from</th><th>Last read</th><th>Leaves the page</th></tr></thead>
    <tbody>
      ${rows}
    </tbody>
  </table></div>
  <h2>The times</h2>
  <p>Times are worked out for the town centre at sea level. Our tests compare the middle and the length of totality with eight points on NASA’s centre line. Allow a few seconds either way.</p>
  <p>Every town marked “total” lies inside NASA’s own limits with at least 3 km to spare. A spot outside those limits, or closer than 3 km, is marked “on the edge”. No text there says 100%, and the picture keeps a thin rim of Sun. ${s.all.filter(p => p.answer.kind === 'edge').map(p => p.name).join(' and ')} is one.</p>
  <h2>The sky</h2>
  <p>“Clear” counts the years from 1996 to 2025 with less than 30% cloud on 2 August, at the full hour nearest to maximum. The record is a coarse grid. It can miss low cloud near the Strait of Gibraltar.</p>
  <h2>Your own spot</h2>
  <p>The planner follows the line from your spot to the Sun over the hills, with the curve of the Earth and the bending of light in the air. It adds mapped buildings within 1.5 km, and uses 8 m where a building has no height. Trees and fences are on no map: tell it what stands in front of you.</p>
  <h2>Travel</h2>
  <p>We give the Foreign Office’s page for each country and the day we read it. We don’t sum it up, because advice changes faster than a page like this.</p>
  <h2>Animals</h2>
  <p>NASA says birds stop singing, crickets start chirping and bees return to their hives when it goes dark, and that the effects of an eclipse on animals are not fully understood. Any animal drawn on this site is a drawing. None was studied.</p>
  <p>Seen a mistake? <a href="report-a-mistake.html">Tell us</a>.</p>`,
  }, {
    path: 'report-a-mistake.html', label: 'Report a mistake', type: 'WebPage',
    title: `Report a mistake on ${name}`,
    description: `Tell ${name} about a wrong time, a wrong place or a dead link. What to send to ${MAIL} and what we do with it.`,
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
  return `Calculated in your browser with <a href="https://github.com/cosinekitty/astronomy">astronomy-engine</a>. Map and skyline data from <a href="https://openfreemap.org/">OpenFreeMap</a>, <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> and <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>.${counts ? ' We count page views without cookies. The place you check is never part of the count.' : ''}`;
}

export { duration };
