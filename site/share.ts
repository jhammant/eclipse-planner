/**
 * The picture a link shows when it is shared, and the icon, for one face. Prints an SVG.
 *
 *   FACE=a node --experimental-strip-types site/share.ts share > share.svg
 *   FACE=a node --experimental-strip-types site/share.ts icon > icon.svg
 *
 * The words are <text> naming a font file. scripts/outline-text.py turns them into outlines,
 * and rsvg-convert makes the PNG (see the README).
 */
import { faceId } from './render.ts';
import { site } from './model.ts';
import { toMinute } from './answer.ts';
import * as a from './faces/a/draw.ts';
import * as b from './faces/b/draw.ts';
import * as c from './faces/c/draw.ts';

const s = site();
const at = (name: string) => s.all.find(p => p.name === name)!.answer;
const put = (svg: string, x: number, y: number, w: number, h: number) => svg.replace('<svg ', `<svg x="${x}" y="${y}" width="${w}" height="${h}" `);
const frame = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;

const STREET = `.sky{fill:#f4efe2}.gouge{stroke:#161616;stroke-width:2.2;stroke-linecap:round;fill:none;opacity:.42}.sun{fill:#ffc629;stroke:#161616;stroke-width:.08;stroke-linejoin:round}.moon-faint{fill:none}.moon{fill:#0d0e24}.nick{stroke:#f4efe2;stroke-width:2.6;stroke-linecap:round;fill:none}.wall{fill:#fffdf6;stroke:#161616;stroke-width:4;stroke-linejoin:round}.roof{fill:#d8342b;stroke:#161616;stroke-width:4;stroke-linejoin:round}.hole,.cock{fill:#161616}.stripe-a{fill:#d8342b;stroke:#161616;stroke-width:2.5}.stripe-b{fill:#fffdf6;stroke:#161616;stroke-width:2.5}.string{fill:none;stroke:#161616;stroke-width:2}.flag-a{fill:#d8342b;stroke:#161616;stroke-width:1.6}.flag-b{fill:#ffc629;stroke:#161616;stroke-width:1.6}.post{stroke:#161616;stroke-width:4}.kerb{stroke:#161616;stroke-width:8}.is-night .sky{fill:#1c1e4a}.is-night .gouge{stroke:#f4efe2;opacity:.3}.is-night .wall{fill:#2c2f6b;stroke:#0d0e24}.is-night .roof{fill:#7a2320;stroke:#0d0e24}.is-night .hole{fill:#0d0e24}.is-night .cock{fill:#9d9ec6}.is-night .post{stroke:#9d9ec6}.is-night .kerb,.is-night .string{stroke:#0d0e24}.is-night .stripe-a,.is-night .flag-a{fill:#7a2320;stroke:#0d0e24}.is-night .stripe-b{fill:#8f90b8;stroke:#0d0e24}.is-night .flag-b{fill:#8a7430;stroke:#0d0e24}`;

