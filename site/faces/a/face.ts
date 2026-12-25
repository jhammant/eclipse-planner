/**
 * Bring a Colander. For a family planning a holiday.
 * Hold a colander in the sunshine during an eclipse and every hole throws a little Sun on the
 * ground. This face shows what shape yours will be, and whether it goes out.
 */
import { pathMap } from '../../../src/pathmap.ts';
import {
  adviceLink, calendarHrefs, nearestLine, clockNote, contactRows, credits, method, rootOf, safety, safetyShort, sentence, skyRecord, spot, standing,
  travel, trustLinks, when, DECIDE_BY, FORECAST_FROM, GLASSES_BY, MARGINS, type Page, type TrustPage,
} from '../../blocks.ts';
import { eyeRule } from '../../eyes.ts';
import { cite, day, mark, sources, travelWarning, WARNINGS } from '../../facts.ts';
import { head, toolScript, type Ctx, type Face } from '../../face.ts';
import type { PlaceData } from '../../model.ts';
import { answerBlock, colander, heading, kindOf, shadow, sun } from './draw.ts';

const name = 'Bring a Colander';

/** The mark: the colander's shadow with a few little suns in it. */
const mark16 = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" class="m-shadow"/><g class="m-sun"><path d="M9 9a4 4 0 1 0 5 5a5 5 0 0 1-5-5z"/><path d="M19 8a4 4 0 1 0 5 5a5 5 0 0 1-5-5z"/><path d="M9 19a4 4 0 1 0 5 5a5 5 0 0 1-5-5z"/><path d="M19 18a4 4 0 1 0 5 5a5 5 0 0 1-5-5z"/></g></svg>`;

function layout(page: Page, ctx: Ctx): string {
  const r = rootOf(page.path);
  const home = page.kind === 'front' ? `<span class="wordmark">${mark16}${name}</span>` : `<a class="wordmark" href="${r}index.html">${mark16}${name}</a>`;
  return `<!doctype html>
<html lang="en-GB"${page.kind === 'archive' ? ' data-archive' : ''}>
  <head>
    ${head(page, face)}
  </head>
  <body class="is-${page.kind}">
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
      <p>${name} is made by Jon Hammant at Hammant Labs. No account, no adverts, nothing to download.</p>
      <p class="credits">${credits(ctx.counts)}</p>
    </footer>
    ${toolScript(page)}
  </body>
</html>
`;
}

const spotLink = (p: PlaceData, text: string) => `<a class="spot" href="${p.path}">${sun(p.answer, 30)}<b>${p.name}</b> <span>${text}</span></a>`;

