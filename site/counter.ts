/**
 * The page counter's only setting. The bundle and the sentence on the Privacy page are both
 * written from it, so one can't be on while the other says it is off. Vite's own .env files are
 * switched off in vite.config.ts for the same reason.
 */
export interface Counter { key: string; host: string }

export function counter(): Counter {
  return { key: process.env.VITE_POSTHOG_KEY ?? '', host: process.env.VITE_POSTHOG_HOST || 'https://eu.i.posthog.com' };
}
