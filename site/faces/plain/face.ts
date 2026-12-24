/**
 * The working draft: the planner as it stood before it had a face. It has every page and
 * every fact, and no identity of its own. A site may not go live wearing it.
 */
import { timetable } from '../../../src/timetable.ts';
import {
  calendarHrefs, clockNote, contactRows, credits, method, rootOf, safety, safetyShort, sentence, skyRecord, spot, standing,
  adviceLink, MARGINS, travel, trustLinks, when, type Page, type TrustPage,
} from '../../blocks.ts';
import { cite, day, mark, READ, sources, travelWarning } from '../../facts.ts';
import { eyeRule } from '../../eyes.ts';
import { head, toolScript, type Ctx, type Face } from '../../face.ts';
import { beside } from '../../answer.ts';
import type { PlaceData } from '../../model.ts';

const name = 'Will I see the eclipse?';

function layout(page: Page, ctx: Ctx): string {
  const r = rootOf(page.path);
  const top = page.kind === 'front'
    ? `<div><p>Monday 2 August 2027</p><h1>${name}</h1></div>\n      <img src="${r}phases.svg" width="420" height="112" alt="" vite-ignore>`
    : page.kind === 'archive' ? `<div><p>This eclipse is over</p><h1>12 August 2026</h1></div>\n      <a href="${r}index.html">Plan for 2 August 2027</a>`
    : `<div><p>Monday 2 August 2027</p><p class="site"><a href="${r}index.html">${name}</a></p></div>`;
  const nav = page.kind === 'front' ? `<nav aria-label="Planner">
      <a href="#path">Totality</a>
      <a href="#uk">UK times</a>
      <a href="#travel">Travel</a>
      <a href="#safety">Eye safety</a>
    </nav>` : '';
  return `<!doctype html>
<html lang="en-GB"${page.kind === 'archive' ? ' data-archive' : ''}>
  <head>
    ${head(page, plain)}
  </head>
  <body>
    <header class="masthead">
      ${top}
    </header>
    ${nav}
    <main>
      ${page.main}
    </main>
    <footer class="foot">
      <p>${credits(ctx.counts)}</p>
      <p class="trust">${trustLinks(r, ctx.trust)}</p>
    </footer>
    ${toolScript(page)}
  </body>
</html>
`;
}

function front(ctx: Ctx): string {
  const s = ctx.site;
  const pagesList = (list: PlaceData[]) => list.map(p => `<a href="${p.path}">${p.name}</a>`).join(', ');
  return timetable(`${spot()}
      ${eyeRule(true)}
      <section id="path">
        <h2>Where will it go dark?</h2>
        <div class="path-intro">
          <!-- map -->
          <div>
            <p>You have to be inside the band. Tarifa gets nearly five minutes of totality and Luxor gets over six.</p>
            <p><strong>99% is not dark.</strong> Granada, Seville, Tunis, Cairo and Aswan all miss totality. You’ll need eclipse glasses there from start to finish.</p>
            <p class="notice">Parts of the path carry Foreign Office warnings. <a href="#travel">Read its pages</a> before you decide.</p>
          </div>
        </div>
        <div class="table-head">
          <label>Sort by
            <select id="sort">
              <option value="route">Along the path</option>
              <option value="seconds">Longest totality</option>
              <option value="clear" disabled>Clearest skies</option>
            </select>
          </label>
          <span>Local clocks. Sun height at maximum</span>
        </div>
        <div ${mark(sources.engine)}>
        <table class="timetable" id="route">
          <caption class="sr-only">Town centres in and near the path of totality</caption>
          <thead><tr><th>Place</th><th>View</th><th>Local time</th><th>Sun</th><th>Clear sky</th></tr></thead>
          <tbody><!-- route --></tbody>
        </table>
        <p class="caption">Times show the start of totality, or the deepest point of a partial eclipse. Times are estimates. ${MARGINS} All figures are for town centres at sea level. Select a town to check a particular spot. Worked out with ${cite(sources.engine)}.</p>
        </div>
        <p class="caption">Morocco went back to GMT for good in September 2026, so its clocks are two hours behind Spain’s that day. A phone that hasn’t been updated may be an hour out there.</p>
        <p class="caption">Tripoli is marked “Edge” because NASA’s table puts the city centre about 2 km outside the path, while our sums put it just inside. We mark any spot outside NASA’s limits, or within 3 km of them, the same way. Don’t rely on seeing totality from there.</p>
        <p class="caption">At maximum the Sun is about 82° up in Luxor and 38° in southern Spain, so hills rarely get in the way. A tall building close by still can.</p>
        <details open>
          <summary>What counts as clear sky?</summary>
          <p>We count the years from 1996 to 2025 with less than 30% cloud on 2 August, at the full hour nearest to maximum. “25 of 30” means 25 clear years out of 30. This is what happened before, not a forecast.</p>
          <p>The weather record is a coarse grid. An east wind can bring low cloud to the Strait of Gibraltar that it misses, so treat Tarifa, Algeciras, Gibraltar, Ceuta and Tangier with care.</p>
          <p><!-- weather -->Source: <a href="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo historical weather</a>, using <a href="https://doi.org/10.24381/cds.adbb2d47">ERA5 from Copernicus / ECMWF</a>. Read ${day(READ)}.</p>
        </details>
        <p>The path crosses ${s.eclipse.path}.
          <a href="https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html">NASA’s path table</a> gives times in UT. Read ${day(READ)}.</p>
        <p>A page for each place: ${pagesList(s.route)}.</p>
      </section>
      <section id="safety">
        <h2>Watch safely</h2>
        ${safety()}
      </section>
      <section id="uk">
        <h2>Monday morning in the UK</h2>
        <p>Partial everywhere. Keep your ISO 12312-2 eclipse glasses on whenever you look at the Sun. All times are in British Summer Time (BST).</p>
        <table class="timetable" ${mark(sources.engine)}>
          <caption class="sr-only">UK eclipse times in BST and maximum share of the Sun covered</caption>
          <thead><tr><th>Town</th><th>Start</th><th>Most</th><th>End</th><th>Covered</th><th>Clear sky</th></tr></thead>
          <tbody><!-- uk --></tbody>
        </table>
        <p>A page for each town: ${pagesList(s.uk)}.</p>
      </section>
      <section id="travel">
        <h2>Before you travel</h2>
        ${travel()}
        <h3>What to do when</h3>
        ${when(s, '')}
      </section>
      <p><a href="2026/">Replay the eclipse of August 2026</a></p>`);
}