function front(ctx: Ctx): string {
  const s = ctx.site;
  const dark = s.route.filter(p => kindOf(p.answer) === 'dark');
  const nearly = s.route.filter(p => kindOf(p.answer) !== 'dark');
  const example = s.all.find(p => p.name === 'Tarifa')!;
  const early = example.answer.steps[1];
  return `<section class="ask">
        <div class="ask-words">
          <h1>${face.promise}</h1>
          <p class="lede">On Monday 2 August 2027 the Moon covers the Sun over southern Spain, Morocco and Egypt. Type the town you’re staying in, or your own.</p>
          ${spot({
            label: 'Town, resort or postcode', answerFirst: true,
            example: `<button type="button" class="ghost" data-town="Luxor">Try Luxor</button>
            <p>Outside the path of totality, a kitchen colander in the sunshine throws hundreds of little suns with a bite out of them.</p>`,
          })}
        </div>
        <figure class="hero" id="hero-shadow">
          ${shadow(example.answer, early, `The shadow of a colander on sunlit ground. Every hole throws a small crescent of light: the Sun in Tarifa at ${early.clock}, with the Moon part of the way across it.`)}
          <figcaption ${mark(sources.safety)}>Hold a colander in the sunshine and every hole throws a little Sun on the ground. This is Tarifa at ${early.clock}, half an hour before it goes dark. How pinholes work is in ${cite(sources.safety)}.</figcaption>
        </figure>
        <div class="object">${colander()}</div>
      </section>

      ${s.all.filter(p => p.clear).map(p => `<div id="sky-${p.slug}" hidden>${skyRecord(p)}</div>`).join('\n      ')}

      <section id="path" class="kinds">
        ${eyeRule(true)}
        <h2>Three kinds of morning</h2>
        <div ${mark(sources.engine)}>
        <div class="kind">
          <h3>It goes dark</h3>
          <p>Inside the path the street goes dark for a few minutes, and the little suns on the ground go out. These are town centres, and the lengths are estimates.</p>
          <p class="spots">${dark.map(p => spotLink(p, p.answer.length)).join('\n          ')}</p>
        </div>
        <div class="kind">
          <h3>Nearly is not dark</h3>
          <p>These towns sit just outside the path. The last sliver of Sun still lights the street, so you keep your glasses on from start to finish, and the colander shows slivers.</p>
          <p class="spots">${nearly.map(p => spotLink(p, p.answer.kind === 'edge' ? 'too close to call' : p.answer.covered)).join('\n          ')}</p>
        </div>
        <div class="kind">
          <h3>At home: a bite</h3>
          <p>Everywhere in the UK gets a partial eclipse at about ten in the morning. Glasses on the whole time.</p>
          <p class="spots">${s.uk.map(p => spotLink(p, `${p.answer.about} at ${p.answer.maxClock}`)).join('\n          ')}</p>
        </div>
        <p class="source">Each little sun is the shape that town’s pinhole will show at its deepest, upside down as a pinhole shows it. Worked out with ${cite(sources.engine)}, and tested against ${cite(sources.path)}. ${MARGINS}</p>
        </div>
      </section>

      <section class="map">
        <h2>Where the dark runs</h2>
        <div ${mark(sources.path)}>
        ${pathMap()}
        <p class="source">The band is drawn from ${cite(sources.path)}. The path crosses ${s.eclipse.path}.</p>
        </div>
      </section>

      <section id="when" class="pack">
        <h2>What to do when</h2>
        ${when(s, '')}
      </section>

      <section id="travel">
        <h2>Before you travel</h2>
        ${travel()}
      </section>

      <section id="safety">
        <h2>Eyes first</h2>
        ${safety()}
      </section>

      <p class="old"><a href="2026/">The eclipse of August 2026</a> is over. You can still replay it.</p>`;
}

