/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { queryKeys } from '@/lib/query-keys';

import { boardQueryKeys } from './board-query-keys';

describe('boardQueryKeys', () => {
  it('is the board’s keys in the app’s key table', () => {
    expect(queryKeys.board).toBe(boardQueryKeys);
  });

  it('keys everything under the board, so the whole board can be read again at once', () => {
    const { all, viewer, topicLists, topic, messageLists, replyLists, announcements, held } =
      boardQueryKeys;
    const keys = [viewer(), topicLists(), topic('t-1'), messageLists(), replyLists()];
    const archive = [boardQueryKeys.archive(''), boardQueryKeys.archivedPicks()];
    const moderators = [held(), boardQueryKeys.attaching(), ...archive];
    const own = [announcements(), boardQueryKeys.draftAttachment()];

    expect([...keys, ...own, ...moderators].map(([root]) => root)).toEqual(
      Array.from({ length: 11 }, () => all[0])
    );
  });

  it('keys a topic’s messages under every topic’s, so all can be read again at once', () => {
    const [root, family] = boardQueryKeys.messages('t-1');

    expect([root, family]).toEqual(boardQueryKeys.messageLists());
  });

  it('keys a thread’s replies under every thread’s, so all can be read again at once', () => {
    const [root, family] = boardQueryKeys.replies('m-1');

    expect([root, family]).toEqual(boardQueryKeys.replyLists());
  });

  it('keys one topic list under every topic list', () => {
    const [root, family] = boardQueryKeys.topics('latest', 'vinyl');

    expect([root, family]).toEqual(boardQueryKeys.topicLists());
  });

  it('keeps the messages, the replies and the topic lists apart', () => {
    const { messageLists, replyLists, topicLists } = boardQueryKeys;

    expect(
      new Set([messageLists(), replyLists(), topicLists()].map(([, family]) => family)).size
    ).toBe(3);
  });

  it('keys a topic list by its search in lower case, without the spaces around it', () => {
    expect(boardQueryKeys.topics('latest', '  Vinyl ')).toEqual([
      'board',
      'topics',
      'latest',
      'vinyl',
    ]);
  });

  it('keeps the members let attach apart from the messages awaiting approval', () => {
    expect(boardQueryKeys.attaching()).not.toEqual(boardQueryKeys.held());
  });

  it('keys a message search by its term in lower case, without the spaces around it', () => {
    expect(boardQueryKeys.messageSearch('  Vinyl ')).toEqual(['board', 'messageSearch', 'vinyl']);
  });
});
