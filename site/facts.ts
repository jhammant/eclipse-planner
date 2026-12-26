/**
 * Every source the site leans on, and the day somebody last read it. A fact on a page
 * carries one of these, and leaves the page by itself when the reading is too old.
 */
import { NASA_SAFETY } from './eyes.ts';

export interface Source {
  name: string;
  url: string;
  /** The day it was last read, as 2026-12-23. */
  read: string;
  /** Days a reading may stand. Never more than 400. */
  lasts: number;
}

/** The day the sources below were last read. Change it only after reading them again. */
export const READ = '2026-12-23';

/**
 * The day all twelve Foreign Office pages were last read, warnings included.
 * `node scripts/advice.mjs` reads their status again and says what changed.
 */
export const ADVICE_READ = '2026-12-25';

const source = (name: string, url: string, lasts: number, read = READ): Source => ({ name, url, read, lasts });

export const sources = {
  path: source('NASA’s path table for 2 August 2027', 'https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html', 400),
  saros: source('NASA’s catalogue of Saros 136', 'https://eclipse.gsfc.nasa.gov/SEsaros/SEsaros136.html', 400),
  engine: source('astronomy-engine', 'https://github.com/cosinekitty/astronomy', 400),
  cloud: source('Open-Meteo historical weather, from ERA5', 'https://open-meteo.com/en/docs/historical-weather-api', 400),
  era5: source('ERA5 from Copernicus and ECMWF', 'https://doi.org/10.24381/cds.adbb2d47', 400),
  safety: source('NASA’s eclipse safety guidance', NASA_SAFETY, 400, '2026-12-24'),
  animals: source('NASA on the Eclipse Soundscapes Project', 'https://science.nasa.gov/solar-system/skywatching/sense-the-solar-eclipse-with-nasas-eclipse-soundscapes-project/', 400),
  adviceIndex: source('Foreign Office travel advice', 'https://www.gov.uk/foreign-travel-advice', 31, ADVICE_READ),
  checklist: source('Foreign Office travel checklist', 'https://www.gov.uk/guidance/foreign-travel-checklist', 31),
  insurance: source('GOV.UK on travel insurance', 'https://www.gov.uk/guidance/foreign-travel-insurance', 31),
  passport: source('GOV.UK on renewing a passport', 'https://www.gov.uk/renew-adult-passport', 31),
  coast: source('Natural Earth coastline', 'https://www.naturalearthdata.com/', 400),
  clocks: source('The tz database', 'https://www.iana.org/time-zones', 400),
} satisfies Record<string, Source>;

/** The Foreign Office page for each country a visitor may cross. We link to it and say nothing more. */
const ADVICE: Record<string, string> = {
  Spain: 'spain', Gibraltar: 'gibraltar', Morocco: 'morocco', Algeria: 'algeria', Tunisia: 'tunisia',
  Libya: 'libya', Egypt: 'egypt', Sudan: 'sudan', 'Saudi Arabia': 'saudi-arabia', Yemen: 'yemen',
  Somalia: 'somalia', 'Chagos Islands': 'british-indian-ocean-territory',
};

export const adviceCountries = Object.keys(ADVICE);

export function advice(country: string): Source | null {
  const slug = ADVICE[country];
  return slug ? source(`Foreign Office travel advice for ${country === 'Chagos Islands' ? 'the Chagos Islands' : country}`, `https://www.gov.uk/foreign-travel-advice/${slug}`, 31, ADVICE_READ) : null;
}

/**
 * The only travel advice we repeat: where the Foreign Office advises against going at all, or
 * against all but essential travel, as its page for the country said on ADVICE_READ.
 */
export const WARNINGS: Record<string, { country: string; words: string }> = {
  'Sana’a': { country: 'Yemen', words: 'The Foreign Office advises against all travel to Yemen, and that includes Sana’a.' },
  Tripoli: { country: 'Libya', words: 'The Foreign Office advises against all but essential travel to Tripoli.' },
  Benghazi: { country: 'Libya', words: 'The Foreign Office advises against all but essential travel to Benghazi.' },
  Jeddah: { country: 'Saudi Arabia', words: 'The Foreign Office advises against all but essential travel to Saudi Arabia, and that includes Jeddah.' },
  Mecca: { country: 'Saudi Arabia', words: 'The Foreign Office advises against all but essential travel to Saudi Arabia, and that includes Mecca.' },
};

/**
 * Countries where one or the other warning held everywhere on ADVICE_READ. There a pin or an
 * address gets the warning from its coordinates alone, however its name is spelt.
 */
export const COUNTRY_WARNINGS: Record<string, string> = {
  Yemen: 'The Foreign Office advises against all travel to Yemen.',
  Libya: 'The Foreign Office advises against all travel to most of Libya, and against all but essential travel to the rest.',
  'Saudi Arabia': 'The Foreign Office advises against all but essential travel to Saudi Arabia, and against all travel to within 10 km of its border with Yemen.',
  Sudan: 'The Foreign Office advises against all travel to most of Sudan, and against all but essential travel to the rest.',
  Somalia: 'The Foreign Office advises against all travel to most of Somalia, and against all but essential travel to the rest.',
};

