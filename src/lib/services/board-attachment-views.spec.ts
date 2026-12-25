/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import type {
  BoardAttachmentRecord,
  BoardAttachmentView,
} from '@/lib/types/domain/board-attachment';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';
import { boardAttachmentRecord, boardMessageRecord } from '@/test-utils/board-record-fixtures';

import { BoardAttachmentFiles } from './board-attachment-files';

// What a message shows of its attachment, through the attachment files
// module's interface. Only the repositories and the file store are stood
// in for; the rule for who may see a message is the real one.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`) },
}));

const ATTACHMENT_ID = 'c'.repeat(24);
const PREFIX = `copies/${'a'.repeat(24)}/${ATTACHMENT_ID}/`;
const BOARD_ADDRESS = `/api/board/attachments/${ATTACHMENT_ID}/file`;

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

const approved = boardMessageRecord('m1');
const held = boardMessageRecord('m1', { status: 'HELD' });
const hidden = boardMessageRecord('m1', { hiddenAt: new Date('2026-12-18T00:00:00.000Z') });

const found = vi.mocked(BoardAttachmentRepository.findByMessageIds);

/** What one message shows of the attachment it was posted with. */
const viewOf = async (
  attachment: BoardAttachmentRecord,
  message: BoardMessageWithAuthorRecord
): Promise<BoardAttachmentView | undefined> => {
  found.mockResolvedValueOnce([attachment]);

  return (await BoardAttachmentFiles.viewsFor([message])).get(message.id);
};

describe('BoardAttachmentFiles.viewsFor, one attachment', () => {
  it('plays a public message’s attachment from the CDN', async () => {
    await expect(viewOf(video, approved)).resolves.toEqual({
      id: ATTACHMENT_ID,
      kind: 'VIDEO',
      url: `https://cdn.example/media/${PREFIX}copy.mp4`,
      posterUrl: `https://cdn.example/media/${PREFIX}poster.jpg`,
      durationSeconds: 12,
    });
  });

  it('plays any other from the board address that asks who is reading', async () => {
    await expect(viewOf(video, held)).resolves.toMatchObject({
      url: `${BOARD_ADDRESS}?part=copy`,
      posterUrl: `${BOARD_ADDRESS}?part=poster`,
    });
  });

  // With no poster there is no address to choose, so the message is not
  // read for it: one case, over both kinds of message.
  it('gives audio no poster, on a public message and on a held one', async () => {
    const views = [await viewOf(audio, approved), await viewOf(audio, held)];

    expect(views.map((view) => view?.posterUrl)).toEqual([null, null]);
  });

  it('never sends a private key or the uploaded file’s name', async () => {
    const sent = JSON.stringify(await viewOf(video, held));

    expect([
      sent.includes(ATTACHMENT_ID),
      sent.includes('copies/'),
      sent.includes('uploads/'),
      sent.includes('take.mp3'),
    ]).toEqual([true, false, false, false]);
  });
});

describe('BoardAttachmentFiles.viewsFor', () => {
  it('reads the attachments of the messages that start a thread, never a reply’s', async () => {
    await BoardAttachmentFiles.viewsFor([
      boardMessageRecord('m1'),
      boardMessageRecord('m2', { parentId: 'm1' }),
      boardMessageRecord('m3'),
    ]);

    expect(found.mock.calls).toEqual([[['m1', 'm3']]]);
  });

  it('answers each attachment by the message it was posted with', async () => {
    found.mockResolvedValueOnce([video]);

    const views = await BoardAttachmentFiles.viewsFor([
      boardMessageRecord('m1'),
      boardMessageRecord('m3'),
    ]);

    expect([...views.keys()]).toEqual(['m1']);
  });

  it.each([
    ['an approved message’s', approved, `https://cdn.example/media/${PREFIX}copy.mp4`],
    ['a held message’s', held, `${BOARD_ADDRESS}?part=copy`],
    ['a hidden message’s', hidden, `${BOARD_ADDRESS}?part=copy`],
  ])('points %s at the address that fits who may read it', async (_whose, message, url) => {
    await expect(viewOf(video, message)).resolves.toMatchObject({ url });
  });

  it('leaves out an attachment with no copy', async () => {
    found.mockResolvedValueOnce([{ ...video, copyKey: null }]);

    const views = await BoardAttachmentFiles.viewsFor([boardMessageRecord('m1')]);

    expect(views.size).toBe(0);
  });
});
