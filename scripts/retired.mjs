/**
 * What this site once made and no longer has, so a release can take exactly that away.
 *
 *   node scripts/retired.mjs list DIST            the pages and calendar files in a build
 *   node scripts/retired.mjs gone OLD.json NEW.json   keys to delete, one a line
 *
 * Only pages and calendar files count. Anything else in the bucket, and any key that doesn't look
 * like one of ours, is never named here and so never deleted.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const OURS = /^(?:[a-z0-9][a-z0-9-]*\.html|places\/[a-z0-9][a-z0-9-]*\.html|calendar\/[a-z0-9][a-z0-9-]*\.ics)$/;
/** Never taken away, whatever a list says. */
const ALWAYS = new Set(['index.html', '404.html']);

export function list(dist) {
  const inside = folder => (existsSync(join(dist, folder)) ? readdirSync(join(dist, folder)).map(f => join(folder, f)) : []);
  return [...inside('.'), ...inside('places'), ...inside('calendar')].filter(f => OURS.test(f)).sort();
}

export function gone(before, now) {
  if (!Array.isArray(before) || !Array.isArray(now)) throw new Error('A list of files is missing');
  if (!now.includes('index.html') || now.length < 20) throw new Error('The new build looks incomplete, so nothing may be deleted');
  return before.filter(f => typeof f === 'string' && OURS.test(f) && !ALWAYS.has(f) && !now.includes(f));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [what, a, b] = process.argv.slice(2);
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  if (what === 'list') console.log(JSON.stringify(list(a), null, 1));
  else if (what === 'gone') for (const key of gone(read(a), read(b))) console.log(key);
  else throw new Error('Say list or gone');
}
