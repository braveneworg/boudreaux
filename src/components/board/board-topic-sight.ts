/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { coveredAtTop } from './board-glide';

/** Boxes sit on fractions of a pixel: less than this is no difference. */
const SLACK_PX = 0.5;

/**
 * Whether an open topic is in sight in the list it heads. It is while its
 * top is: the reader sees it from its start, though one taller than the
 * list runs out of it at the bottom. Once its top has scrolled away it is
 * not, however much of it is left.
 *
 * A page that lays nothing out has every box at its top: the topic is in
 * sight there, as it is in a browser before anything has scrolled.
 *
 * @param topic - Where on the page the topic starts.
 * @param listTop - Where on the page the list starts to show what is in it.
 */
export const isBoardTopicInSight = ({ top }: Pick<DOMRect, 'top'>, listTop: number): boolean =>
  top >= listTop - SLACK_PX;

/**
 * Follow whether the topic at the head of a list is in sight: as this
 * starts, each time the list scrolls, whoever scrolled it, and when the
 * list or the topic changes size. What stays over the top of the list,
 * where one column fits, hides what is behind it.
 *
 * @param list - The element that scrolls.
 * @param head - The box the topic is in, inside the list.
 * @param onSight - Told each time it is measured, changed or not.
 * @returns Stops that.
 */
export const watchBoardTopicInSight = (
  list: HTMLElement,
  head: HTMLElement,
  onSight: (isInSight: boolean) => void
): (() => void) => {
  const measure = (): void => {
    const listTop = list.getBoundingClientRect().top + coveredAtTop(list);
    onSight(isBoardTopicInSight(head.getBoundingClientRect(), listTop));
  };
  const sizes = new ResizeObserver(measure);
  sizes.observe(list);
  sizes.observe(head);
  list.addEventListener('scroll', measure, { passive: true });
  measure();

  return () => {
    sizes.disconnect();
    list.removeEventListener('scroll', measure);
  };
};
