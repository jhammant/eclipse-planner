/**
 * Second Contact. For somebody who has chased eclipses for years.
 * An almanac page of local circumstances for one eclipse, with the figure a chaser wants:
 * where on the Sun's rim each contact happens.
 */
import {
  adviceLink, calendarHrefs, nearestLine, clockNote, credits, method, rootOf, MARGINS, safety, safetyShort, sentence, skyRecord, spot, standing,
  travel, trustLinks, when, type Page, type TrustPage,
} from '../../blocks.ts';
import { eyeRule } from '../../eyes.ts';
import { cite, mark, sources, travelWarning } from '../../facts.ts';
import { head, toolScript, type Ctx, type Face } from '../../face.ts';
import type { PlaceData } from '../../model.ts';
import { corona, entry, kindOf, shortLength, small } from './draw.ts';
import { track } from './map.ts';

const name = 'Second Contact';

/** The mark: the Sun's rim with the bead of second contact on it. */
const mark16 = '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11.5" class="m-disc"/><path class="m-bead" d="M6.5 19.5l5 5l-5 5l-5-5z"/></svg>';

/** 36° 00′ N, 5° 36′ W */
function position(p: PlaceData): string {
  const part = (v: number, pos: string, neg: string) => {
    const a = Math.abs(v);
    const d = Math.floor(a);
    return `${d}° ${String(Math.round((a - d) * 60)).padStart(2, '0')}′ ${v >= 0 ? pos : neg}`;
  };
  return `${part(p.lat, 'N', 'S')}, ${part(p.lng, 'E', 'W')}`;
}

function layout(page: Page, ctx: Ctx): string {
  const r = rootOf(page.path);
  const title = page.kind === 'front' ? `<span class="wordmark">${mark16}${name}</span>` : `<a class="wordmark" href="${r}index.html">${mark16}${name}</a>`;
  return `<!doctype html>
<html lang="en-GB"${page.kind === 'archive' ? ' data-archive' : ''}>
  <head>
    ${head(page, face)}
  </head>
  <body class="is-${page.kind}">
    <header class="top">
      ${title}
      <p class="sub">Local circumstances for the total eclipse of the Sun, ${page.kind === 'archive' ? 'Wednesday 12 August 2026' : 'Monday 2 August 2027'}</p>
    </header>
    <main>
      ${page.main}
    </main>
    <footer class="foot">
      <nav aria-label="About this site">
      ${trustLinks(r, ctx.trust)}
      </nav>
      <p>${name} is computed and set by Jon Hammant at Hammant Labs. No account, no adverts.</p>
      <p class="credits">${credits(ctx.counts)}</p>
    </footer>
    ${toolScript(page)}
  </body>
</html>
`;
}

const SAROS: [string, string][] = [['1919', '6m 51s'], ['1937', '7m 04s'], ['1955', '7m 08s'], ['1973', '7m 04s'], ['1991', '6m 53s'], ['2009', '6m 39s'], ['2027', '6m 23s'], ['2045', '6m 06s']];

