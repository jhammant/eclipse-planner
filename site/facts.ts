/**
 * Every source the site leans on, and the day somebody last read it. A fact on a page
 * carries one of these, and leaves the page by itself when the reading is too old.
 */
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

const source = (name: string, url: string, lasts: number, read = READ): Source => ({ name, url, read, lasts });

export const sources = {
  path: source('NASA’s path table for 2 August 2027', 'https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html', 400),
  saros: source('NASA’s catalogue of Saros 136', 'https://eclipse.gsfc.nasa.gov/SEsaros/SEsaros136.html', 400),
  engine: source('astronomy-engine', 'https://github.com/cosinekitty/astronomy', 400),
  cloud: source('Open-Meteo historical weather, from ERA5', 'https://open-meteo.com/en/docs/historical-weather-api', 400),
  era5: source('ERA5 from Copernicus and ECMWF', 'https://doi.org/10.24381/cds.adbb2d47', 400),
  safety: source('NASA’s eclipse safety guidance', 'https://science.nasa.gov/eclipses/safety/', 120),
  animals: source('NASA on the Eclipse Soundscapes Project', 'https://science.nasa.gov/solar-system/skywatching/sense-the-solar-eclipse-with-nasas-eclipse-soundscapes-project/', 400),
  adviceIndex: source('Foreign Office travel advice', 'https://www.gov.uk/foreign-travel-advice', 31),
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
  return slug ? source(`Foreign Office travel advice for ${country === 'Chagos Islands' ? 'the Chagos Islands' : country}`, `https://www.gov.uk/foreign-travel-advice/${slug}`, 31) : null;
}

export const entry = (country: 'Spain' | 'Morocco' | 'Egypt'): Source =>
  source(`Foreign Office entry rules for ${country}`, `https://www.gov.uk/foreign-travel-advice/${country.toLowerCase()}/entry-requirements`, 31);

export const spainHealth = source('Foreign Office health advice for Spain', 'https://www.gov.uk/foreign-travel-advice/spain/health', 31);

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

/**
 * Runs on every page, before anything else. A fact whose reading is too old gives way to one
 * plain line, whether or not anybody has published since.
 */
export const EXPIRY_SCRIPT = `(function(){var n=Date.now(),m=['January','February','March','April','May','June','July','August','September','October','November','December'];function go(){var a=document.querySelectorAll('[data-fact]');for(var i=0;i<a.length;i++){var e=a[i],p=(e.getAttribute('data-read')||'').split('-'),r=Date.UTC(+p[0],p[1]-1,+p[2]),l=+(e.getAttribute('data-lasts')||30);if(!(n-r<=l*864e5)){e.removeAttribute('data-answer');e.setAttribute('data-out','');e.textContent=e.getAttribute('data-gone')||('We last read this on '+(+p[2])+' '+m[p[1]-1]+' '+p[0]+'. That is too long ago to show it.');}}}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();})();`;
