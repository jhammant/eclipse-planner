import { findPlace } from '../../../src/places.ts';
import { duration } from '../../../src/eclipse.ts';
import type { Answer } from '../../answer.ts';
import { entry, namespace } from './draw.ts';

namespace('live-');

function plain(a: Answer): string {
  if (a.kind === 'total') return `Total in ${a.name} for ${duration(a.seconds)}, from ${a.second!.clock} ${a.zoneName}.`;
  if (a.kind === 'edge') return `${a.name} is on the edge of the path and may miss totality. Most covered at ${a.maxClock} ${a.zoneName}.`;
  return `Partial in ${a.name}: ${a.covered} of the Sun covered at ${a.cut ? `${a.cut}, ` : ''}${a.maxClock} ${a.zoneName}.`;
}

const short = (name: string) => (name.length > 28 ? name.split(',')[0] : name);

/** The entry for whatever was asked, set like the entries of the place pages. */
export function showAnswer(el: HTMLElement, answer: Answer | null, name: string): void {
  if (!answer) {
    el.innerHTML = '<div class="entry is-none"><p class="plain"><strong>No eclipse is visible there on 2 August 2027.</strong></p><p class="aside">Outside the penumbra. This almanac has no entry for it.</p></div>';
    return;
  }
  const a = { ...answer, name: short(answer.name) };
  el.innerHTML = entry(a, plain(a), '', Boolean(findPlace(name)));
}
