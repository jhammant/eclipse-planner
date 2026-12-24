import type { FaceClient } from '../../face.ts';

/** The working draft has no answer of its own: the planner's report says it all, but for travel. */
export const showAnswer: FaceClient['showAnswer'] = (el, _answer, _town, travel) => { el.innerHTML = travel.before + travel.after; };
export const clearAnswer: FaceClient['clearAnswer'] = el => { el.innerHTML = ''; };
