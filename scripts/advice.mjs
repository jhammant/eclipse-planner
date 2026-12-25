/**
 * Asks GOV.UK for the state of each Foreign Office page we link to, one a second, and compares it
 * with what our town pages say. It changes nothing: a person reads the pages and edits site/facts.ts.
 *
 *   node --experimental-strip-types scripts/advice.mjs
 */
import { ADVICE_READ, advice, adviceCountries, COUNTRY_WARNINGS, WARNINGS } from '../site/facts.ts';

/** What each page's own status was on ADVICE_READ. */
const SEEN = {
  Spain: [], Gibraltar: [], Morocco: [], 'Chagos Islands': [],
  Algeria: ['avoid_all_travel_to_parts'], Tunisia: ['avoid_all_travel_to_parts'],
  Sudan: ['avoid_all_travel_to_parts'], Somalia: ['avoid_all_travel_to_parts'],
  Libya: ['avoid_all_travel_to_parts', 'avoid_all_but_essential_travel_to_parts'],
  Egypt: ['avoid_all_travel_to_parts', 'avoid_all_but_essential_travel_to_parts'],
  'Saudi Arabia': ['avoid_all_travel_to_parts', 'avoid_all_but_essential_travel_to_parts'],
  Yemen: ['avoid_all_travel_to_whole_country'],
};

let look = 0;
for (const country of adviceCountries) {
  const url = advice(country).url;
  const res = await fetch(url.replace('gov.uk/', 'gov.uk/api/content/'), { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const page = await res.json();
  const now = page.details.alert_status ?? [];
  const status = [...now].sort().join() === [...SEEN[country]].sort().join() ? '' : `STATUS CHANGED, was ${SEEN[country].join(', ') || 'none'}. `;
  const edited = page.public_updated_at.slice(0, 10) >= ADVICE_READ ? `Edited ${page.public_updated_at.slice(0, 10)}, since we read it. ` : '';
  if (status || edited) look++;
  console.log(`${country}: ${now.join(', ') || 'no warning'}. ${status}${edited}`);
  await new Promise(resolve => setTimeout(resolve, 1100));
}
console.log('\nWhat our pages say:');
for (const { country, words } of Object.values(WARNINGS)) console.log(`  ${words} ${advice(country).url}`);
for (const [country, words] of Object.entries(COUNTRY_WARNINGS)) console.log(`  ${words} ${advice(country).url}`);
console.log(look ? `\n${look} to read again before you set ADVICE_READ in site/facts.ts.` : '\nNothing changed. Read the warnings above against their pages, then set ADVICE_READ in site/facts.ts.');