function front(ctx: Ctx): string {
  const s = ctx.site;
  const routeRows = s.route.map(p => {
    const a = p.answer;
    const total = a.kind === 'total';
    return `<tr class="is-${kindOf(a)}"><th scope="row">${small(a)}<a href="${p.path}">${p.name}</a></th>
      <td>${total ? a.second!.clock : a.kind === 'edge' ? 'edge' : 'none'}</td>
      <td>${total ? shortLength(a.seconds) : `mag. ${a.magnitude.toFixed(3)}`}</td>
      <td>${Math.round(a.sunAltitude)}°</td><td>${p.clear ? p.clear.clear : ''}</td></tr>`;
  }).join('\n      ');
  const ukRows = s.uk.map(p => {
    const a = p.answer;
    return `<tr><th scope="row">${small(a)}<a href="${p.path}">${p.name}</a></th><td>${a.first!.clock}</td><td>${a.maxClock}</td><td>${a.last!.clock}</td><td>${a.magnitude.toFixed(3)}</td><td>${p.clear ? p.clear.clear : ''}</td></tr>`;
  }).join('\n      ');
  return `<section class="ask">
        <div class="ask-words">
          <h1>${face.promise}</h1>
          <p class="lede">Enter a town or a postcode. You get the four contacts on the local clock, the Sun’s height and bearing at each, and where on its rim it falls.</p>
          ${spot({ placeholder: 'Town or postcode', button: 'Compute' })}
        </div>
        <figure class="plate-fig">
          ${corona()}
          <figcaption><span class="plate-no">Plate I.</span> The corona, drawn by rule. Nobody knows its true shape before the day. The bead is second contact.</figcaption>
        </figure>
      </section>

      ${eyeRule(true)}

      <section id="elements" class="ruled">
        <h2>Elements</h2>
        <div ${mark(sources.saros)}>
        <p>Saros 136, the long series: eclipse 38 of 71. Greatest eclipse falls near Luxor at 10:07:50 TD, with the Sun 82° up, the path 258 km wide and the Moon 1.0790 times the Sun’s width. The series is running down.</p>
        <table class="ladder"><caption>Greatest duration of totality in Saros 136</caption><tbody>
          <tr>${SAROS.map(([y]) => `<th scope="col"${y === '2027' ? ' class="now"' : ''}>${y}</th>`).join('')}</tr>
          <tr>${SAROS.map(([y, d]) => `<td${y === '2027' ? ' class="now"' : ''}>${d}</td>`).join('')}</tr>
        </tbody></table>
        <p class="source">Source: ${cite(sources.saros)}.</p>
        </div>
      </section>

      <section id="path" class="ruled">
        <h2>Table I. In and beside the path</h2>
        <aside class="note"><p>Morocco keeps GMT since 20 September 2026: its clocks are two hours behind Spain’s.</p><p>Tripoli lies about 2 km outside NASA’s limit and just inside ours. We call that the edge and promise nothing.</p></aside>
        <div ${mark(sources.engine)}>
        <div class="scroll"><table class="circs on-route">
          <caption>Town centres at sea level, local clock. “Clear” is years of 30 with under 30% cloud at that hour.</caption>
          <thead><tr><th>Place</th><th><span class="roman">II</span></th><th>Totality</th><th>Alt.</th><th>Clear</th></tr></thead>
          <tbody>
      ${routeRows}
          </tbody>
        </table></div>
        <p class="source">Computed with ${cite(sources.engine)} and tested against ${cite(sources.path)}. ${MARGINS} Cloud: ${cite(sources.cloud)}.</p>
        </div>
      </section>

      <section class="ruled">
        <h2>Plate II. The track</h2>
        <div ${mark(sources.path)}>
        <figure class="track-fig">${track(s)}
          <figcaption>The ruled band is the umbra’s path. Each stroke across it is ten minutes of Universal Time. Filled towns see totality. Beyond the corner the track runs on across the tip of Somalia and the Indian Ocean.</figcaption>
        </figure>
        <p class="source">Limits and centre line from ${cite(sources.path)}. Coast: ${cite(sources.coast)}. The path crosses ${s.eclipse.path}.</p>
        </div>
      </section>

      <section id="uk" class="ruled">
        <h2>Table II. The United Kingdom</h2>
        <aside class="note"><p>Partial everywhere, in British Summer Time. The filters stay on throughout.</p></aside>
        <div class="scroll"><table class="circs" ${mark(sources.engine)}>
          <caption>Town centres at sea level, BST.</caption>
          <thead><tr><th>Place</th><th><span class="roman">I</span></th><th>Max.</th><th><span class="roman">IV</span></th><th>Mag.</th><th>Clear</th></tr></thead>
          <tbody>
      ${ukRows}
          </tbody>
        </table></div>
      </section>

      <section id="when" class="ruled">
        <h2>Before the day</h2>
        ${when(s, '')}
      </section>

      <section id="travel" class="ruled">
        <h2>Travel</h2>
        ${travel()}
      </section>

      <section id="safety" class="ruled">
        <h2>Filters</h2>
        ${safety()}
      </section>

      <p class="old">The entry for <a href="2026/">12 August 2026</a> is kept, for replaying.</p>`;
}