const shares: Record<string, () => string> = {
  a: () => frame(1200, 630, `<style>.cast ellipse,.cast .handle{fill:#2e2480}.shadow use{fill:#ffd84d}.bowl,.grip{fill:#c4301b}.rim{fill:#e0513b}.inside{fill:#fff7e0}.holes ellipse{fill:#251c66}.foot{fill:#8e1f10}.shine{fill:none;stroke:#fff;stroke-width:7;stroke-linecap:round;opacity:.45}.chip{fill:#1d1a2e}.lettering{fill:#251c66}</style>
  <rect width="1200" height="630" fill="#ffd84d"/>
  ${put(a.shadow(at('Tarifa'), at('Tarifa').steps[1]), 560, 150, 640, 440)}
  <g transform="translate(940 20) rotate(14)">${put(a.colander(), 0, 0, 230, 170)}</g>
  <text data-font="grandstander-800" x="64" y="190" font-size="92">Will it go dark</text><text data-font="grandstander-800" x="64" y="282" font-size="92">where you’re</text><text data-font="grandstander-800" x="64" y="374" font-size="92">staying?</text>
  <text data-font="grandstander-800" x="64" y="500" font-size="46">Bring a Colander</text>
  <text data-font="andika-bold" x="64" y="556" font-size="34">The solar eclipse of Monday 2 August 2027</text>`),
  b: () => frame(1200, 630, `<style>.rays{fill:none;stroke:#14161a;stroke-width:.85;stroke-linecap:round;opacity:.9}.moon-ink{fill:#14161a}.bead{fill:#a3134a}.lettering{fill:#14161a}</style>
  <rect width="1200" height="630" fill="#eceeed"/>
  <path d="M60 96h1080M60 102h1080M60 560h1080" stroke="#14161a" stroke-width="1.5"/>
  ${put(b.corona(), 560, 118, 640, 430)}
  <text data-font="oldstandard-regular" x="60" y="68" font-size="34" letter-spacing="14">SECOND CONTACT</text>
  <text data-font="oldstandard-regular" x="60" y="250" font-size="88">Your four</text><text data-font="oldstandard-regular" x="60" y="344" font-size="88">contact times,</text><text data-font="oldstandard-regular" x="60" y="438" font-size="88">worked out</text>
  <text data-font="oldstandard-italic" x="60" y="604" font-size="30">Local circumstances for the total eclipse of the Sun, Monday 2 August 2027</text>`),
  c: () => {
    const tarifa = at('Tarifa');
    const before = tarifa.steps[1];
    return frame(1200, 630, `<style>${STREET}.lettering{fill:#161616}</style>
  <rect width="1200" height="630" fill="#f4efe2"/>
  ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map(i => `<path fill="${i % 2 ? '#fffdf6' : '#d8342b'}" stroke="#161616" stroke-width="4" d="M${i * 56} 0h56v40a28 16 0 0 1-56 0z"/>`).join('')}
  <path d="M0 3h1200" stroke="#161616" stroke-width="8"/>
  <g transform="rotate(-1.6 320 440)"><rect x="52" y="300" width="492" height="312" fill="#161616"/>${put(c.street(tarifa, before), 58, 306, 480, 300)}<rect x="52" y="284" width="118" height="50" fill="#ffc629" stroke="#161616" stroke-width="6"/><text data-font="londrina-black" x="68" y="324" font-size="40">${before.clock}</text></g>
  <g transform="rotate(1.3 880 440)"><rect x="632" y="300" width="492" height="312" fill="#161616"/>${put(c.street(tarifa), 638, 306, 480, 300)}<rect x="632" y="284" width="118" height="50" fill="#ffc629" stroke="#161616" stroke-width="6"/><text data-font="londrina-black" x="648" y="324" font-size="40">${toMinute(tarifa.second!.clock)}</text></g>
  <text data-font="londrina-black" x="56" y="150" font-size="104">Does your street go dark</text><text data-font="londrina-black" x="56" y="246" font-size="104">on 2 August?</text>
  <text data-font="londrina-black" fill="#ad2019" x="800" y="246" font-size="76">Two Dawns</text>`);
  },
};

const icons: Record<string, () => string> = {
  a: () => frame(64, 64, '<rect width="64" height="64" rx="12" fill="#ffd84d"/><circle cx="32" cy="32" r="27" fill="#2e2480"/><g fill="#ffd84d"><path d="M19 17a8 8 0 1 0 10 10a10 10 0 0 1-10-10z"/><path d="M39 17a8 8 0 1 0 10 10a10 10 0 0 1-10-10z"/><path d="M19 37a8 8 0 1 0 10 10a10 10 0 0 1-10-10z"/><path d="M39 37a8 8 0 1 0 10 10a10 10 0 0 1-10-10z"/></g>'),
  b: () => frame(64, 64, '<rect width="64" height="64" fill="#eceeed"/><circle cx="35" cy="29" r="20" fill="none" stroke="#14161a" stroke-width="5"/><path fill="#a3134a" d="M19 33l11 11l-11 11l-11-11z"/>'),
  c: () => frame(64, 64, '<rect width="64" height="64" fill="#f4efe2"/><path fill="#ffc629" stroke="#161616" stroke-width="4.5" stroke-linejoin="round" d="M4 41a13 13 0 0 1 26 0zM34 41a13 13 0 0 1 26 0z"/><path fill="#161616" d="M0 39h64v13h-64z"/>'),
};

const what = process.argv[2] === 'icon' ? icons : shares;
const id = faceId();
if (!what[id]) throw new Error(`The face "${id}" has no ${process.argv[2] ?? 'share'} picture of its own.`);
process.stdout.write(what[id]());
