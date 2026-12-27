/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardAttachingRowsSchema,
  boardDraftStateSchema,
  boardMessageViewSchema,
  boardTopicPageSchema,
  boardTopicViewSchema,
  boardViewerStateSchema,
} from './board-wire-schema';

const message = {
  id: 'm1',
  topicId: 't1',
  isDescription: false,
  parentId: null,
  author: { id: 'u1', username: 'ann', avatarHash: 'f'.repeat(64) },
  hidden: false,
  bodyHtml: '<p>hi</p>',
  status: 'APPROVED',
  hasLink: false,
  upCount: 1,
  downCount: 0,
  myVote: 1,
  replyCount: 0,
  createdAt: '2026-12-17T15:33:00.000Z',
  attachment: null,
  pictures: [],
};

it('reads a message the version before pictures answered', () => {
  const { pictures: _none, ...before } = message;

  expect(boardMessageViewSchema.parse(before).pictures).toEqual([]);
});

const attachment = {
  id: 'a1',
  kind: 'VIDEO',
  url: '/api/board/attachments/a1/file?part=copy',
  posterUrl: '/api/board/attachments/a1/file?part=poster',
  durationSeconds: 12,
};

it('reads a viewer the version before the archive answered', () => {
  const guest = { viewer: null, unreadAnnouncements: 0, heldMessages: 0 };

  expect(boardViewerStateSchema.parse(guest)).toEqual({ ...guest, archivedCategories: [] });
});

it('reads a viewer without the archived categories only a newer version has', () => {
  const guest = { viewer: null, unreadAnnouncements: 0, heldMessages: 0 };
  const sent = { ...guest, archivedCategories: ['POTTERY', 'ALBUM_ART'] };

  expect(boardViewerStateSchema.parse(sent).archivedCategories).toEqual(['ALBUM_ART']);
});

describe('boardMessageViewSchema', () => {
  it.each([1, -1, 0])('takes a message whose reader voted %i', (myVote) => {
    expect(boardMessageViewSchema.parse({ ...message, myVote })).toEqual({ ...message, myVote });
  });

  it.each([2, -2, 0.5])('refuses a vote of %d: a reader holds one vote, up or down', (myVote) => {
    expect(boardMessageViewSchema.safeParse({ ...message, myVote }).success).toBe(false);
  });

  it('refuses a message with a status the board does not have', () => {
    expect(boardMessageViewSchema.safeParse({ ...message, status: 'PENDING' }).success).toBe(false);
  });

  it('takes a hidden message, which has no author', () => {
    const hidden = { ...message, author: null, hidden: true, bodyHtml: '' };

    expect(boardMessageViewSchema.parse(hidden)).toEqual(hidden);
  });

  it('takes a message with its attachment', () => {
    const withVideo = { ...message, attachment };

    expect(boardMessageViewSchema.parse(withVideo)).toEqual(withVideo);
  });

  it('takes audio, which has no poster and may have no measured length', () => {
    const withAudio = {
      ...message,
      attachment: { ...attachment, kind: 'AUDIO', posterUrl: null, durationSeconds: null },
    };

    expect(boardMessageViewSchema.parse(withAudio)).toEqual(withAudio);
  });

  it.each([
    ['a picture', { kind: 'IMAGE' }],
    ['an attachment with nowhere to play from', { url: undefined }],
  ])('refuses %s', (_what, over) => {
    const sent = { ...message, attachment: { ...attachment, ...over } };

    expect(boardMessageViewSchema.safeParse(sent).success).toBe(false);
  });

  it('takes a message with a picture that plays a song', () => {
    const picture = {
      id: 'p1',
      alt: 'The van',
      url: 'https://cdn.example/copy.jpg',
      cardUrl: 'https://cdn.example/card.webp',
      width: 1200,
      height: 800,
      song: { id: 's1', title: 'Say Goodbye', artistName: null, url: 'https://cdn.example/s.mp3' },
    };

    expect(boardMessageViewSchema.parse({ ...message, pictures: [picture] }).pictures).toEqual([
      picture,
    ]);
  });

  it('refuses a message that does not say whether it has an attachment', () => {
    const { attachment: _omitted, ...sent } = message;

    expect(boardMessageViewSchema.safeParse(sent).success).toBe(false);
  });
});

