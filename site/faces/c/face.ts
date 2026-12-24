/**
 * Two Dawns. For somebody who wants to know what their own street will do.
 * Where the Moon's shadow passes, the morning ends and begins again. Every page is a notice
 * pinned up in that street, with a lino print of it under the sky it will have.
 */
import { pathMap } from '../../../src/pathmap.ts';
import {
  adviceLink, calendarHrefs, nearestLine, clockNote, contactRows, credits, method, rootOf, safety, safetyShort, sentence, skyRecord, spot, standing,
  travel, trustLinks, when, DECIDE_BY, MARGINS, type Page, type TrustPage,
} from '../../blocks.ts';
import { toMinute } from '../../answer.ts';
import { eyeRule } from '../../eyes.ts';
import { cite, day, mark, sources, travelWarning, WARNINGS } from '../../facts.ts';
import { head, toolScript, type Ctx, type Face } from '../../face.ts';
import type { PlaceData } from '../../model.ts';
import { heading, kindOf, notice, street, tile } from './draw.ts';

const name = 'Two Dawns';

/** The mark: two dawns on one horizon. */
const mark16 = '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path class="m-dawn" d="M2 20.5a6.5 6.5 0 0 1 13 0zM17 20.5a6.5 6.5 0 0 1 13 0z"/><path class="m-ground" d="M0 19.5h32v6.5h-32z"/></svg>';

const COMPASS: Record<string, string> = {
  N: 'north', NNE: 'north-north-east', NE: 'north-east', ENE: 'east-north-east', E: 'east', ESE: 'east-south-east', SE: 'south-east', SSE: 'south-south-east',
  S: 'south', SSW: 'south-south-west', SW: 'south-west', WSW: 'west-south-west', W: 'west', WNW: 'west-north-west', NW: 'north-west', NNW: 'north-north-west',
};

function layout(page: Page, ctx: Ctx): string {
  const r = rootOf(page.path);
  const home = page.kind === 'front' ? `<span class="wordmark">${mark16}${name}</span>` : `<a class="wordmark" href="${r}index.html">${mark16}${name}</a>`;
  return `<!doctype html>
<html lang="en-GB"${page.kind === 'archive' ? ' data-archive' : ''}>
  <head>
    ${head(page, face)}
  </head>
  <body class="is-${page.kind}">
    <div class="awning" aria-hidden="true"></div>
    <header class="top">
      ${home}
      <p class="date">${page.kind === 'archive' ? 'Wednesday 12 August 2026' : 'Monday 2 August 2027'}</p>
    </header>
    <main>
      ${page.main}
    </main>
    <footer class="foot">
      <nav aria-label="About this site">
      ${trustLinks(r, ctx.trust)}
      </nav>
      <p>${name} is cut and printed by Jon Hammant at Hammant Labs. No account, no adverts.</p>
      <p class="credits">${credits(ctx.counts)}</p>
    </footer>
    ${toolScript(page)}
  </body>
</html>
`;
}