/** What a town's page says before anything else. One dated fact, gone after 31 days. Empty where there is no warning. */
export const travelWarning = (town: string, now = Date.now()): string => warning(WARNINGS[town], now);

/** What the planner says about travel to a spot that isn't one of our towns: a warning first, or a standing link after. */
export function travelTo(country: string | undefined, now = Date.now()): { before: string; after: string } {
  if (country === 'UK') return { before: '', after: '' };
  const words = country && COUNTRY_WARNINGS[country];
  if (words) return { before: warning({ country, words }, now), after: '' };
  const s = country ? advice(country) : null;
  return {
    before: '',
    after: s ? `<p class="source">Going there? Read the <a href="${s.url}">${s.name}</a> first. It can differ from one region to the next, and we can’t tell what it says about this spot.</p>`
      : `<p class="source">Going there? Read the <a href="${sources.adviceIndex.url}">Foreign Office travel advice</a> for the country first.</p>`,
  };
}

function warning(w: { country: string; words: string } | undefined, now: number): string {
  if (!w) return '';
  const s = advice(w.country)!;
  const gone = `There was a Foreign Office warning here when we last looked. Read its page for ${w.country} before you think of going: ${s.url.replace('https://www.', '')}`;
  // In the browser the page's own expiry script has already run, so ask here as well.
  if (now - Date.parse(s.read) > s.lasts * 86_400_000) return `<p class="warning">${gone}</p>`;
  return `<p class="warning" ${attrs(s, gone)}><strong>${w.words}</strong> Going anyway can make travel insurance invalid. <a href="${s.url}">Its page for ${w.country}</a>, read ${day(s.read)}.</p>`;
}

export const entry = (country: 'Spain' | 'Morocco' | 'Egypt'): Source =>
  source(`Foreign Office entry rules for ${country}`, `https://www.gov.uk/foreign-travel-advice/${country.toLowerCase()}/entry-requirements`, 31);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "23 December 2026" from "2026-12-23". */
export function day(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const attrs = (s: Source, gone?: string) =>
  `data-fact data-source="${s.url}" data-read="${s.read}" data-lasts="${s.lasts}"${gone ? ` data-gone="${gone}"` : ''}`;

/** The marks a fact carries in the page, for any tag. */
export const mark = attrs;

/** "NASA’s path table, read 23 December 2026" as a link. */
export const cite = (s: Source, verb = 'read') => `<a href="${s.url}">${s.name}</a>, ${verb} ${day(s.read)}`;

export const expires = (source: Source) => Date.parse(source.read) + source.lasts * 86_400_000;

/** Sources whose reading is too old on a day. The release script refuses to publish any of them. */
export function stale(now = Date.now()): Source[] {
  const all = [...Object.values(sources), ...adviceCountries.map(c => advice(c)!), entry('Spain'), entry('Morocco'), entry('Egypt')];
  return all.filter(s => now > expires(s));
}

/**
 * Runs on every page, before anything else, and again every hour and whenever the page comes back
 * into view. A fact whose reading is too old gives way to one plain line, whether or not anybody
 * has published since. Anything marked data-keep stays where it is.
 */
export function expiryScript(fallback?: { title: string; description: string }): string {
  // A place page can stay open, or be served from a build made before the times expired.
  const update = fallback ? `
    if (n > ${expires(sources.engine)}) {
      var text = ${JSON.stringify(fallback).replace(/</g, '\\u003c')};
      document.title = text.title;
      document.querySelectorAll('meta[property="og:title"],meta[name="twitter:title"]').forEach(function(m){m.content=text.title});
      document.querySelectorAll('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]').forEach(function(m){m.content=text.description});
      var script = document.querySelector('script[type="application/ld+json"]');
      if (!script) return;
      var page = JSON.parse(script.textContent);
      page.name = text.title;
      page.description = text.description;
      script.textContent = JSON.stringify(page);
    }` : '';
  return `(function(){var m=['January','February','March','April','May','June','July','August','September','October','November','December'];function go(){var n=Date.now(),a=document.querySelectorAll('[data-fact]:not([data-out])');for(var i=0;i<a.length;i++){var e=a[i],p=(e.getAttribute('data-read')||'').split('-'),r=Date.UTC(+p[0],p[1]-1,+p[2]),l=+(e.getAttribute('data-lasts')||30);if(!(n-r<=l*864e5)){var k=[].slice.call(e.querySelectorAll('[data-keep]'));e.removeAttribute('data-answer');e.setAttribute('data-out','');e.textContent=e.getAttribute('data-gone')||('We last read this on '+(+p[2])+' '+m[p[1]-1]+' '+p[0]+'. That is too long ago to show it.');for(var j=0;j<k.length;j++)e.appendChild(k[j]);}}${update}}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();setInterval(go,36e5);document.addEventListener('visibilitychange',go);})();`;
}
