/** Fails, naming them, when any reading on the site is too old to publish. */
import { stale } from '../site/facts.ts';

const old = stale();
for (const s of old) console.error(`Last read ${s.read}, stands ${s.lasts} days: ${s.name} ${s.url}`);
if (old.length) {
  console.error('Read these again, then set the new day in site/facts.ts.');
  process.exit(1);
}
console.log('Every reading is still fresh.');
