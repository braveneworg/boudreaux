/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOTS } from './cast';
import { CIRCLE_SIZE, circleOf } from './circle';

describe('circleOf', () => {
  it('is the same few bots each time a topic is asked about', () => {
    const circle = circleOf('665f1f77bcf86cd799439011');

    expect(circle).toHaveLength(CIRCLE_SIZE);
    expect(new Set(circle.map(({ username }) => username)).size).toBe(CIRCLE_SIZE);
    expect(circleOf('665f1f77bcf86cd799439011')).toEqual(circle);
  });

  it('differs between topics, and leaves no bot out over all of them', () => {
    const circles = Array.from({ length: 44 }, (_, index) => circleOf(`topic-${index}`));
    const seen = new Set(circles.flat().map(({ username }) => username));

    expect(circles[0]).not.toEqual(circles[1]);
    expect(seen.size).toBe(BOTS.length);
  });
});