function place(p: PlaceData, ctx: Ctx): string {
  const a = p.answer;
  const date = (iso: string) => day(iso).replace(' 2027', '');
  const cal = calendarHrefs(p, '../');
  const link = (n: string) => `<a href="${ctx.site.all.find(x => x.name === n)!.slug}.html">${n}</a>`;
  const list = p.inUK ? ctx.site.uk : ctx.site.route;
  const i = list.indexOf(p);
  const [before, after] = [list[i - 1], list[i + 1]];
  const rows = contactRows(a).map(row => `<tr><th scope="row">${row.label}</th><td>${row.c.clock}</td></tr>`).join('');
  return `<article class="place is-${kindOf(a)}">
      ${travelWarning(p.name)}
      <div class="place-top" ${mark(sources.engine)}>
        <p class="where">${p.inUK ? 'United Kingdom' : p.country}</p>
        <h1>${heading(a)}</h1>
        ${answerBlock(a, sentence.plain(a), '../', { next: nearestLine(p, link) })}
        <figure class="hero">
          ${shadow(a)}
          <figcaption>${a.kind === 'total'
    ? `A drawing of ${p.name} while the Sun is covered. Nothing comes through the holes then. A cloud does the same, so this is something to see and never a signal.`
    : `${p.name} at ${a.maxClock}: what the holes of a colander throw on the ground, upside down as a pinhole shows it.`}</figcaption>
        </figure>
        <table class="times"><caption>The clock in ${p.name} (${a.zoneName}), estimated</caption><tbody>${rows}</tbody></table>
        <p class="look">Where the Sun will be: ${a.compass === 'E' ? 'east' : a.compass}, ${a.sunAltitude > 65 ? 'almost straight up' : a.sunAltitude > 45 ? 'high up' : 'about halfway up the sky'}, ${Math.round(a.sunAltitude)}° above the horizon.</p>
      </div>
      ${method()}

      <section class="remind">
        <h2>Don’t rely on remembering</h2>
        <p><a class="button" href="${cal.day}">Save the eclipse day</a> <a class="button second" href="${cal.before}">Save three planning dates</a></p>
        <p class="small">We suggest ${date(DECIDE_BY)} to ${p.inUK ? '' : 'check travel advice and '}choose a spot, ${date(GLASSES_BY)} to buy eclipse glasses and ${date(FORECAST_FROM)} to check the forecast.</p>
      </section>

      <section>
        <h2>Will the sky be clear?</h2>
        ${skyRecord(p)}
        ${standing(p, link, false)}
        ${clockNote(p)}
      </section>

      ${p.inUK ? '' : `<section>
        <h2>Before you travel</h2>
        <p>${adviceLink(p.country)}. It changes, so read it yourself${WARNINGS[p.name] ? '' : ' before you pay and again before you leave'}.</p>
      </section>`}

      <section>
        <h2>Eyes first</h2>
        ${safetyShort(a, '../')}
      </section>

      <p class="exact"><a href="../index.html#lat=${p.lat}&amp;lng=${p.lng}">Check the exact spot you’ll stand on in ${p.name}</a>: hills, buildings and the tree in front of the balcony.</p>
      <nav class="along" aria-label="Other places">
        ${before ? `<a href="${before.slug}.html">${sun(before.answer, 24)} ${before.name}</a>` : '<span></span>'}
        <a href="../index.html#path">All places</a>
        ${after ? `<a href="${after.slug}.html">${after.name} ${sun(after.answer, 24)}</a>` : '<span></span>'}
      </nav>
    </article>`;
}

const face: Face = {
  id: 'a', name,
  promise: 'Will it go dark where you’re staying?',
  description: 'Type a town and see whether the eclipse of Monday 2 August 2027 goes fully dark there, at what time, and what shape the Sun will be.',
  theme: ['#FFD84D', '#191346'],
  layout, front, place,
  placeTitle: p => {
    const a = p.answer;
    return a.kind === 'total' ? `${p.name}: dark for about ${a.length} on 2 August 2027`
      : a.kind === 'edge' ? `${p.name}: too close to call on 2 August 2027`
      : `${p.name}: ${a.about} of the Sun covered, 2 August 2027`;
  },
  placeDescription: p => `${sentence.plain(p.answer)} What a colander shows on the ground, the sky in past years and a calendar file.`,
  archive: () => `<article class="words">
        <p class="where">This eclipse is over</p>
        <h1>12 August 2026</h1>
        <p>Type a place to replay the eclipse from there. The path of totality crossed Greenland, Iceland and Spain. The UK saw a partial eclipse low in the evening sky. <a href="../index.html">Plan for 2 August 2027</a>.</p>
      </article>
      ${spot()}
      <section id="safety">
        <h2>Eyes first</h2>
        ${safety()}
      </section>`,
  trust: (t: TrustPage) => `<article class="words">${t.body}</article>`,
  notFound: ctx => `<article class="words">
        <h1>Nothing on the ground here</h1>
        <p>There is no page at this address. <a href="index.html">Ask about a town or a postcode</a>, or pick a place:</p>
        <p class="spots">${ctx.site.all.map(p => `<a class="spot" href="places/${p.slug}.html">${sun(p.answer, 24)}<b>${p.name}</b></a>`).join('\n        ')}</p>
      </article>`,
};

export default face;