function place(p: PlaceData, ctx: Ctx): string {
  const a = p.answer;
  const cal = calendarHrefs(p, '../');
  const link = (n: string) => `<a href="${ctx.site.all.find(x => x.name === n)!.slug}.html">${n}</a>`;
  const rows = contactRows(a).map(row => `<tr><th scope="row">${row.label}</th><td>${row.c.clock}</td><td>${row.c.altitude.toFixed(0)}°</td></tr>`).join('');
  return `<article>
      ${travelWarning(p.name)}
      <div ${mark(sources.engine)}>
        <h1>The eclipse in ${p.name}, 2 August 2027</h1>
        <p class="answer" data-answer><strong>${sentence.plain(a)}</strong></p>
        ${beside(a)}
        <table class="timetable"><caption class="sr-only">Times in ${p.name}, ${a.zoneName}</caption>
          <thead><tr><th>Moment</th><th>${a.zoneName}</th><th>Sun</th></tr></thead><tbody>${rows}</tbody></table>
      </div>
      ${method()}
      ${standing(p, link)}
      ${clockNote(p)}
      ${skyRecord(p)}
      <h2>Be reminded</h2>
      <p><a href="${cal.day}">Put the day in your calendar</a>. <a href="${cal.before}">${cal.beforeLabel}</a>. No account and no email address.</p>
      ${p.inUK ? '' : `<h2>Before you travel</h2><p>${adviceLink(p.country)}. It changes, so read it yourself.</p>`}
      <h2>Watch safely</h2>
      ${safetyShort(a, '../')}
      <p><a href="../index.html#lat=${p.lat}&amp;lng=${p.lng}">Check an exact spot in ${p.name}</a> for hills and buildings.</p>
    </article>`;
}

const plain: Face = {
  id: 'plain', name,
  promise: name,
  description: 'Where to see totality on Monday 2 August 2027, when to watch in the UK and how to check the view from your spot.',
  theme: ['#123f38', '#123f38'],
  layout, front, place,
  placeTitle: p => `${p.name}: solar eclipse on 2 August 2027`,
  placeDescription: p => `${sentence.plain(p.answer)} Times on the local clock, the sky in past years and a calendar file.`,
  archive: () => `<p>Type a place to replay the eclipse from there. The path of totality crossed Greenland, Iceland and Spain. The UK saw a partial eclipse low in the evening sky.</p>
      ${spot()}
      <section id="safety">
        <h2>Watch safely</h2>
        ${safety()}
      </section>`,
  trust: (t: TrustPage) => `<article class="words">${t.body}</article>`,
  notFound: ctx => `<article class="words"><h1>There is no page here</h1>
      <p><a href="index.html">Check a town or a postcode</a> on the front page, or pick a place:</p>
      <p>${ctx.site.all.map(p => `<a href="places/${p.slug}.html">${p.name}</a>`).join(', ')}.</p></article>`,
};

export default plain;
