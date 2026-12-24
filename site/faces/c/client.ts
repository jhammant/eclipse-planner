import { plainAnswer } from '../../answer.ts';
import { travelWarning } from '../../facts.ts';
import type { FaceClient } from '../../face.ts';
import { notice, street } from './draw.ts';

const print = document.querySelector<HTMLElement>('#hero-street');
/** The two prints of Tarifa, as the page came. */
const example = print?.innerHTML ?? '';

export const clearAnswer: FaceClient['clearAnswer'] = el => {
  el.innerHTML = '';
  if (print && print.innerHTML !== example) print.innerHTML = example;
};

/** The notice for whatever was asked, and the print of the street re-inked to match. */
export const showAnswer: FaceClient['showAnswer'] = (el, a, town) => {
  if (!a) {
    clearAnswer(el);
    el.innerHTML = '<div class="notice is-none"><p class="bill-head">Notice to the street</p><p class="bill">Nothing to see</p><p class="plain"><strong>No eclipse there on 2 August 2027.</strong></p><p class="aside">The Moon misses the Sun from that street.</p></div>';
    return;
  }
  el.innerHTML = travelWarning(town?.name ?? '') + notice(a, plainAnswer(a), '', town?.name);
  if (print) print.innerHTML = `<div class="print solo">${street(a)}</div><figcaption>${a.name} at about ${a.dark ? a.second!.clock : a.maxClock}, as a print. The Sun’s shape and height are worked out. The street and the colours are a drawing.</figcaption>`;
};
