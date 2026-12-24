import { defineConfig } from 'vite';
import { counter } from './site/counter.ts';
import { context, document, faceId, loadFace, pages } from './site/render.ts';

// Which face this build wears. `plain` is the working draft, with no identity of its own.
const id = faceId();
const face = loadFace(id);

export default defineConfig({
  // Relative, so the same build opens at the top of a site or under any sub-address.
  base: process.env.BASE_PATH ?? './',
  // One setting for the counter and for what the Privacy page says about it: the environment, never an .env file.
  envDir: false,
  define: { __COUNTER_KEY__: JSON.stringify(counter().key), __COUNTER_HOST__: JSON.stringify(counter().host) },
  publicDir: `site/faces/${id}/public`,
  resolve: { alias: { '@face': new URL(`./site/faces/${id}`, import.meta.url).pathname } },
  build: {
    outDir: 'dist', sourcemap: true,
    rolldownOptions: { input: ['index.html', '2026/index.html'] },
  },
  plugins: [{
    // The two pages that hold the planner are written here, so the browser gets the timetable as
    // plain HTML and never waits for map data. `site/build.ts` writes the rest after Vite.
    name: 'eclipse-planner',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const ctx = context(face);
        const path = html.includes('data-archive') ? '2026/index.html' : 'index.html';
        return document(face, pages(face, ctx).find(p => p.path === path)!, ctx);
      },
    },
  }],
});
