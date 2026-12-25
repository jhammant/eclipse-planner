/**
 * Two Dawns: one street, cut like a lino print, under whatever sky the facts give it.
 * Runs at build time for the place pages and in the browser for the question box,
 * so it may use nothing but the answer.
 */
import { beside, litSun, slugOf, toMinute, type Answer, type Step } from '../../answer.ts';

type Shape = { dark: boolean; moonX: number; moonY: number; moonR: number; fraction: number };

/** How the print is inked. The tints are a drawing of more and less daylight, not a measurement of it. */
export const lightOf = (s: Shape) => (s.dark ? 'night' : s.fraction >= 0.97 ? 'dusk' : s.fraction >= 0.8 ? 'dim' : 'day');

const n = (v: number) => (Math.round(v * 10) / 10).toString();

/** The same cuts every time, so a page never changes between two builds. */
function cutter(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

/** The gouge marks a lino cutter leaves in an open sky. They lean away from the Sun. */
function gouges(sx: number, sy: number): string {
  const rand = cutter(1927);
  const out: string[] = [];
  for (let i = 0; i < 46; i++) {
    const x = 14 + rand() * 452;
    const y = 12 + rand() * 150;
    const far = Math.hypot(x - sx, y - sy);
    if (far < 46 || (x > 214 && x < 316 && y > 14)) continue;
    const reach = 7 + rand() * 9;
    const [ux, uy] = [(x - sx) / far, (y - sy) / far];
    out.push(`M${n(x)} ${n(y)}l${n(ux * reach)} ${n(uy * reach)}`);
  }
  return out.join('');
}

/** The corona as a cutter would leave it: a few short nicks round a black disc, no glow. */
function nicks(): string {
  const rand = cutter(136);
  const out: string[] = [];
  for (let i = 0; i < 22; i++) {
    const t = ((i / 22) * 360 + rand() * 8) * (Math.PI / 180);
    // Longer to the sides than above and below, as the Sun's streamers usually lie.
    const reach = 5 + 13 * Math.abs(Math.cos(t - 0.4)) ** 2 * (0.6 + rand() * 0.6);
    out.push(`M${n(Math.cos(t) * 23)} ${n(Math.sin(t) * 23)}L${n(Math.cos(t) * (23 + reach))} ${n(Math.sin(t) * (23 + reach))}`);
  }
  return out.join('');
}

/** The weathercock on the tall house, its arrow towards the Sun. It is made of iron and has no opinions. */
const COCK = [
  'M-30 -1.6h54v3.2h-54z', 'M20 -7.5l13 7.5l-13 7.5z', 'M-33 -7l9 7l-9 7z',
  'M-3.5 0v-8h2.6v8z', 'M3.5 0v-8h2.6v8z',
  'M-12 -15a12 8.5 0 1 1 24 0a12 8.5 0 1 1-24 0z',
  'M3 -17l5-13l8 3l-3 14z', 'M6.5 -29.5a5 5 0 1 1 10 0a5 5 0 1 1-10 0z',
  'M15.5 -32l8 3l-7.5 2.6z', 'M6 -32.5l1-6.5l3.2 3.6l2-6.4l2.6 5.8l3.2-3.2l-1.6 7z',
  'M13.2 -25a2 2.8 0 1 1 4 0a2 2.8 0 1 1-4 0z',
  'M-7 -19c-7-5-12-13-9-24c6 5 9 11 12 21z', 'M-8 -15c-9-4-18-11-19-21c8 3 15 8 21 17z', 'M-9 -11c-9-1-19-4-23-12c9 0 17 3 24 8z',
].map(d => `<path d="${d}"/>`).join('');

/** Where the Sun hangs in the print: higher when it is higher, and always over the low roofs to the right. */
const sunAt = (altitude: number): [number, number] => [352, Math.max(40, Math.min(150, 196 - (altitude / 90) * 172))];

/**
 * The street at one moment. The sky's ink follows how much of the Sun is covered,
 * the Sun's height follows its real height, and its shape is its real shape.
 */
export function street(a: Answer, shape: Shape = a, label = ''): string {
  const light = lightOf(shape);
  const [sx, sy] = sunAt(a.sunAltitude);
  const lit = litSun(shape);
  const text = label || (shape.dark
    ? `A lino print of a market street in the dark, at ${a.second ? toMinute(a.second.clock) : a.maxClock} in the morning. The Sun is a black disc above the roofs.`
    : `A lino print of a market street at ${a.maxClock}. Above the roofs the Sun has ${a.about} of it missing.`);
  const sun = shape.dark
    ? `<g transform="translate(${n(sx)} ${n(sy)})"><path class="nick" d="${nicks()}"/><circle class="moon" r="20"/></g>`
    : `<g transform="translate(${n(sx)} ${n(sy)}) scale(20)"><circle class="moon-faint" r="1"/><path class="sun" d="${lit}"/></g>`;
  const stripes = [0, 1, 2, 3, 4, 5, 6].map(i => `<path class="${i % 2 ? 'stripe-b' : 'stripe-a'}" d="M${118 + i * 16} 206h16l4 26h-16z"/>`).join('');
  // Bunting hung on a slack string from the gable to the tall house.
  const flags = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const t = 0.13 + i * 0.12;
    const x = (1 - t) ** 2 * 56 + 2 * t * (1 - t) * 150 + t * t * 262;
    const y = (1 - t) ** 2 * 126 + 2 * t * (1 - t) * 172 + t * t * 104;
    return `<path class="${i % 2 ? 'flag-b' : 'flag-a'}" d="M${n(x - 6)} ${n(y)}h12l-6 15z"/>`;
  }).join('');
  return `<svg class="street is-${light}" viewBox="0 0 480 300" role="img" aria-label="${text}">
  <rect class="sky" width="480" height="300"/>
  <path class="gouge" d="${gouges(sx, sy)}"/>
  ${sun}
  <g class="houses">
    <path class="wall" d="M0 300V176l56-52l56 52v124z"/>
    <path class="roof" d="M-6 180l62-58l62 58l-8 4l-54-50l-54 50z"/>
    <path class="wall" d="M112 300V150h122v150z"/>
    <path class="roof" d="M106 150h134v-10h-134z"/>
    <path class="wall" d="M234 300V132l31-34l31 34v168z"/>
    <path class="roof" d="M228 136l37-42l37 42l-8 3l-29-33l-29 33z"/>
    <path class="wall" d="M296 300V212h104v88z"/>
    <path class="roof" d="M290 212h116v-9h-116z"/>
    <path class="wall" d="M400 300V182h80v118z"/>
    <path class="roof" d="M394 182h92v-9h-92z"/>
    <path class="hole" d="M22 204h24v30h-24zM68 204h24v30h-24zM40 256h32v44h-32zM128 166h22v26h-22zM162 166h22v26h-22zM196 166h22v26h-22zM126 246h50v54h-50zM190 246h30v54h-30zM253 148h24v28h-24zM253 194h24v28h-24zM250 250h30v50h-30zM310 228h30v26h-30zM356 228h30v26h-30zM330 270h36v30h-36zM414 198h20v26h-20zM448 198h20v26h-20zM426 252h30v48h-30z"/>
    ${stripes}
  </g>
  <path class="string" d="M56 126Q150 172 262 104"/>${flags}
  <g class="vane" transform="translate(265 70)"><path class="post" d="M0 0v26"/><g class="cock" transform="scale(1.15)">${COCK}</g></g>
  <path class="kerb" d="M0 296h480"/>
</svg>`;
}

