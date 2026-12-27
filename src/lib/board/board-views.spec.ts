/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  BoardMessageInTopicRecord,
  BoardTopicWithCreatorRecord,
} from '@/lib/types/domain/board-records';
import { gravatarHash } from '@/lib/utils/gravatar-hash';

import {
  hiddenBoardMessageView,
  toBoardAuthor,
  toBoardMessageInTopicView,
  toBoardMessageView,
  toBoardTopicRow,
} from './board-views';

vi.mock('server-only', () => ({}));

const CREATED = new Date('2026-12-12T21:14:00.000Z');
const ann = { id: 'u1', username: 'ann', email: 'Ann@Example.com' };
const annView = { id: 'u1', username: 'ann', avatarHash: gravatarHash('Ann@Example.com') };

const topic: BoardTopicWithCreatorRecord = {
  id: 't1',
  creatorId: 'u1',
  title: 'Flexi discs',
  description: 'Who still presses them?',
  category: 'RECORDS',
  tags: ['flexi'],
  accent: 'pink',
  replyCount: 4,
  creatorRemovedAt: null,
  archivedAt: null,
  archivedBy: null,
  createdAt: CREATED,
  updatedAt: CREATED,
  creator: ann,
};

const message: BoardMessageInTopicRecord = {
  id: 'm1',
  topicId: 't1',
  authorId: 'u1',
  parentId: null,
  bodyHtml: '<p>hi</p>',
  bodyText: 'hi',
  hasLink: false,
  status: 'APPROVED',
  decidedAt: null,
  decidedBy: null,
  hiddenAt: null,
  archivedAt: null,
  archivedBy: null,
  threadArchivedAt: null,
  topicArchivedAt: null,
  upCount: 3,
  downCount: 1,
  replyCount: 2,
  isDescription: false,
  createdAt: CREATED,
  updatedAt: CREATED,
  author: ann,
  topic: { title: 'Flexi discs' },
};

const attachment = {
  id: 'a1',
  kind: 'AUDIO' as const,
  url: 'https://cdn.example/media/copy.mp3',
  posterUrl: null,
  durationSeconds: 5,
};

describe('toBoardAuthor', () => {
  it('sends an avatar hash in place of the email', () => {
    expect(toBoardAuthor(ann)).toEqual(annView);
  });
});

describe('toBoardTopicRow', () => {
  it('is what the topic list shows, with the date as text', () => {
    expect(toBoardTopicRow(topic)).toEqual({
      id: 't1',
      title: 'Flexi discs',
      category: 'RECORDS',
      tags: ['flexi'],
      accent: 'pink',
      creator: annView,
      replyCount: 4,
      createdAt: '2026-12-12T21:14:00.000Z',
    });
  });

  it('names no creator while they are removed from the board', () => {
    expect(toBoardTopicRow({ ...topic, creatorRemovedAt: CREATED }).creator).toBeNull();
  });

  it('falls back to the first accent for one it does not know', () => {
    expect(toBoardTopicRow({ ...topic, accent: 'chartreuse' }).accent).toBe('yellow');
  });
});

describe('toBoardMessageView', () => {
  it('is what a reader is sent: no email, no plain text, the reader’s own vote', () => {
    expect(toBoardMessageView(message, -1, { attachment: null, pictures: [] })).toEqual({
      id: 'm1',
      topicId: 't1',
      isDescription: false,
      parentId: null,
      author: annView,
      hidden: false,
      bodyHtml: '<p>hi</p>',
      status: 'APPROVED',
      hasLink: false,
      upCount: 3,
      downCount: 1,
      myVote: -1,
      replyCount: 2,
      createdAt: '2026-12-12T21:14:00.000Z',
      attachment: null,
      pictures: [],
    });
  });

  it('is sent as archived, whatever a moderator had decided of it', () => {
    const archived = { ...message, archivedAt: CREATED };

    expect(toBoardMessageView(archived, 0, { attachment: null, pictures: [] }).status).toBe(
      'ARCHIVED'
    );
  });

  it('carries the attachment it was posted with', () => {
    expect(toBoardMessageView(message, 0, { attachment, pictures: [] }).attachment).toBe(
      attachment
    );
  });
});

describe('toBoardMessageInTopicView', () => {
  it('adds the title of the topic the message is in', () => {
    expect(toBoardMessageInTopicView(message, 0, { attachment, pictures: [] })).toEqual({
      ...toBoardMessageView(message, 0, { attachment, pictures: [] }),
      topicTitle: 'Flexi discs',
    });
  });
});

describe('hiddenBoardMessageView', () => {
  it('keeps a hidden message’s place and replies, and none of its author or words', () => {
    expect(hiddenBoardMessageView({ ...message, hasLink: true })).toEqual({
      id: 'm1',
      topicId: 't1',
      isDescription: false,
      parentId: null,
      author: null,
      hidden: true,
      bodyHtml: '',
      status: 'APPROVED',
      hasLink: false,
      upCount: 0,
      downCount: 0,
      myVote: 0,
      replyCount: 2,
      createdAt: '2026-12-12T21:14:00.000Z',
      attachment: null,
      pictures: [],
    });
  });
});
