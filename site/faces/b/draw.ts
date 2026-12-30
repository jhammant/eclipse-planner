/**
 * Second Contact: the figures of an almanac page, as functions of the facts.
 * Runs at build time for the place pages and in the browser for the question box,
 * so it may use nothing but the answer.
 */
import { beside, litSun, slugOf, type Answer, type Contact } from '../../answer.ts';

const at = (angle: number, r: number): [number, number] => [r * Math.sin((angle * Math.PI) / 180), -r * Math.cos((angle * Math.PI) / 180)];
const n = (v: number) => v.toFixed(1);

/** "4m 41s", the way a table of circumstances gives it. */
export function shortLength(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

let serial = 0;
let space = '';
export const namespace = (name: string) => { space = name; };

/**
 * The Sun's disc as you face it, the top of the sky at the top, with the point on its rim
 * where each contact happens and the Moon where it stands at maximum.
 */
export function disc(a: Answer): string {
  const id = `${space}h${++serial}`;
  const R = 100;
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const [x1, y1] = at(i * 30, R + 5);
    const [x2, y2] = at(i * 30, R + (i % 3 ? 11 : 17));
    return `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`;
  }).join('');
  // Two contacts close together on the rim would print one numeral over the other, so their numerals step apart.
  const marks = ([[a.first, 'I', false], [a.second, 'II', true], [a.third, 'III', true], [a.last, 'IV', false]] as [Contact | null, string, boolean][])
    .filter((m): m is [Contact, string, boolean] => m[0] !== null)
    .map(([c, roman, inner]) => ({ c, roman, inner, at: c.angle }));
  const gap = (x: number, y: number) => ((x - y + 540) % 360) - 180;
  for (let pass = 0; pass < 4; pass++) {
    for (const p of marks) for (const q of marks) {
      if (p === q) continue;
      const d = gap(p.at, q.at);
      if (Math.abs(d) < 26) { const push = (26 - Math.abs(d)) / 2 + 0.5; const way = d >= 0 ? 1 : -1; p.at += way * push; q.at -= way * push; }
    }
  }
  const labels = marks.map(({ c, roman, inner, at: where }) => {
    const [x, y] = at(c.angle, R);
    const [tx, ty] = at(where, R + 36);
    const sign = inner
      ? `<path class="bead" d="M${n(x)} ${n(y - 7)}L${n(x + 7)} ${n(y)}L${n(x)} ${n(y + 7)}L${n(x - 7)} ${n(y)}Z"/>`
      : `<circle class="touch" cx="${n(x)}" cy="${n(y)}" r="5"/>`;
    return `${sign}<text x="${n(tx)}" y="${n(ty + 6)}" text-anchor="middle">${roman}</text>`;
  }).join('');
  // The word gives way to a numeral that needs the top of the picture.
  const top = marks.some(m => Math.abs(gap(m.at, 0)) < 34) ? '' : '<text class="zenith" y="-128" text-anchor="middle">zenith</text>';
  const lit = litSun(a);
  const words = a.kind === 'total'
    ? `The Sun’s disc in ${a.name}, top of the sky at the top. First contact at ${a.first!.hour} o’clock on the rim, the last bead of light at ${a.second!.hour} o’clock, the first returning at ${a.third!.hour} o’clock, last contact at ${a.last!.hour} o’clock.`
    : `The Sun’s disc in ${a.name} at maximum, top of the sky at the top, with ${a.covered} of it behind the Moon. First contact at ${a.first!.hour} o’clock on the rim, last contact at ${a.last!.hour} o’clock.`;
  return `<svg class="disc" viewBox="-160 -160 320 320" role="img" aria-label="${words}">
  <defs>
    <pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0V5" class="hatch"/></pattern>
    <clipPath id="${id}c"><circle r="${R}"/></clipPath>
  </defs>
  <path class="ticks" d="${ticks}"/>
  ${top}
  <circle class="moon" cx="${n(a.moonX * R)}" cy="${n(-a.moonY * R)}" r="${n(a.moonR * R)}" fill="url(#${id})" clip-path="url(#${id}c)"/>
  ${lit ? `<path class="lit" transform="scale(${R})" d="${lit}"/>` : ''}
  <circle class="limb" r="${R}"/>
  ${labels}
</svg>`;
}

/** A small disc for a table row: lit part white, the rest ruled. */
export function small(a: { dark: boolean; moonX: number; moonY: number; moonR: number; fraction: number }): string {
  const lit = litSun(a);
  return `<svg class="mini" viewBox="-1.1 -1.1 2.2 2.2" width="18" height="18" aria-hidden="true"><circle r="1" class="mini-moon"/>${lit ? `<path d="${lit}" class="mini-lit"/>` : ''}<circle r="1" class="mini-limb"/></svg>`;
}

const deg = (v: number) => `${Math.round(v)}°`;

