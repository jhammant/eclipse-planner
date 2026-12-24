/** Shared by the browser part of every face. Runs only in the browser and in the tests of it. */

/** A name from a search or a link is somebody else's text. It goes into a page as text, never as markup. */
export const escapeText = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * "Granada, Nicaragua" from the long line an address service returns: what it is and which country,
 * so a namesake can't pass for the place somebody meant. `more` adds the region, for telling two
 * places in one country apart.
 */
export function shortName(full: string, more = false): string {
  const parts = full.split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return full.trim();
  // A house number alone is no name.
  const first = /^\d{1,4}\w?$/.test(parts[0]) && parts.length > 2 ? `${parts[0]} ${parts[1]}` : parts[0];
  const last = parts[parts.length - 1];
  const region = more ? parts.slice(1, -1).filter(s => !/\d/.test(s) && !first.includes(s)).pop() : undefined;
  return [first, region, last].filter(Boolean).join(', ');
}