describe('boardTopicViewSchema', () => {
  const topic = {
    id: 't1',
    title: 'Flexi discs',
    category: 'VINYL',
    accent: 'cyan',
    creator: null,
    replyCount: 0,
    createdAt: '2026-12-17T15:33:00.000Z',
    description: '',
    tags: [],
    participants: [],
    participantCount: 0,
  };

  it('takes a topic with its description as a message', () => {
    const sent = { ...topic, descriptionMessage: message };

    expect(boardTopicViewSchema.parse(sent)).toEqual(sent);
  });

  it('reads a topic of a category only a newer version has as General’s', () => {
    expect(boardTopicViewSchema.parse({ ...topic, category: 'POTTERY' }).category).toBe('GENERAL');
  });

  // One it refused would take the whole list with it.
  it('reads a list that holds a topic of a category only a newer version has', () => {
    const page = { rows: [topic, { ...topic, category: 'POTTERY' }], nextSkip: null };

    expect(boardTopicPageSchema.parse(page).rows.map(({ category }) => category)).toEqual([
      'VINYL',
      'GENERAL',
    ]);
  });

  it('refuses a topic with no word on its category', () => {
    expect(boardTopicViewSchema.safeParse({ ...topic, category: undefined }).success).toBe(false);
  });

  it('reads a topic the version before descriptions were messages answered', () => {
    expect(boardTopicViewSchema.parse(topic).descriptionMessage).toBeNull();
  });
});

describe('boardAttachingRowsSchema', () => {
  const row = { userId: 'u1', username: 'fan', exempt: false };

  it('takes the members let attach, exempt or not', () => {
    const rows = [row, { ...row, userId: 'u2', exempt: true }];

    expect(boardAttachingRowsSchema.parse(rows)).toEqual(rows);
  });

  it('takes a member whose account has no username any more', () => {
    expect(boardAttachingRowsSchema.parse([{ ...row, username: null }])).toEqual([
      { ...row, username: null },
    ]);
  });

  it('refuses a member with no word on whether they are exempt', () => {
    expect(boardAttachingRowsSchema.safeParse([{ userId: 'u1', username: 'fan' }]).success).toBe(
      false
    );
  });
});

describe('boardDraftStateSchema', () => {
  const draft = {
    id: 'a1',
    kind: 'AUDIO',
    fileName: 'demo.wav',
    state: 'processing',
    error: null,
    progress: { stage: 'encoding', percent: 40, at: '2026-12-19T10:00:00.000Z' },
  };

  it('takes a member with no draft', () => {
    const state = { draft: null, agreed: false };

    expect(boardDraftStateSchema.parse(state)).toEqual(state);
  });

  it('takes a draft that is processing, with where its re-encode stands', () => {
    const state = { draft, agreed: true };

    expect(boardDraftStateSchema.parse(state)).toEqual(state);
  });

  it('takes a draft that failed, with why', () => {
    const failed = { ...draft, state: 'failed', error: 'That video is too long.', progress: null };

    expect(boardDraftStateSchema.parse({ draft: failed, agreed: true }).draft).toEqual(failed);
  });

  it.each([
    ['a state the composer does not know', { ...draft, state: 'queued' }],
    ['a picture', { ...draft, kind: 'IMAGE' }],
    ['no file name', { ...draft, fileName: undefined }],
  ])('refuses a draft with %s', (_what, broken) => {
    expect(boardDraftStateSchema.safeParse({ draft: broken, agreed: true }).success).toBe(false);
  });

  it('refuses a state with no word on the agreement', () => {
    expect(boardDraftStateSchema.safeParse({ draft: null }).success).toBe(false);
  });
});
