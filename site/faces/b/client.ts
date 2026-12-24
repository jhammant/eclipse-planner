import { plainAnswer } from '../../answer.ts';
import { travelWarning } from '../../facts.ts';
import type { FaceClient } from '../../face.ts';
import { entry, namespace } from './draw.ts';

namespace('live-');

export const clearAnswer: FaceClient['clearAnswer'] = el => { el.innerHTML = ''; };

/** The entry for whatever was asked, set like the entries of the place pages. */
export const showAnswer: FaceClient['showAnswer'] = (el, a, town) => {
  el.innerHTML = a ? travelWarning(town?.name ?? '') + entry(a, plainAnswer(a), '', town?.name)
    : '<div class="entry is-none"><p class="plain"><strong>No eclipse is visible there on 2 August 2027.</strong></p><p class="aside">Outside the penumbra. This almanac has no entry for it.</p></div>';
};
