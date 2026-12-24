/**
 * The one rule about eyes. It stands beside every answer, in every face, in the planner and in
 * the calendar files. It has no reading day and never leaves a page: nothing here is dated, and
 * nothing here depends on a script.
 */
export const NASA_SAFETY = 'https://science.nasa.gov/eclipses/safety/';

/** `total` only where totality is promised. Anywhere else no moment is safe without glasses. */
export function eyeWords(total: boolean): string {
  return total
    ? 'Eclipse glasses stay on through every partial phase. Only inside the path, and only while the bright Sun is completely covered, may they come off. Put them back on the moment light returns. Never decide by a colander, a clock or this page.'
    : 'Eclipse glasses stay on the whole time here. No moment of this eclipse is safe to look at without them. Never decide by a colander, a clock or this page.';
}

/** `data-keep` tells the script that takes old facts away to leave this where it is. */
export function eyeRule(total: boolean): string {
  const [first, ...rest] = eyeWords(total).split('. ');
  return `<p class="eyes" data-keep><strong>${first}.</strong> ${rest.join('. ')} <a href="${NASA_SAFETY}">NASA on watching safely</a></p>`;
}
