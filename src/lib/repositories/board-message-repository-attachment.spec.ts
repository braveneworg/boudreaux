/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { boardFailureOf } from '@/test-utils/board-record-fixtures';

import { isUnset } from './_internal/where-kit';
import { BoardMessageRepository } from './board-message-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => {
  const boardMessage = { create: vi.fn(), count: vi.fn(async () => 1), update: vi.fn() };
  const boardTopic = { update: vi.fn() };
  const boardAttachment = { updateMany: vi.fn() };
  const models = { boardMessage, boardTopic, boardAttachment };
  return {
    prisma: {
      ...models,
      $transaction: vi.fn(async (fn: (tx: typeof models) => Promise<unknown>) => fn(models)),
    },
  };
});

const TOPIC_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const ATTACHMENT_ID = 'd'.repeat(24);

const createData: CreateBoardMessageData = {
  topicId: TOPIC_ID,
  authorId: AUTHOR_ID,
  parentId: null,
  bodyHtml: '<p>hi</p>',
  bodyText: 'hi',
  hasLink: false,
  status: 'HELD',
};
const stored = { id: MESSAGE_ID, ...createData };

const message = vi.mocked(prisma.boardMessage);
const attachment = vi.mocked(prisma.boardAttachment);

describe('BoardMessageRepository.create, with a draft', () => {
  it('posts the author’s draft with the message, in the transaction that stores it', async () => {
    message.create.mockResolvedValueOnce(stored as never);
    attachment.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(BoardMessageRepository.create(createData, ATTACHMENT_ID)).resolves.toBe(stored);
    expect(attachment.updateMany.mock.calls).toEqual([
      [
        {
          where: { id: ATTACHMENT_ID, authorId: AUTHOR_ID, AND: [isUnset('messageId')] },
          data: { messageId: MESSAGE_ID },
        },
      ],
    ]);
  });

  it('fails when the draft is no longer one: posted already, removed, or not the author’s', async () => {
    message.create.mockResolvedValueOnce(stored as never);
    attachment.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      boardFailureOf(BoardMessageRepository.create(createData, ATTACHMENT_ID))
    ).resolves.toEqual({ code: 'NOT_FOUND', message: 'That attachment is no longer waiting.' });
  });

  it('touches no attachment for a message posted without one', async () => {
    message.create.mockResolvedValueOnce(stored as never);

    await BoardMessageRepository.create(createData);

    expect(attachment.updateMany).not.toHaveBeenCalled();
  });
});
