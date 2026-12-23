import { findPlace } from '../../../src/places.ts';
import { duration } from '../../../src/eclipse.ts';
import type { Answer } from '../../answer.ts';
import { answerBlock, namespace, shadow } from './draw.ts';

namespace('live-');

function plain(a: Answer): string {
  if (a.kind === 'total') return `Total in ${a.name} for ${duration(a.seconds)}, from ${a.second!.clock} ${a.zoneName}.`;
  if (a.kind === 'edge') return `${a.name} is on the edge of the path and may miss totality. Most covered at ${a.maxClock} ${a.zoneName}.`;
  return `Partial in ${a.name}: ${a.covered} of the Sun covered at ${a.cut ? `${a.cut}, ` : ''}${a.maxClock} ${a.zoneName}.`;
}

const short = (name: string) => (name.length > 28 ? name.split(',')[0] : name);

/** The answer in this face's own hand, under the question box. The picture beside it changes to match. */
export function showAnswer(el: HTMLElement, answer: Answer | null, name: string): void {
  const picture = document.querySelector<HTMLElement>('#hero-shadow');
  if (!answer) {
    el.innerHTML = '<div class="answer is-none"><p class="plain"><strong>No eclipse there on 2 August 2027.</strong></p><p class="aside">Leave the colander in the cupboard. Try a town further west.</p></div>';
    return;
  }
  const a = { ...answer, name: short(answer.name) };
  el.innerHTML = answerBlock(a, plain(a), '', Boolean(findPlace(name)));
  if (picture) picture.innerHTML = shadow(a) + `<figcaption>${a.name} at ${a.maxClock}: what the holes of a colander throw on the ground.</figcaption>`;
}
