/**
 * Bring a Colander: everything this face draws, as a function of the facts.
 * It runs at build time for the place pages and in the browser for the question box,
 * so it may use nothing but the answer.
 */
import { beside, litSun, slugOf, toMinute, type Answer, type Step } from '../../answer.ts';

type Shape = { dark: boolean; moonX: number; moonY: number; moonR: number; fraction: number };

let serial = 0;
let space = '';
/** Each picture names its own little sun, so two on one page don't share one. */
const fresh = (prefix: string) => `${space}${prefix}${++serial}`;
/** The browser draws into a page that already holds pictures, so it names its own apart. */
export const namespace = (name: string) => { space = name; };

/**
 * One little sun as a pinhole throws it: upside down and back to front.
 * Where it goes fully dark there is no sun to throw, so the hole shows as a faint ring.
 */
function sunSymbol(id: string, s: Shape): string {
  // No colour here: a copy made by <use> takes its paint from the <use>, which the stylesheet can reach.
  const body = s.dark ? '<circle r=".62"/>' : `<path d="${litSun(s, true)}"/>`;
  return `<symbol id="${id}" viewBox="-1.1 -1.1 2.2 2.2" overflow="visible">${body}</symbol>`;
}

/** The holes of a colander, seen from above: one in the middle and five rings. */
const HOLES: [number, number][] = [[0, 0]];
for (const [radius, count, turn] of [[0.17, 6, 0], [0.33, 12, 15], [0.5, 18, 0], [0.66, 24, 7.5], [0.82, 30, 0]] as const) {
  for (let i = 0; i < count; i++) {
    const t = ((360 / count) * i + turn) * (Math.PI / 180);
    HOLES.push([radius * Math.cos(t), radius * Math.sin(t)]);
  }
}

/**
 * The shadow of a colander on sunlit ground, with a little sun under every hole.
 * The lower the Sun, the longer the shadow.
 */
export function shadow(a: Answer, shape: Shape = a, label = ''): string {
  const id = fresh('s');
  // A shadow is as long as the Sun is low. Kept within the picture.
  const stretch = Math.min(1.55, Math.max(1, 1 / Math.tan((Math.max(25, a.sunAltitude) * Math.PI) / 180)));
  const [rx, ry] = [118 * stretch, 118];
  const cx = 30 + rx + 26;
  const width = Math.round(cx + rx + 56);
  const holes = HOLES.map(([x, y]) => `<use href="#${id}" x="${(cx + x * rx - 9).toFixed(1)}" y="${(150 + y * ry - 9).toFixed(1)}" width="18" height="18"/>`).join('');
  const text = label || (shape.dark
    ? `The shadow of a colander in ${a.name} while the Sun is fully covered. No light comes through the holes.`
    : `The shadow of a colander in ${a.name} at ${a.maxClock}. Every hole throws a small picture of the Sun with ${a.about} of it missing.`);
  return `<svg class="shadow${shape.dark ? ' is-dark' : ''}" viewBox="0 0 ${width} 300" role="img" aria-label="${text}">
  <defs>${sunSymbol(id, shape)}</defs>
  <g class="cast">
    <rect x="${(cx - rx - 46).toFixed(0)}" y="134" width="60" height="32" rx="16" class="handle"/>
    <rect x="${(cx + rx - 14).toFixed(0)}" y="134" width="60" height="32" rx="16" class="handle"/>
    <ellipse cx="${cx.toFixed(0)}" cy="150" rx="${rx.toFixed(0)}" ry="${ry}"/>
  </g>
  ${holes}
</svg>`;
}

/** The colander itself: red enamel, white inside, a chip on the rim. */
export function colander(): string {
  const dots = HOLES.filter(([x, y]) => Math.hypot(x, y) < 0.7).map(([x, y]) => `<ellipse cx="${(150 + x * 96).toFixed(1)}" cy="${(88 + y * 34).toFixed(1)}" rx="3.4" ry="1.9"/>`).join('');
  return `<svg class="colander" viewBox="0 0 300 220" role="img" aria-label="A red enamel colander.">
  <path class="foot" d="M104 196h92l8 14H96z"/>
  <path class="bowl" d="M34 88c0 62 46 112 116 112s116-50 116-112z"/>
  <path class="shine" d="M62 118c8 30 28 52 54 64" />
  <rect class="grip" x="2" y="72" width="46" height="26" rx="13"/><rect class="grip" x="252" y="72" width="46" height="26" rx="13"/>
  <ellipse class="rim" cx="150" cy="88" rx="118" ry="44"/>
  <ellipse class="inside" cx="150" cy="88" rx="104" ry="36"/>
  <g class="holes">${dots}</g>
  <path class="chip" d="M232 62l9-3 4 8-8 5z"/>
</svg>`;
}

// Letters punched out of card, five holes wide and seven high.
const GLYPHS: Record<string, string> = {
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111',
  3: '11110000010000101110000010000111110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100', ':': '0000000100000000000000100000', '%': '11001110010001000100010001001110011',
  '?': '01110100010000100010001000000000100', '>': '10000010000010000010001000100010000',
};

