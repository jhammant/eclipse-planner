/** Reading a page the way a visitor does, whatever face it wears. */

const TAG = /<\/?[a-z!](?:"[^"]*"|'[^']*'|[^'">])*>/gi;

/** What can be read or heard: the text, and the labels of pictures. Never the numbers a drawing is made of. */
export function visible(html) {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(TAG, tag => [...tag.matchAll(/\b(?:aria-label|alt|title|placeholder)="([^"]*)"/g)].map(m => ` ${m[1]} `).join('') || ' ')
    .replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

/**
 * What the front page says about one town, as text: its row in a table, its line in a list or
 * its entry among the spots, depending on the face. Fails if the town isn't there exactly once.
 */
export function townOnFront(html, name) {
  const entries = [...html.matchAll(/<tr\b[\s\S]*?<\/tr>|<li\b[\s\S]*?<\/li>|<a class="spot"[\s\S]*?<\/a>/g)]
    .map(m => m[0]).filter(e => !e.includes('/foreign-travel-advice/') && new RegExp(`<(a|b|button)\\b[^>]*>${name}</\\1>`).test(e));
  if (entries.length !== 1) throw new Error(`${name} stands ${entries.length} times on the front page`);
  return visible(entries[0]);
}

/** A page without the dated facts that quote or link the Foreign Office. What is left may not speak for it. */
export const withoutAdviceFacts = html =>
  html.replace(/<(p|div)\b[^>]*data-source="https:\/\/www\.gov\.uk\/foreign-travel-advice[^"]*"[^>]*data-lasts="31"[^>]*>[\s\S]*?<\/\1>/g, '');
