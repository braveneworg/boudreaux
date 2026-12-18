/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { queryKeys } from './query-keys';

const ID = 'c'.repeat(24);

describe('queryKeys.board', () => {
  it('roots every board key under one, so the whole board can be refreshed at once', () => {
    expect(queryKeys.board.all).toEqual(['board']);
  });

  it('keys the viewer, the announcements and the held messages', () => {
    expect(queryKeys.board.viewer()).toEqual(['board', 'viewer']);
    expect(queryKeys.board.announcements()).toEqual(['board', 'announcements']);
    expect(queryKeys.board.held()).toEqual(['board', 'held']);
  });

  it('keys every topic list under one prefix, then by order and normalised search', () => {
    expect(queryKeys.board.topicLists()).toEqual(['board', 'topics']);
    expect(queryKeys.board.topics('recent', '  Zines ')).toEqual([
      'board',
      'topics',
      'recent',
      'zines',
    ]);
  });

  it('keys a topic, its messages and a thread by their ids', () => {
    expect(queryKeys.board.topic(ID)).toEqual(['board', 'topic', ID]);
    expect(queryKeys.board.messages(ID)).toEqual(['board', 'messages', ID]);
    expect(queryKeys.board.replies(ID)).toEqual(['board', 'replies', ID]);
  });

  it('keys the message search by its normalised term', () => {
    expect(queryKeys.board.messageSearch(' @Ann ')).toEqual(['board', 'messageSearch', '@ann']);
  });
});