/** One square of sky with the Sun in it. */
export function tile(shape: Shape, size = 44): string {
  const lit = litSun(shape);
  return `<svg class="tile is-${lightOf(shape)}" viewBox="-1.6 -1.6 3.2 3.2" width="${size}" height="${size}" aria-hidden="true"><rect class="sky" x="-1.6" y="-1.6" width="3.2" height="3.2"/>${shape.dark ? '<circle class="moon" r="1"/>' : `<path class="sun" d="${lit}"/>`}</svg>`;
}

/** The sky over the street, five times between first touch and last. */
export function sky(steps: Step[]): string {
  if (steps.length < 5) return '';
  return `<ol class="sky-strip" aria-label="The sky over the street, from first touch to last">${steps.map(s =>
    `<li>${tile(s)}<span>${s.clock}</span></li>`).join('')}</ol>`;
}

// ---------------------------------------------------------------- what it says

export const kindOf = (a: Answer) => (a.kind === 'total' ? 'dark' : a.kind === 'edge' ? 'line' : a.fraction >= 0.9 ? 'light' : 'bite');

/** The heading over a place. */
export function heading(a: Answer): string {
  switch (kindOf(a)) {
    case 'dark': return `${a.name}, dark at ${toMinute(a.second!.clock)}`;
    case 'line': return `${a.name}, on the line`;
    case 'light': return `${a.name} stays light`;
    default: return `${a.name} keeps its daylight`;
  }
}

/** The big line of the notice. */
export function bill(a: Answer): string {
  switch (kindOf(a)) {
    case 'dark': return `Dark at ${toMinute(a.second!.clock)}`;
    case 'line': return 'On the line';
    case 'light': return 'No dark here';
    default: return 'One dawn only';
  }
}

/** One line under the answer, in the voice of a notice pinned up in the street. */
export function aside(a: Answer): string {
  switch (kindOf(a)) {
    case 'dark': return `Day ends at about ${a.second!.clock} and starts again at about ${a.third!.clock}. Be outside by ${toMinute(a.first!.clock)}, when the Moon takes its first bite.`;
    case 'line': return 'The edge of the shadow runs through here. Nobody can promise which side of the street it takes.';
    case 'light': return `${a.covered} of the Sun is covered at ${toMinute(a.maxClock)}, and what is left still lights the street. The dark passes close by.`;
    default: return `The Moon takes ${a.about} of the Sun at ${toMinute(a.maxClock)} and gives it back. The street stays bright.`;
  }
}

/** The whole notice: on a place page it is built once, on the front page for whatever was asked. */
export function notice(a: Answer, plain: string, r: string, town = '', next = ''): string {
  const more = town
    ? `<p class="next">There is a page for <a href="${r}places/${slugOf(town)}.html">${town}</a> with the morning by the clock, the sky in past years and a calendar file.</p>` : '';
  return `<div class="notice is-${kindOf(a)}">
    <p class="bill-head">Notice to the street</p>
    <p class="bill">${bill(a)}</p>
    <p class="plain" data-answer><strong>${plain}</strong></p>
    ${beside(a)}
    <p class="aside">${aside(a)}</p>
    ${next ? `<p class="nearest">${next}</p>` : ''}
    ${sky(a.steps)}
    ${more}
  </div>`;
}
