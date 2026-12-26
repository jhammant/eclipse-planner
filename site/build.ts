/**
 * Writes everything Vite doesn't: a page for each place, the pages about the site, the
 * "not found" page, the calendar files and the lists for search engines.
 *
 *   FACE=a node --experimental-strip-types site/build.ts [dist]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { calendars, ORIGIN, urlOf } from './blocks.ts';
import { READ } from './facts.ts';
import { context, document, loadFace, pages } from './render.ts';

const out = process.argv[2] ?? 'dist';
const face = loadFace();
const ctx = context(face);
const all = pages(face, ctx);

function write(path: string, body: string) {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), body);
}

// Vite has already written the two pages that hold the planner.
for (const page of all.filter(p => !p.tool)) write(page.path, document(face, page, ctx));
for (const [path, body] of Object.entries(calendars(ctx.site))) write(path, body);

const open = all.filter(p => !p.hidden);
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${open.map(p => `  <url><loc>${urlOf(p.path)}</loc><lastmod>${READ}</lastmod></url>`).join('\n')}
</urlset>
`);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
// How many places the site has, and how many have an answer today.
write('facts-status.json', JSON.stringify({ places: ctx.site.all.length, answered: ctx.site.all.length, read: READ }) + '\n');
const front = all.find(page => page.kind === 'front')!;
write('site.webmanifest', JSON.stringify({
  name: front.title, short_name: face.name, description: front.description,
  start_url: './', display: 'standalone', background_color: face.theme[0], theme_color: face.theme[0],
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }],
}, null, 2) + '\n');

console.log(`${face.name} (${face.id}): ${all.length} pages, ${Object.keys(calendars(ctx.site)).length} calendar files in ${out}/`);
