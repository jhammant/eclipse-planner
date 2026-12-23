import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { current, archive } from './src/eclipse.ts';
import { timetable } from './src/timetable.ts';

// Say so only when this build really counts. src/analytics.ts reads the same setting.
const counter = process.env.VITE_POSTHOG_KEY
  ? ' We count page views without cookies. The place you check is never part of the count.' : '';
const footer = `<footer class="foot">Calculated in your browser with
  <a href="https://github.com/cosinekitty/astronomy">astronomy-engine</a>.
  Map and skyline data from <a href="https://openfreemap.org/">OpenFreeMap</a>,
  <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> and
  <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>.${counter}</footer>`;

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: {
    outDir: 'dist', sourcemap: true,
    rolldownOptions: { input: ['index.html', '2026/index.html'] },
  },
  plugins: [{
    // Ship the timetable as HTML so the browser never waits for map data or
    // runs dozens of astronomy searches before it can lay out the page.
    name: 'eclipse-planner',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const event = html.includes('data-archive') ? archive : current;
        const page = html.replace('<!-- spot -->', readFileSync('src/spot.html', 'utf8'))
          .replace('<!-- safety -->', readFileSync('src/safety.html', 'utf8'))
          .replace('<!-- countries -->', event.path)
          .replace('<!-- footer -->', footer);
        return event === current ? timetable(page) : page;
      },
    },
  }],
});
