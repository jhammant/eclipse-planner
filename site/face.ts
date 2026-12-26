/** What a face is: one idea, and the pages drawn with it. The facts come from elsewhere and are the same in all of them. */
import type { Answer } from './answer.ts';
import { expiryScript } from './facts.ts';
import { ORIGIN, rootOf, urlOf, esc, placeFallback, type Page, type TrustPage } from './blocks.ts';
import type { Place } from '../src/places.ts';
import type { PlaceData, Site } from './model.ts';

export interface Ctx {
  site: Site;
  trust: TrustPage[];
  /** This build counts page views. */
  counts: boolean;
}

export interface Face {
  id: string;
  name: string;
  /** The front page's heading: eight words at most. */
  promise: string;
  /** The browser's own colour around the page, light and dark. */
  theme: [string, string];
  /** The whole document around a page. */
  layout(page: Page, ctx: Ctx): string;
  front(ctx: Ctx): string;
  place(p: PlaceData, ctx: Ctx): string;
  /** The page for the eclipse of 2026, which is over. */
  archive(ctx: Ctx): string;
  trust(t: TrustPage, ctx: Ctx): string;
  notFound(ctx: Ctx): string;
}

/** What a face's browser part must offer: its own answer, written into the front page when a spot is checked. */
export interface FaceClient {
  /**
   * `answer` is null where there is no eclipse. Its name belongs to its coordinates and is already
   * safe to put into markup. `town` is set only when the spot is one of our own towns.
   * `travel` goes before the answer where the Foreign Office warns, and after it where we only link.
   */
  showAnswer(el: HTMLElement, answer: Answer | null, town: Place | undefined, travel: { before: string; after: string }): void;
  /** Takes away the answer and the picture that came with it, before anything new is looked up. */
  clearAnswer(el: HTMLElement): void;
}

/**
 * Everything in <head> that is the same for every face. The page for a wrong address can be asked
 * for at any depth, so it says where the site starts, before the first address that needs to know.
 */
export function head(page: Page, face: Face): string {
  const r = rootOf(page.path);
  const url = urlOf(page.path);
  // The share picture shows the day in 2027, so the page about 2026 goes out with the icon alone.
  const past = page.kind === 'archive';
  const share = `${ORIGIN}/${past ? 'icon-512.png' : face.id === 'plain' ? 'eclipse-2027.png' : 'share.png'}`;
  return `<meta charset="utf-8">${page.kind === 'notfound' ? `\n    <base href="${process.env.SITE_BASE ?? '/'}">` : ''}
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}">
    ${page.hidden ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`}
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="${esc(face.name)}">
    <meta property="og:title" content="${esc(page.title)}">
    <meta property="og:description" content="${esc(page.description)}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${share}">
    <meta property="og:image:width" content="${past ? 512 : 1200}">
    <meta property="og:image:height" content="${past ? 512 : 630}">
    <meta name="twitter:card" content="${past ? 'summary' : 'summary_large_image'}">
    <meta name="twitter:title" content="${esc(page.title)}">
    <meta name="twitter:description" content="${esc(page.description)}">
    <meta name="twitter:image" content="${share}">
    <meta name="theme-color" content="${face.theme[0]}" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="${face.theme[1]}" media="(prefers-color-scheme: dark)">
    <link rel="icon" href="${r}favicon.ico" sizes="32x32" vite-ignore>
    ${face.id === 'plain' ? '' : `<link rel="icon" type="image/svg+xml" href="${r}icon.svg" vite-ignore>`}
    <link rel="apple-touch-icon" href="${r}apple-touch-icon.png" vite-ignore>
    <link rel="manifest" href="${r}site.webmanifest" vite-ignore>
    <link rel="stylesheet" href="${r}face.css" vite-ignore>
    ${page.labels.map(l => `<script type="application/ld+json">${JSON.stringify(l).replace(/</g, '\\u003c')}</script>`).join('\n    ')}
    <script>${expiryScript(page.place && placeFallback(page.place.name))}</script>`;
}

/** The planner's own script, for the pages that hold it. Vite puts the built file's name in. */
export const toolScript = (page: Page) => (page.tool ? '<script type="module" src="/src/main.ts"></script>' : '');
