import type { FaceClient } from '../../face.ts';

/** The working draft has no answer of its own: the planner's report says it all. */
export const showAnswer: FaceClient['showAnswer'] = el => { el.hidden = true; };
export const clearAnswer: FaceClient['clearAnswer'] = () => {};
