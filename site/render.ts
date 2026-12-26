/** Every page of the site for one face. */
import { archive as past } from '../src/eclipse.ts';
import { day } from './facts.ts';
import { crumbs, pageLabel, placeText, trustPages, type Page } from './blocks.ts';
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
  const { date } = ctx.site.eclipse;
  const planner = date ? `Solar eclipse planner for ${day(date)}` : 'Solar eclipse planner';
  const branded = `${face.name} | ${planner}`;
  const home = {
    title: branded.length <= 60 ? branded : planner,
    description: 'Check local times for the solar eclipse, how much of the Sun the Moon will cover and whether hills or buildings could block your view.',
  };
  const front: Page = {
    path: 'index.html', kind: 'front', tool: true, ...home,
    main: face.front(ctx), labels: [pageLabel('WebSite', 'index.html', home)],
  };
  const places = ctx.site.all.map((p): Page => {
    const text = placeText(p, date);
    return {
      path: p.path, kind: 'place', place: p, ...text,
      main: face.place(p, ctx),
      labels: [pageLabel('WebPage', p.path, text), crumbs([[face.name, ''], [p.name, p.path]])],
    };
  });
  const trust = ctx.trust.map((t): Page => ({
    path: t.path, kind: 'trust', title: t.title, description: t.description,
    main: face.trust(t, ctx), labels: [pageLabel(t.type, t.path, t)],
  }));
  const replay = {
    title: past.date ? `Replay the solar eclipse of ${day(past.date)}` : 'Replay the previous solar eclipse',
    description: 'See how the past solar eclipse looked from your town or postcode. This eclipse is over.',
  };
  const archive: Page = {
    path: '2026/index.html', kind: 'archive', tool: true, hidden: true, ...replay,
    main: face.archive(ctx), labels: [pageLabel('WebPage', '2026/index.html', replay)],
  };
  const lost: Page = {
    path: '404.html', kind: 'notfound', hidden: true,
    title: `Eclipse planner page not found | ${face.name}`,
    description: 'There is no page at this address. Return to the solar eclipse planner or choose a place from the list.',
    main: face.notFound(ctx), labels: [],
  };
  return [front, ...places, ...trust, archive, lost];
}

export const document = (face: Face, page: Page, ctx: Ctx) => face.layout(page, ctx);
