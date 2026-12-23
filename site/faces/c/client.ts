import { findPlace } from '../../../src/places.ts';
import { duration } from '../../../src/eclipse.ts';
import type { Answer } from '../../answer.ts';
import { notice, street } from './draw.ts';

function plain(a: Answer): string {
  if (a.kind === 'total') return `Total in ${a.name} for ${duration(a.seconds)}, from ${a.second!.clock} ${a.zoneName}.`;
  if (a.kind === 'edge') return `${a.name} is on the edge of the path and may miss totality. Most covered at ${a.maxClock} ${a.zoneName}.`;
  return `Partial in ${a.name}: ${a.covered} of the Sun covered at ${a.cut ? `${a.cut}, ` : ''}${a.maxClock} ${a.zoneName}.`;
}

const short = (name: string) => (name.length > 28 ? name.split(',')[0] : name);

/** The notice for whatever was asked, and the print of the street re-inked to match. */
export function showAnswer(el: HTMLElement, answer: Answer | null, name: string): void {
  if (!answer) {
    el.innerHTML = '<div class="notice is-none"><p class="bill-head">Notice to the street</p><p class="bill">Nothing to see</p><p class="plain"><strong>No eclipse there on 2 August 2027.</strong></p><p class="aside">The Moon misses the Sun from that street. Try a town further west.</p></div>';
    return;
  }
  const a = { ...answer, name: short(answer.name) };
  el.innerHTML = notice(a, plain(a), '', Boolean(findPlace(name)));
  const print = document.querySelector<HTMLElement>('#hero-street');
  if (print) print.innerHTML = `<div class="print solo">${street(a)}</div><figcaption>${a.name} at ${a.dark ? a.second!.clock : a.maxClock}, as a print. The Sun’s shape and height are worked out. The street and the colours are a drawing.</figcaption>`;
}
