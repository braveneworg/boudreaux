/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  BOARD_PATH,
  boardAttachmentFilePath,
  boardHref,
  boardShownTopicId,
  readBoardLocation,
} from './board-paths';

const TOPIC_ID = 'c'.repeat(24);

const read = (query: string): ReturnType<typeof readBoardLocation> =>
  readBoardLocation(new URLSearchParams(query));

describe('boardAttachmentFilePath', () => {
  it.each(['copy', 'poster'] as const)('names an attachment’s %s', (part) => {
    expect(boardAttachmentFilePath('a1', part)).toBe(`/api/board/attachments/a1/file?part=${part}`);
  });
});

describe('boardHref', () => {
  it('is the board itself for no location', () => {
    expect(boardHref()).toBe(BOARD_PATH);
    expect(BOARD_PATH).toBe('/community');
  });

  it('names an open topic', () => {
    expect(boardHref({ topicId: TOPIC_ID })).toBe(`/community?topic=${TOPIC_ID}`);
  });

  it('names a view, keeping the topic to go back to', () => {
    expect(boardHref({ view: 'announcements' })).toBe('/community?view=announcements');
    expect(boardHref({ topicId: TOPIC_ID, view: 'held' })).toBe(
      `/community?topic=${TOPIC_ID}&view=held`
    );
  });

  it('carries the term of a search, and of nothing else', () => {
    expect(boardHref({ view: 'search', q: '@ann flexi' })).toBe(
      '/community?view=search&q=%40ann+flexi'
    );
    expect(boardHref({ view: 'announcements', q: 'flexi' })).toBe('/community?view=announcements');
    expect(boardHref({ topicId: TOPIC_ID, q: 'flexi' })).toBe(`/community?topic=${TOPIC_ID}`);
  });
});

describe('readBoardLocation', () => {
  it('reads a bare address as the board with nothing open', () => {
    expect(read('')).toEqual({ topicId: null, view: null, q: '' });
  });

  it('reads the open topic', () => {
    expect(read(`topic=${TOPIC_ID}`)).toEqual({ topicId: TOPIC_ID, view: null, q: '' });
  });

  it('reads a topic that no id can be as no topic', () => {
    expect(read('topic=flexi').topicId).toBeNull();
  });

  it.each(['announcements', 'held', 'attaching'] as const)('reads the %s view', (view) => {
    expect(read(`view=${view}&topic=${TOPIC_ID}`)).toEqual({ topicId: TOPIC_ID, view, q: '' });
  });

  it('reads a view it does not know as no view', () => {
    expect(read('view=settings').view).toBeNull();
  });

  it('reads a search with its trimmed term', () => {
    expect(read('view=search&q=%20%40ann%20')).toEqual({
      topicId: null,
      view: 'search',
      q: '@ann',
    });
  });

  it('reads a search with no term as no view', () => {
    expect(read('view=search&q=%20')).toEqual({ topicId: null, view: null, q: '' });
  });

  it('reads back what boardHref writes', () => {
    const location = { topicId: TOPIC_ID, view: 'search' as const, q: 'tape & glue' };

    expect(read(boardHref(location).split('?')[1] ?? '')).toEqual(location);
  });
});

describe('boardShownTopicId', () => {
  const FIRST = 'a'.repeat(24);
  const NAMED = 'b'.repeat(24);

  it('is the topic the address names', () => {
    expect(boardShownTopicId({ topicId: NAMED, view: null }, FIRST)).toBe(NAMED);
  });

  it('is the board’s first topic when the address names none', () => {
    expect(boardShownTopicId({ topicId: null, view: null }, FIRST)).toBe(FIRST);
  });

  it('is no topic on a board that has none', () => {
    expect(boardShownTopicId({ topicId: null, view: null }, null)).toBeNull();
  });

  it.each(['announcements', 'held', 'attaching', 'search'] as const)(
    'is no topic under the %s view, which takes the topic’s place',
    (view) => {
      expect(boardShownTopicId({ topicId: NAMED, view }, FIRST)).toBeNull();
    }
  );
});
