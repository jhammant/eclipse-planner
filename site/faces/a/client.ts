import { plainAnswer } from '../../answer.ts';
import { travelWarning } from '../../facts.ts';
import type { FaceClient } from '../../face.ts';
import { answerBlock, namespace, shadow } from './draw.ts';

namespace('live-');

const picture = document.querySelector<HTMLElement>('#hero-shadow');
/** Tarifa's shadow, as the page came. It goes back whenever there is no answer to draw. */
const example = picture?.innerHTML ?? '';

/** Takes away the answer and the picture that belonged to it. */
export const clearAnswer: FaceClient['clearAnswer'] = el => {
  el.innerHTML = '';
  if (picture && picture.innerHTML !== example) picture.innerHTML = example;
};

/** The answer in this face's own hand, under the question box. The picture beside it changes to match. */
export const showAnswer: FaceClient['showAnswer'] = (el, a, town) => {
  if (!a) {
    clearAnswer(el);
    el.innerHTML = '<div class="answer is-none"><p class="plain"><strong>No eclipse there on 2 August 2027.</strong></p><p class="aside">Leave the colander in the cupboard.</p></div>';
    return;
  }
  el.innerHTML = travelWarning(town?.name ?? '') + answerBlock(a, plainAnswer(a), '', town?.name);
  if (picture) picture.innerHTML = shadow(a) + `<figcaption>${a.name}, drawn for ${a.maxClock}: what the holes of a colander throw on the ground. It shows the shape of the Sun, not when to look.</figcaption>`;
};
