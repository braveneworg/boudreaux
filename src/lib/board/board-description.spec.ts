/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardMessageFixture, boardPictureFixture } from '@/components/board/board-fixtures';
import type { BoardMessageView } from '@/lib/types/domain/board';

import { isBriefBoardDescription } from './board-description';

const isBrief = (over: Partial<BoardMessageView>): boolean =>
  isBriefBoardDescription({ descriptionMessage: boardMessageFixture(over) });

const audio = {
  id: 'a1',
  kind: 'AUDIO' as const,
  url: '/demo.mp3',
  posterUrl: null,
  durationSeconds: 5,
};

describe('isBriefBoardDescription', () => {
  it('is brief when it is words alone', () => {
    expect(isBrief({ bodyHtml: '<p>Thin, bendy, loud.</p>' })).toBe(true);
  });

  it('is brief in a topic started before a description was a message', () => {
    expect(isBriefBoardDescription({ descriptionMessage: null })).toBe(true);
  });

  it.each<[string, Partial<BoardMessageView>]>([
    ['has a picture', { pictures: [boardPictureFixture()] }],
    ['has video or audio', { attachment: audio }],
    ['is awaiting approval', { status: 'HELD' }],
    ['runs over many lines', { bodyHtml: '<p>a<br>b</p><p>c</p><p>d<br>e</p>' }],
  ])('is not when it %s', (_what, over) => {
    expect(isBrief(over)).toBe(false);
  });
});