function front(ctx: Ctx): string {
  const s = ctx.site;
  const tarifa = s.all.find(p => p.name === 'Tarifa')!;
  const before = tarifa.answer.steps[1];
  // The route in the order the shadow reaches it, which the local clocks hide.
  const deepest = (p: PlaceData) => (p.answer.second ? +p.answer.second.utc : (+p.answer.first!.utc + +p.answer.last!.utc) / 2);
  const order = [...s.route].sort((p, q) => deepest(p) - deepest(q));
  const dark = order.filter(p => p.answer.kind === 'total');
  const [firstDark, lastDark] = [dark[0], dark[dark.length - 1]];
  const minutes = Math.round((+lastDark.answer.second!.utc - +firstDark.answer.second!.utc) / 60000);
  const stops = order.map(p => {
    const a = p.answer;
    const total = a.kind === 'total';
    return `<li class="stop is-${kindOf(a)}"><a href="${p.path}">${tile(a, 30)}<b>${p.name}</b></a> <span class="what">${total
      ? `dark at about ${a.second!.clock} ${a.zoneName} for about ${a.length}`
      : a.kind === 'edge' ? 'on the line, no promise' : `stays light, ${a.covered} covered`}</span></li>`;
  }).join('\n          ');
  return `<section class="ask">
        <div class="ask-words">
          <h1>${face.promise}</h1>
          <p class="lede">On Monday 2 August 2027 the Moon’s shadow runs from the Strait of Gibraltar to Yemen in full daylight. Where it passes, the day ends and begins again. Type a town or a postcode.</p>
          ${spot({ placeholder: 'Your town or postcode', label: 'Your town or postcode', button: 'Look' })}
        </div>
        <figure class="hero" id="hero-street" ${mark(sources.engine)}>
          <div class="pair">
            <div class="print"><span class="tab">${before.clock}</span>${street(tarifa.answer, before, `A lino print of a street in Tarifa at ${before.clock}, in daylight, with part of the Sun missing above the roofs.`)}</div>
            <div class="print"><span class="tab">${toMinute(tarifa.answer.second!.clock)}</span>${street(tarifa.answer)}</div>
          </div>
          <figcaption>One street in Tarifa, half an hour apart. The Sun’s shape and height are worked out with ${cite(sources.engine)}. The street and the colours are a drawing.</figcaption>
        </figure>
      </section>

      <section id="path" class="route">
        ${eyeRule(true)}
        <h2>The shadow’s timetable</h2>
        <div ${mark(sources.engine)}>
        <p>The dark reaches ${firstDark.name} first and ${lastDark.name} ${minutes} minutes later. These are town centres, in the order the shadow gets to them.</p>
        <ol class="line">
          ${stops}
        </ol>
        <p class="source">Worked out with ${cite(sources.engine)}, and tested against ${cite(sources.path)}. ${MARGINS}</p>
        </div>
      </section>

      <section class="home">
        <h2>At home, one dawn only</h2>
        <div ${mark(sources.engine)}>
        <p>Nowhere in the UK goes dark. The Moon takes a piece of the Sun at about ten in the morning and gives it back.</p>
        <ul class="streets">
          ${s.uk.map(p => `<li><a href="${p.path}">${tile(p.answer, 30)}<b>${p.name}</b></a> <span class="what">${p.answer.about} at ${p.answer.maxClock}</span></li>`).join('\n          ')}
        </ul>
        <p class="source">Worked out with ${cite(sources.engine)}.</p>
        </div>
      </section>

      <section class="map">
        <h2>Where the shadow runs</h2>
        <div ${mark(sources.path)}>
        ${pathMap()}
        <p class="source">The band is drawn from ${cite(sources.path)}. The path crosses ${s.eclipse.path}.</p>
        </div>
      </section>

      <section id="when" class="pack">
        <h2>Between now and the day</h2>
        ${when(s, '')}
      </section>

      <section id="travel">
        <h2>Before you travel</h2>
        ${travel()}
      </section>

      <section id="safety">
        <h2>Mind your eyes</h2>
        ${safety()}
      </section>

      <p class="old"><a href="2026/">The notice for 12 August 2026</a> has come down. You can still replay that eclipse.</p>`;
}

