import { plainAnswer, slugOf } from '../../answer.ts';
import type { FaceClient } from '../../face.ts';
import { answerBlock, namespace, shadow } from './draw.ts';

namespace('live-');

const picture = document.querySelector<HTMLElement>('#hero-shadow');
/** Tarifa's shadow, as the page came. It goes back whenever there is no answer to draw. */
const example = picture?.innerHTML ?? '';

// Move the report's link and warning together. A place with no eclipse still has a link.
const share = document.querySelector<HTMLButtonElement>('#share')!;
const privacy = document.querySelector<HTMLElement>('#share-privacy')!;
const linkNotice = privacy.textContent;

/** Takes away the answer and the picture that belonged to it. */
export const clearAnswer: FaceClient['clearAnswer'] = el => {
  if (el.contains(share)) {
    share.className = 'ghost';
    privacy.textContent = linkNotice;
    document.querySelector('#report-title')!.after(share);
    document.querySelector('#report')!.before(privacy);
  }
  el.innerHTML = '';
  if (picture && picture.innerHTML !== example) picture.innerHTML = example;
};

const actions = `<div class="answer-actions">
    <button type="button" class="button" data-calendar aria-describedby="share-privacy">Save the eclipse day</button>
  </div>`;

/** The answer in this face's own hand, under the question box. The picture beside it changes to match. */
export const showAnswer: FaceClient['showAnswer'] = (el, a, town, travel) => {
  if (!a) {
    clearAnswer(el);
    el.innerHTML = '<div class="answer is-none"><p class="plain"><strong>No eclipse there on 2 August 2027.</strong></p><p class="aside">Leave the colander in the cupboard.</p></div>';
    return;
  }
  // The page already holds the dated records, including any changes made by the expiry script.
  const record = town && document.getElementById(`sky-${slugOf(town.name)}`);
  const sky = record ? record.innerHTML + '<p><a href="#path">Compare towns</a></p>' : '';
  el.innerHTML = travel.before + answerBlock(a, plainAnswer(a), '', { town: town?.name, sky, actions }) + travel.after;
  share.className = 'button second';
  privacy.textContent = town ? 'The file and link give the town centre.'
    : 'The file, link and shared text give the coordinates. If it’s your home, anyone you share them with can find it.';
  el.querySelector('.answer-actions')?.append(share, privacy);
  if (picture) picture.innerHTML = shadow(a) + `<figcaption>${a.name}, drawn for ${a.maxClock}: what the holes of a colander throw on the ground. It shows the shape of the Sun, not when to look.</figcaption>`;
};
