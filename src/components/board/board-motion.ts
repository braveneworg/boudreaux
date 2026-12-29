/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { animate } from 'motion/mini';

/**
 * How things arrive on the board: a message or a reply slides in from the
 * right, a topic slides down into its list, and each fades in as it goes.
 *
 * The slide is the quicker of the two. Its curve spends its speed at once
 * and then settles, so the words stand still where they will be read while
 * the fade is still bringing them up; words that fade in on the move are
 * hard to read. The distances are short for the same reason: what arrives
 * is noticed, and nothing is thrown across the page.
 *
 * What the reader asks for themselves, to see or to be rid of, fades and
 * does not move, and takes a third of the time: it is no news to them, and
 * they are waiting for it.
 *
 * A reader who asked for less motion gets none of it, and neither does a
 * browser that cannot animate an element.
 */

/** Leaves fast and lands softly: most of the way there in the first third. */
export const SLIDE_EASE = [0.22, 1, 0.36, 1] as const;
/** Even and unhurried, so a fade is seen as one change and not a flash. */
const FADE_EASE = [0.33, 0, 0.2, 1] as const;

const SLIDE_SECONDS = 0.28;
const FADE_SECONDS = 0.46;
const QUICK_FADE_SECONDS = 0.15;
/** How far from the right a message starts: about the width of its avatar's gap and a letter. */
const FROM_THE_RIGHT_PX = 28;
/** The furthest up a topic starts. A row is taller, so it comes out from behind the one above. */
const FROM_ABOVE_PX = 40;

/** Whether the reader asked their system for less motion. */
export const prefersLessMotion = (): boolean =>
  globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Whether an element may be animated for this reader, in this browser. */
const mayAnimate = (element: HTMLElement): boolean =>
  typeof element.animate === 'function' && !prefersLessMotion();

/**
 * Slide an element to where it is from somewhere near, and leave nothing of
 * the animation on it: a leftover transform would hold everything inside it
 * that is placed against the page.
 */
export const slideIntoPlace = (element: HTMLElement, from: string): void => {
  if (!mayAnimate(element)) {
    return;
  }

  void animate(
    element,
    { transform: [from, 'none'] },
    { duration: SLIDE_SECONDS, ease: SLIDE_EASE }
  ).then(() => {
    element.style.removeProperty('transform');
  });
};

/** Fade an element in where it is, and leave nothing of the animation on it. */
const fadeIn = (element: HTMLElement, seconds = FADE_SECONDS): void => {
  if (!mayAnimate(element)) {
    return;
  }

  void animate(element, { opacity: [0, 1] }, { duration: seconds, ease: FADE_EASE }).then(() => {
    element.style.removeProperty('opacity');
  });
};

/** Bring into view, quickly, what the reader asked to see. */
export const fadeInQuickly = (element: HTMLElement): void => fadeIn(element, QUICK_FADE_SECONDS);

/**
 * Take out of view, quickly, what the reader asked to be rid of. It stays
 * out of view, for the caller to take away.
 *
 * @returns Settles once it is out of view: at once for a reader who asked
 *   for less motion, and in a browser that cannot animate the element.
 */
export const fadeOutQuickly = async (element: HTMLElement): Promise<void> => {
  if (!mayAnimate(element)) {
    return;
  }

  await animate(element, { opacity: [1, 0] }, { duration: QUICK_FADE_SECONDS, ease: FADE_EASE });
};

/** A message or a reply that has just appeared: in from the right. */
export const enterFromTheRight = (row: HTMLElement): void => {
  slideIntoPlace(row, `translateX(${FROM_THE_RIGHT_PX}px)`);
  fadeIn(row);
};

/** The rows after one, as many as a screen could show. */
const rowsAfter = (row: HTMLElement): HTMLElement[] => {
  const SHOWN_AT_MOST = 24;
  const list = [...(row.parentElement?.children ?? [])].filter(
    (sibling): sibling is HTMLElement => sibling instanceof HTMLElement
  );
  const place = list.indexOf(row);

  return list.slice(place + 1, place + 1 + SHOWN_AT_MOST);
};

/**
 * A topic that has just appeared: down into its place, while the topics
 * under it make room at the same pace.
 *
 * @param row - The topic's row.
 * @param list - The element its list scrolls in. A topic that appeared above
 *   what the reader has scrolled to moves nothing they can see.
 */
export const enterFromAbove = (row: HTMLElement, list: HTMLElement): void => {
  const { top, bottom } = row.getBoundingClientRect();
  if (bottom < list.getBoundingClientRect().top) {
    return;
  }

  slideIntoPlace(row, `translateY(-${Math.min(bottom - top, FROM_ABOVE_PX)}px)`);
  fadeIn(row);
  rowsAfter(row).forEach((after) => {
    slideIntoPlace(after, `translateY(-${bottom - top}px)`);
  });
};