function place(p: PlaceData, ctx: Ctx): string {
  const a = p.answer;
  const cal = calendarHrefs(p, '../');
  const link = (n: string) => `<a href="${ctx.site.all.find(x => x.name === n)!.slug}.html">${n}</a>`;
  const list = p.inUK ? ctx.site.uk : ctx.site.route;
  const i = list.indexOf(p);
  const [before, after] = [list[i - 1], list[i + 1]];
  const rows = contactRows(a).map(row => `<li><span class="clock">${row.c.clock}</span> ${row.label}</li>`).join('\n          ');
  const high = a.sunAltitude > 65 ? 'almost overhead' : a.sunAltitude > 45 ? 'high up' : 'about halfway up the sky';
  return `<article class="place is-${kindOf(a)}">
      ${travelWarning(p.name)}
      <div class="place-top" ${mark(sources.engine)}>
        <p class="where">${p.inUK ? 'United Kingdom' : p.country}</p>
        <h1>${heading(a)}</h1>
        ${notice(a, sentence.plain(a), '../', '', nearestLine(p, link))}
        <figure class="hero">
          <div class="print solo">${street(a)}</div>
          <figcaption>${p.name} at ${a.dark ? a.second!.clock : a.maxClock}, as a print. The Sun’s shape and height are worked out. The street and the colours are a drawing.</figcaption>
        </figure>
        <div class="clockwork">
          <h2>The morning by the clock</h2>
          <ol class="line times">
          ${rows}
          </ol>
          <p class="look">${a.zoneName}. The weathercock’s arrow points to where the Sun will be: ${COMPASS[a.compass] ?? a.compass}, ${high}, ${Math.round(a.sunAltitude)}° above the horizon.</p>
        </div>
      </div>
      ${method()}

      <section class="remind">
        <h2>Pin it up at home</h2>
        <p><a class="button" href="${cal.day}">Put the day in your calendar</a> <a class="button second" href="${cal.before}">${cal.beforeLabel}</a></p>
        <p class="small">Two plain calendar files with the times for ${p.name} inside. No account and no email address.${p.inUK ? '' : ` ${day(DECIDE_BY)} is our suggestion, six months before: nobody publishes a last day.`}</p>
      </section>

      <section>
        <h2>The sky on this day in other years</h2>
        ${skyRecord(p)}
        ${standing(p, link, false)}
        ${clockNote(p)}
      </section>

      ${p.inUK ? '' : `<section>
        <h2>Before you travel</h2>
        <p>${adviceLink(p.country)}. It changes, so read it yourself${WARNINGS[p.name] ? '' : ' before you pay and again before you leave'}.</p>
      </section>`}

      <section>
        <h2>Mind your eyes</h2>
        ${safetyShort(a, '../')}
      </section>

      <p class="exact"><a href="../index.html#lat=${p.lat}&amp;lng=${p.lng}">Look up your own street in ${p.name}</a>: the hills and buildings between you and the Sun.</p>
      <nav class="along" aria-label="Other places">
        ${before ? `<a href="${before.slug}.html">${tile(before.answer, 26)} ${before.name}</a>` : '<span></span>'}
        <a href="../index.html#path">The timetable</a>
        ${after ? `<a href="${after.slug}.html">${after.name} ${tile(after.answer, 26)}</a>` : '<span></span>'}
      </nav>
    </article>`;
}

const face: Face = {
  id: 'c', name,
  promise: 'Does your street go dark on 2 August?',
  description: 'Type a town and read the notice for your street: whether the eclipse of Monday 2 August 2027 turns the day dark there, and at what time.',
  theme: ['#F4EFE2', '#14153A'],
  layout, front, place,
  placeTitle: p => {
    const a = p.answer;
    return a.kind === 'total' ? `${p.name}: dark at ${toMinute(a.second!.clock)} on 2 August 2027`
      : a.kind === 'edge' ? `${p.name}: on the edge of the dark, 2 August 2027`
      : `${p.name}: no dark, ${a.about} covered on 2 August 2027`;
  },
  placeDescription: p => `${sentence.plain(p.answer)} The morning by the clock, the sky in past years and a calendar file.`,
  archive: () => `<article class="words">
        <p class="where">This notice has come down</p>
        <h1>12 August 2026</h1>
        <p>Type a place to replay the eclipse from there. The path of totality crossed Greenland, Iceland and Spain. The UK saw a partial eclipse low in the evening sky. <a href="../index.html">Read the notice for 2 August 2027</a>.</p>
      </article>
      ${spot()}
      <section id="safety">
        <h2>Mind your eyes</h2>
        ${safety()}
      </section>`,
  trust: (t: TrustPage) => `<article class="words">${t.body}</article>`,
  notFound: ctx => `<article class="words">
        <h1>No such street</h1>
        <p>There is no page at this address. <a href="index.html">Look up a town or a postcode</a>, or pick a place:</p>
        <ul class="streets">${ctx.site.all.map(p => `<li><a href="places/${p.slug}.html">${tile(p.answer, 26)}<b>${p.name}</b></a></li>`).join('\n        ')}</ul>
      </article>`,
};

export default face;
