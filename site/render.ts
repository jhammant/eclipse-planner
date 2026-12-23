/** Every page of the site for one face. */
import { crumbs, eventLabel, pageLabel, siteLabel, trustPages, type Page } from './blocks.ts';
import type { Ctx, Face } from './face.ts';
import { site } from './model.ts';
import plain from './faces/plain/face.ts';
import a from './faces/a/face.ts';
import b from './faces/b/face.ts';
import c from './faces/c/face.ts';

export const FACES = ['plain', 'a', 'b', 'c'] as const;
export type FaceId = (typeof FACES)[number];

export const faceId = (): FaceId => {
  const id = process.env.FACE ?? 'plain';
  if (!(FACES as readonly string[]).includes(id)) throw new Error(`FACE must be one of ${FACES.join(', ')}, not ${id}`);
  return id as FaceId;
};

const ALL: Partial<Record<FaceId, Face>> = { plain, a, b, c };

export function loadFace(id: FaceId = faceId()): Face {
  const face = ALL[id];
  if (!face) throw new Error(`Face ${id} is not built yet`);
  return face;
}

export function context(face: Face, counts = Boolean(process.env.VITE_POSTHOG_KEY)): Ctx {
  return { site: site(), trust: trustPages(site(), face.name, counts), counts };
}

export function pages(face: Face, ctx: Ctx = context(face)): Page[] {
  const front: Page = {
    path: 'index.html', kind: 'front', tool: true,
    title: `${face.name}: the solar eclipse of 2 August 2027`,
    description: face.description,
    main: face.front(ctx),
    labels: [siteLabel(face.name, face.description)],
  };
  const places = ctx.site.all.map((p): Page => ({
    path: `places/${p.slug}.html`, kind: 'place', place: p,
    title: face.placeTitle(p), description: face.placeDescription(p),
    main: face.place(p, ctx),
    labels: [eventLabel(p), crumbs([[face.name, 'index.html'], [p.name, `places/${p.slug}.html`]])],
  }));
  const trust = ctx.trust.map((t): Page => ({
    path: t.path, kind: 'trust', title: t.title, description: t.description,
    main: face.trust(t, ctx), labels: [pageLabel(t.type, t.title, t.path)],
  }));
  const archive: Page = {
    path: '2026/index.html', kind: 'archive', tool: true, hidden: true,
    title: 'The eclipse of 12 August 2026, replayed',
    description: 'This eclipse is over. Replay the solar eclipse of 12 August 2026 from your own spot, or plan for 2 August 2027.',
    main: face.archive(ctx), labels: [pageLabel('WebPage', 'The eclipse of 12 August 2026, replayed', '2026/index.html')],
  };
  const lost: Page = {
    path: '404.html', kind: 'notfound', hidden: true,
    title: `Page not found on ${face.name}`,
    description: 'There is no page at this address. Check a town or a postcode for the eclipse of 2 August 2027, or pick a place from the list.',
    main: face.notFound(ctx), labels: [],
  };
  return [front, ...places, ...trust, archive, lost];
}

export const document = (face: Face, page: Page, ctx: Ctx) => face.layout(page, ctx);