function place(p: PlaceData, ctx: Ctx): string {
  const a = p.answer;
  const cal = calendarHrefs(p, '../');
  const link = (n: string) => `<a href="${ctx.site.all.find(x => x.name === n)!.slug}.html">${n}</a>`;
  const list = p.inUK ? ctx.site.uk : ctx.site.route;
  const i = list.indexOf(p);
  const [before, after] = [list[i - 1], list[i + 1]];
  return `<article class="place is-${kindOf(a)}">
      ${travelWarning(p.name)}
      <div ${mark(sources.engine)}>
        <h1>${p.name}</h1>
        <p class="where">${p.inUK ? 'United Kingdom' : p.country}. ${position(p)}.</p>
        ${entry(a, sentence.plain(a), '../', '', nearestLine(p, link))}
        <dl class="figures">
          <div><dt>Magnitude</dt><dd>${a.magnitude.toFixed(3)}</dd></div>
          <div><dt>Obscuration</dt><dd>${a.covered}</dd></div>
          <div><dt>Moon to Sun</dt><dd>${a.ratio.toFixed(4)}</dd></div>
          <div><dt>Sun at maximum</dt><dd>${Math.round(a.sunAltitude)}° up, ${a.compass}</dd></div>
        </dl>
      </div>
      ${method()}

      <section class="ruled">
        <h2>Position</h2>
        ${standing(p, link, false) || `<p>${p.name} is about ${Math.abs(Math.round((p.inside ?? 0) / 10) * 10)} km from the path. No part of the United Kingdom sees totality.</p>`}
        ${clockNote(p)}
      </section>

      <section class="ruled">
        <h2>Sky</h2>
        ${skyRecord(p)}
      </section>

      <section class="ruled">
        <h2>Diary</h2>
        <p><a class="button" href="${cal.day}">The contacts, as a calendar file</a> <a class="button" href="${cal.before}">${cal.beforeLabel}</a></p>
        <p class="source">Plain files with the clock for ${p.name} inside. No account and no email address.${p.inUK ? '' : ' The day to decide by is our suggestion, six months before. Nobody publishes one.'}</p>
      </section>

      ${p.inUK ? '' : `<section class="ruled">
        <h2>Travel</h2>
        <p>${adviceLink(p.country)}. It changes: read it yourself.</p>
      </section>`}

      <section class="ruled">
        <h2>Filters</h2>
        ${safetyShort(a, '../')}
      </section>

      <p class="exact"><a href="../index.html#lat=${p.lat}&amp;lng=${p.lng}">Compute for your own tripod in ${p.name}</a>: the horizon from the terrain, with buildings.</p>
      <nav class="along" aria-label="Other entries">
        ${before ? `<a href="${before.slug}.html">Preceding: ${before.name}</a>` : '<span></span>'}
        <a href="../index.html#path">The tables</a>
        ${after ? `<a href="${after.slug}.html">Following: ${after.name}</a>` : '<span></span>'}
      </nav>
    </article>`;
}

const face: Face = {
  id: 'b', name,
  promise: 'Your four contact times, worked out',
  description: 'Local circumstances for the total solar eclipse of 2 August 2027: the four contacts on the local clock, the Sun’s height and where on its rim each one falls.',
  theme: ['#eceeed', '#121418'],
  layout, front, place,
  placeTitle: p => {
    const a = p.answer;
    return a.kind === 'total' ? `${p.name}: second contact about ${a.second!.clock}, about ${shortLength(a.seconds)}`
      : a.kind === 'edge' ? `${p.name}: on the limit of totality, 2 August 2027`
      : `${p.name}: magnitude ${a.magnitude.toFixed(3)} at ${a.maxClock}, 2 August 2027`;
  },
  placeDescription: p => `${sentence.plain(p.answer)} All four contacts, the Sun’s height and bearing, the place on the rim and 30 years of cloud.`,
  archive: () => `<article class="words">
        <h1>12 August 2026</h1>
        <p class="where">This eclipse is over.</p>
        <p>Enter a place to replay it from there. The path of totality crossed Greenland, Iceland and Spain. The United Kingdom saw a partial eclipse low in the evening sky. <a href="../index.html">Plan for 2 August 2027</a>.</p>
      </article>
      ${spot({ button: 'Compute' })}
      <section id="safety" class="ruled">
        <h2>Filters</h2>
        ${safety()}
      </section>`,
  trust: (t: TrustPage) => `<article class="words">${t.body}</article>`,
  notFound: ctx => `<article class="words">
        <h1>No such entry</h1>
        <p>This almanac has no page at that address. <a href="index.html">Compute for a town or a postcode</a>, or turn to a place:</p>
        <p class="index">${ctx.site.all.map(p => `<a href="places/${p.slug}.html">${p.name}</a>`).join(', ')}.</p>
      </article>`,
};

export default face;
