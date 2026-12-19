/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { boardAttachmentRecord, boardMessageRecord } from '@/test-utils/board-record-fixtures';

import { boardAttachmentViewOf, boardAttachmentViewsFor } from './board-attachment-views';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`) },
}));

const ATTACHMENT_ID = 'c'.repeat(24);
const PREFIX = `copies/${'a'.repeat(24)}/${ATTACHMENT_ID}/`;

const video = boardAttachmentRecord({
  id: ATTACHMENT_ID,
  messageId: 'm1',
  kind: 'VIDEO',
  copyKey: `${PREFIX}copy.mp4`,
  cardKey: `${PREFIX}card.webp`,
  posterKey: `${PREFIX}poster.jpg`,
  durationSeconds: 12,
  reencodeStatus: 'succeeded',
});
const audio = { ...video, kind: 'AUDIO' as const, copyKey: `${PREFIX}copy.mp3`, posterKey: null };

const found = vi.mocked(BoardAttachmentRepository.findByMessageIds);

describe('boardAttachmentViewOf', () => {
  it('plays a public message’s attachment from the CDN', () => {
    expect(boardAttachmentViewOf(video, true)).toEqual({
      id: ATTACHMENT_ID,
      kind: 'VIDEO',
      url: `https://cdn.example/media/${PREFIX}copy.mp4`,
      posterUrl: `https://cdn.example/media/${PREFIX}poster.jpg`,
      durationSeconds: 12,
    });
  });

  it('plays any other from the board address that asks who is reading', () => {
    expect(boardAttachmentViewOf(video, false)).toMatchObject({
      url: `/api/board/attachments/${ATTACHMENT_ID}/file?part=copy`,
      posterUrl: `/api/board/attachments/${ATTACHMENT_ID}/file?part=poster`,
    });
  });

  it.each([true, false])('gives audio no poster (public: %s)', (isPublic) => {
    expect(boardAttachmentViewOf(audio, isPublic)?.posterUrl).toBeNull();
  });

  it('shows nothing for an attachment with no re-encoded copy', () => {
    expect(boardAttachmentViewOf({ ...video, copyKey: null }, true)).toBeNull();
  });

  it('never sends a private key or the uploaded file’s name', () => {
    const sent = JSON.stringify(boardAttachmentViewOf(video, false));

    expect([
      sent.includes('copies/'),
      sent.includes('uploads/'),
      sent.includes('take.mp3'),
    ]).toEqual([false, false, false]);
  });
});

describe('boardAttachmentViewsFor', () => {
  it('reads the attachments of the messages that start a thread, never a reply’s', async () => {
    await boardAttachmentViewsFor([
      boardMessageRecord('m1'),
      boardMessageRecord('m2', { parentId: 'm1' }),
      boardMessageRecord('m3'),
    ]);

    expect(found.mock.calls).toEqual([[['m1', 'm3']]]);
  });

  it('answers each attachment by the message it was posted with', async () => {
    found.mockResolvedValueOnce([video]);

    const views = await boardAttachmentViewsFor([
      boardMessageRecord('m1'),
      boardMessageRecord('m3'),
    ]);

    expect([...views.keys()]).toEqual(['m1']);
  });

  it.each([
    ['an approved message’s', {}, `https://cdn.example/media/${PREFIX}copy.mp4`],
    [
      'a held message’s',
      { status: 'HELD' as const },
      `/api/board/attachments/${ATTACHMENT_ID}/file?part=copy`,
    ],
    [
      'a hidden message’s',
      { hiddenAt: new Date('2026-12-18T00:00:00.000Z') },
      `/api/board/attachments/${ATTACHMENT_ID}/file?part=copy`,
    ],
  ])('points %s at the address that fits who may read it', async (_whose, over, url) => {
    found.mockResolvedValueOnce([video]);

    const views = await boardAttachmentViewsFor([boardMessageRecord('m1', over)]);

    expect(views.get('m1')?.url).toBe(url);
  });

  it('leaves out an attachment with no copy', async () => {
    found.mockResolvedValueOnce([{ ...video, copyKey: null }]);

    const views = await boardAttachmentViewsFor([boardMessageRecord('m1')]);

    expect(views.size).toBe(0);
  });
});
