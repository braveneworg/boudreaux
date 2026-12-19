/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { mayBeginRunWhere } from './_internal/async-job-where';
import { BoardAttachmentRepository } from './board-attachment-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => {
  const boardAttachment = {
    create: vi.fn(),
    count: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
  };
  const boardMember = { upsert: vi.fn() };
  const models = { boardAttachment, boardMember };
  return {
    prisma: {
      ...models,
      $transaction: vi.fn(async (fn: (tx: typeof models) => Promise<unknown>) => fn(models)),
    },
  };
});

const ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const NOW = new Date('2026-12-19T09:00:00.000Z');

const attachment = vi.mocked(prisma.boardAttachment);

describe('BoardAttachmentRepository, the re-encode job', () => {
  it('marks the job pending with its start, clearing the last run’s error and progress', async () => {
    await BoardAttachmentRepository.markReencodePending(ID, NOW);

    expect(attachment.update.mock.calls).toEqual([
      [
        {
          where: { id: ID },
          data: {
            reencodeStatus: 'pending',
            reencodeStartedAt: NOW,
            reencodeError: null,
            reencodeProgress: null,
          },
        },
      ],
    ]);
  });

  it('begins a run with one conditional write, and says it began', async () => {
    attachment.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(BoardAttachmentRepository.beginReencodeRun(ID, NOW)).resolves.toBe(true);
    expect(attachment.updateMany.mock.calls).toEqual([
      [
        {
          where: { id: ID, AND: [mayBeginRunWhere('reencodeStatus', 'reencodeStartedAt', NOW)] },
          data: { reencodeStatus: 'processing', reencodeStartedAt: NOW, reencodeError: null },
        },
      ],
    ]);
  });

  it('says a run did not begin when another runner holds the job', async () => {
    attachment.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(BoardAttachmentRepository.beginReencodeRun(ID, NOW)).resolves.toBe(false);
  });

  it.each(['token-1', null])('stores the job token %s', async (token) => {
    await BoardAttachmentRepository.setReencodeJobToken(ID, token);

    expect(attachment.update.mock.calls).toEqual([
      [{ where: { id: ID }, data: { reencodeJobToken: token } }],
    ]);
  });

  it('claims a processing job by its token, clearing the token so it is won once', async () => {
    attachment.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(BoardAttachmentRepository.claimReencodeJobToken(ID, 'token-1')).resolves.toBe(
      true
    );
    expect(attachment.updateMany.mock.calls).toEqual([
      [
        {
          where: { id: ID, reencodeJobToken: 'token-1', reencodeStatus: 'processing' },
          data: { reencodeJobToken: null },
        },
      ],
    ]);
  });

  it('says the claim was lost when the token no longer matches', async () => {
    attachment.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(BoardAttachmentRepository.claimReencodeJobToken(ID, 'token-1')).resolves.toBe(
      false
    );
  });

  it('stores the latest checkpoint', async () => {
    const progress = { stage: 'encoding', percent: 40, at: NOW.toISOString() };

    await BoardAttachmentRepository.setReencodeProgress(ID, progress);

    expect(attachment.update.mock.calls).toEqual([
      [{ where: { id: ID }, data: { reencodeProgress: progress } }],
    ]);
  });

  it('marks the job failed with its reason', async () => {
    await BoardAttachmentRepository.recordReencodeFailed(ID, 'too-long');

    expect(attachment.update.mock.calls).toEqual([
      [{ where: { id: ID }, data: { reencodeStatus: 'failed', reencodeError: 'too-long' } }],
    ]);
  });

  it('stores what the re-encode wrote and marks it succeeded, in one write', async () => {
    const written = {
      kind: 'VIDEO' as const,
      copyKey: `copies/${AUTHOR_ID}/${ID}/copy.mp4`,
      cardKey: `copies/${AUTHOR_ID}/${ID}/card.webp`,
      posterKey: `copies/${AUTHOR_ID}/${ID}/poster.jpg`,
      copyBytes: 1024,
      width: 1280,
      height: 720,
      durationSeconds: 5,
    };

    await BoardAttachmentRepository.recordReencoded(ID, written);

    expect(attachment.update.mock.calls).toEqual([
      [
        {
          where: { id: ID },
          data: { ...written, reencodeStatus: 'succeeded', reencodeError: null },
        },
      ],
    ]);
  });
});
