import type { Answer } from '../../answer.ts';

/** The working draft has no answer of its own: the planner's report says it all. */
export function showAnswer(el: HTMLElement, _answer: Answer | null, _name: string): void {
  el.hidden = true;
}