/** The table every chaser reads first: each contact with its clock, the Sun's height and bearing, and the place on the rim. */
export function contacts(a: Answer): string {
  const row = (roman: string, what: string, c: Contact | null) => (c
    ? `<tr><th scope="row"><span class="roman">${roman}</span> ${what}</th><td>${c.clock}</td><td>${deg(c.altitude)}</td><td>${deg(c.azimuth)}</td><td>${c.hour} o’clock</td></tr>` : '');
  const max = `<tr class="max"><th scope="row"><span class="roman"></span> Maximum</th><td>${a.maxClock}</td><td>${deg(a.sunAltitude)}</td><td>${deg(a.sunAzimuth)}</td><td></td></tr>`;
  return `<table class="contacts-table">
    <caption>Local circumstances, ${a.zoneName}. Town centre, sea level.</caption>
    <thead><tr><th>Contact</th><th>Clock</th><th>Alt.</th><th>Az.</th><th>On the rim</th></tr></thead>
    <tbody>
      ${row('I', a.cut === 'sunrise' ? 'Sunrise' : 'First', a.first)}
      ${row('II', 'Second', a.second)}
      ${max}
      ${row('III', 'Third', a.third)}
      ${row('IV', a.cut === 'sunset' ? 'Sunset' : 'Fourth', a.last)}
    </tbody>
  </table>`;
}

export const kindOf = (a: Answer) => (a.kind === 'total' ? 'total' : a.kind === 'edge' ? 'edge' : a.fraction >= 0.9 ? 'near' : 'partial');

/** One dry line beside the answer. */
export function aside(a: Answer): string {
  if (a.dark && a.minuteTimes) return `The last bead goes at ${a.second!.hour} o’clock on the rim and the first comes back at ${a.third!.hour} o’clock.`;
  switch (kindOf(a)) {
    case 'total': return `Second contact about ${a.second!.clock}. Totality about ${shortLength(a.seconds)}. The last bead goes at ${a.second!.hour} o’clock on the rim and the first comes back at ${a.third!.hour} o’clock.`;
    case 'edge': return 'Within 3 km of NASA’s limit. We promise no second contact here.';
    case 'near': return `Magnitude ${a.magnitude.toFixed(3)}. No second contact and no corona. The filters stay on.`;
    default: return `Magnitude ${a.magnitude.toFixed(3)}, ${a.covered} by area. A partial eclipse. The filters stay on.`;
  }
}

/** The whole entry for a place: the answer, the disc, the table. */
export function entry(a: Answer, plain: string, r: string, town = '', next = ''): string {
  const more = town ? `<p class="next">The full entry for <a href="${r}places/${slugOf(town)}.html">${town}</a> has the sky in past years, the distance from the limit and a calendar file.</p>` : '';
  return `<div class="entry is-${kindOf(a)}">
    <p class="plain" data-answer><strong>${plain}</strong></p>
    ${beside(a)}
    <p class="aside">${aside(a)}</p>
    ${next ? `<p class="nearest">${next}</p>` : ''}
    <div class="circ">
      <figure class="fig">${disc(a)}<figcaption>The Sun as you face it, zenith up. <span class="roman">I</span> to <span class="roman">IV</span> mark the contacts on its rim. The ruled disc is the Moon at maximum.</figcaption></figure>
      ${contacts(a)}
    </div>
    ${more}
  </div>`;
}

/** The corona, drawn by rule: long streamers along one axis, short plumes at the poles. Nobody knows its true shape before the day. */
export function corona(): string {
  let seed = 2027;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const strokes: string[] = [];
  const tilt = 68;
  for (let i = 0; i < 420; i++) {
    const angle = (i / 420) * 360 + rand() * 0.8;
    const fromAxis = Math.abs(Math.cos(((angle - tilt) * Math.PI) / 180));
    // Streamers reach furthest along the axis, plumes stay short across it.
    const reach = 108 + (20 + 150 * fromAxis ** 5) * (0.45 + rand() * 0.75);
    const start = 101 + rand() * 6;
    const bend = (rand() - 0.5) * 9 * (1 - fromAxis);
    const [x1, y1] = at(angle, start);
    const [x2, y2] = at(angle + bend, reach);
    const [mx, my] = at(angle + bend * 0.4, (start + reach) / 2);
    strokes.push(`M${n(x1)} ${n(y1)}Q${n(mx)} ${n(my)} ${n(x2)} ${n(y2)}`);
  }
  return `<svg class="plate" viewBox="-300 -190 600 380" role="img" aria-label="An ink drawing of the Sun’s corona round the black disc of the Moon, with long streamers to either side and short plumes above and below.">
  <path class="rays" d="${strokes.join('')}"/>
  <circle class="moon-ink" r="100"/>
  <path class="bead" d="M-71 71l-9 9l-9-9l9-9z"/>
</svg>`;
}