/** A figure written in little suns: each hole is the shape the Sun will be. */
export function punched(text: string, shape: Shape, label?: string): string {
  const id = fresh('p');
  let x = 0;
  const marks: string[] = [];
  for (const ch of text) {
    const rows = GLYPHS[ch];
    if (!rows) { x += 3; continue; }
    const wide = rows.length / 7;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] === '1') marks.push(`<use href="#${id}" x="${(x + (i % wide)) * 10}" y="${Math.floor(i / wide) * 10}" width="9" height="9"/>`);
    }
    x += wide + 1;
  }
  // Where only a sliver is left, each hole also shows faintly, or nobody could read the figure.
  const thin = !shape.dark && shape.fraction > 0.8;
  const holes = thin ? `<g class="holes">${marks.join('').replaceAll(`#${id}`, `#${id}h`)}</g>` : '';
  const hole = thin ? `<symbol id="${id}h" viewBox="-1.1 -1.1 2.2 2.2" overflow="visible"><circle r=".7"/></symbol>` : '';
  const access = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="punched${shape.dark ? ' is-dark' : ''}" viewBox="-2 -2 ${(x - 1) * 10 + 3} 73" ${access}><defs>${sunSymbol(id, shape)}${hole}</defs>${holes}${marks.join('')}</svg>`;
}

/** One little sun, for a list or a row of moments. */
export function sun(shape: Shape, size = 28): string {
  const body = shape.dark ? '<circle r=".8" class="out"/>' : `<path d="${litSun(shape, true)}" class="lit"/>`;
  return `<svg class="sun${shape.dark ? ' is-dark' : ''}" viewBox="-1.15 -1.15 2.3 2.3" width="${size}" height="${size}" aria-hidden="true"><circle r="1.12" class="hole"/>${body}</svg>`;
}

/** Five moments from first touch to last, as the card will show them. */
export function moments(steps: Step[]): string {
  if (steps.length < 5) return '';
  return `<ol class="moments" aria-label="What a pinhole shows, from start to finish">${steps.map(s =>
    `<li>${sun(s, 44)}<span>${s.clock}</span></li>`).join('')}</ol>`;
}

// ---------------------------------------------------------------- what it says

export const kindOf = (a: Answer) => (a.kind === 'total' ? 'dark' : a.kind === 'edge' ? 'edge' : a.fraction >= 0.9 ? 'nearly' : 'bite');

/** The heading over a place: what happens there, in the words of somebody who has been. */
export function heading(a: Answer): string {
  switch (kindOf(a)) {
    case 'dark': return `${a.name} goes dark`;
    case 'edge': return `${a.name} is too close to call`;
    case 'nearly': return `${a.name} does not go dark`;
    default: return `${a.name} gets a bite out of the Sun`;
  }
}

/** The figure written in suns. */
export function figure(a: Answer): string {
  if (a.totalRange) return `${punched('100%', a)}<strong>Dark for ${a.length}</strong>`;
  if (a.dark && a.minuteTimes) return punched('100%', a);
  if (a.kind === 'total') {
    const s = Math.round(a.seconds);
    const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    return `${punched(text, a)}<strong>${a.length} of darkness</strong>`;
  }
  if (a.kind === 'edge') return punched('?', a, 'Not known');
  const pct = a.fraction > 0.999 ? '>99%' : `${Math.min(99, Math.round(a.fraction * 100))}%`;
  return punched(pct, a, `${a.covered} of the Sun covered`);
}

/** One line beside the answer, never in place of it. */
export function aside(a: Answer): string {
  if (a.cut) return `At ${a.cut} the Sun is too low to throw a picture on the ground. You’ll need a clear view to the ${a.compass}.`;
  switch (kindOf(a)) {
    case 'dark': return 'The little suns on the ground go out while the Sun is covered. The colander shows you that. It can’t tell you when to look.';
    case 'edge': return 'We can’t promise the dark here. Only further inside the path does the colander have no doubts.';
    case 'nearly': return `${a.covered} is not dark. The little suns thin to slivers and then fatten again. Glasses on the whole time.`;
    default: return `Hold a colander over the pavement at ${toMinute(a.maxClock)} and every hole throws a Sun with a bite out of it.`;
  }
}

/** The whole answer block: on a place page it is built once, on the front page for whatever was asked. `town` is one of ours, with a page to link to. */
export function answerBlock(a: Answer, plain: string, r: string, links: { town?: string; sky?: string; next?: string; actions?: string }): string {
  const { town, sky = '', next, actions = '' } = links;
  const more = town
    ? `<p class="next"><a href="${r}places/${slugOf(town)}.html">${town}’s own page</a> has the times and the sky in past years.</p>` : '';
  return `<div class="answer is-${kindOf(a)}">
    <div class="figure">${figure(a)}</div>
    <p class="plain" data-answer><strong>${plain}</strong></p>
    ${beside(a)}
    ${sky}
    <p class="aside">${aside(a)}</p>
    ${next ? `<p class="nearest">${next}</p>` : ''}
    ${moments(a.steps)}
    ${actions}
    ${more}
  </div>`;
}
