/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { VIDEOS } from '../phrases/catalogue';
import { linkSubjects } from './link-posts';
import { seededRandom } from './random';

const random = seededRandom('links');

describe('linkSubjects', () => {
  it('starts with each of the label’s videos', () => {
    const subjects = linkSubjects({ count: 40, already: [], random });

    expect(subjects.slice(0, 31).map(({ name }) => name)).toEqual(VIDEOS.map(({ name }) => name));
    expect(subjects).toHaveLength(40);
  });

  it('leaves out of that the videos somebody shared', () => {
    const [first, second] = VIDEOS;
    const already = [{ text: `The ${first?.name} video: ${first?.link}` }];

    expect(linkSubjects({ count: 1, already, random }).map(({ name }) => name)).toEqual([
      second?.name,
    ]);
  });

  it('lets nobody link to a video before it was out', () => {
    const early = linkSubjects({ count: 31, already: [], random }).filter(
      ({ from }, index) => from <= new Date(VIDEOS.at(index)?.outBy ?? 0)
    );

    expect(early).toEqual([]);
  });

  it('answers none when there are enough', () => {
    expect(linkSubjects({ count: -3, already: [], random })).toEqual([]);
  });
});
