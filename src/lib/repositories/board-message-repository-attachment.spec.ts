/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_PICTURE_GONE_MESSAGE } from '@/lib/constants/board-pictures';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { BOARD_ANN, boardFailureOf } from '@/test-utils/board-record-fixtures';
import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { boardDraftFilter } from './_internal/board-draft-filter';
import { boardPictureFilter } from './_internal/board-picture-filter';
import { BoardMessageRepository } from './board-message-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const TOPIC_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const ATTACHMENT_ID = 'd'.repeat(24);
const PICTURE_ID = 'e'.repeat(24);

const createData: CreateBoardMessageData = {
  topicId: TOPIC_ID,
  authorId: AUTHOR_ID,
  parentId: null,
  bodyHtml: '<p>hi</p>',
  bodyText: 'hi',
  hasLink: false,
  status: 'HELD',
};

const messages = fakeModel();
const attachments = fakeModel();
const pictures = fakeModel();
const users = fakeModel();
const members = fakeModel();
const topics = fakeModel();

describe('BoardMessageRepository.create, with an attachment or pictures', () => {
  beforeEach(() => {
    useFakeModels({
      boardMessage: messages,
      boardAttachment: attachments,
      boardPicture: pictures,
      user: users,
      boardMember: members,
      boardTopic: topics,
    });
    // The author's member row is claimed first, and says nothing of a removal.
    members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    members.countDocuments.mockImplementation(() => fakeQuery(0));
    // Its topic is claimed next, and says nothing of the archive.
    topics.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    topics.countDocuments.mockImplementation(() => fakeQuery(0));
    users.find.mockImplementation(() => fakeQuery([{ ...BOARD_ANN, _id: AUTHOR_ID }]));
    messages.create.mockImplementation(async () => [
      { toObject: () => ({ _id: MESSAGE_ID, ...createData }) },
    ]);
  });

  it('posts the author’s draft with the message, in the transaction that stores it', async () => {
    const posting = fakeQuery({ matchedCount: 1 });
    attachments.updateOne.mockReturnValueOnce(posting);

    await expect(BoardMessageRepository.create(createData, ATTACHMENT_ID)).resolves.toMatchObject({
      id: MESSAGE_ID,
      ...createData,
    });
    expect(attachments.updateOne.mock.calls).toEqual([
      [
        { ...boardDraftFilter.withId(ATTACHMENT_ID), authorId: AUTHOR_ID },
        { $set: { messageId: MESSAGE_ID } },
      ],
    ]);
    expect(posting.chain).toEqual([['session', FAKE_SESSION]]);
  });

  it('fails when the draft is no longer one: posted already, removed, or not the author’s', async () => {
    attachments.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));

    await expect(
      boardFailureOf(BoardMessageRepository.create(createData, ATTACHMENT_ID))
    ).resolves.toEqual({ code: 'NOT_FOUND', message: 'That attachment is no longer waiting.' });
  });

  it('touches no attachment for a message posted without one', async () => {
    await BoardMessageRepository.create(createData);

    expect(attachments.updateOne).not.toHaveBeenCalled();
  });

  it('posts the author’s pictures with the message, with what it says each shows', async () => {
    const posting = fakeQuery({ matchedCount: 1 });
    pictures.updateOne.mockReturnValueOnce(posting);
    const said = { alt: 'The van', songFileId: null };

    await BoardMessageRepository.create(createData, null, [{ pictureId: PICTURE_ID, ...said }]);

    expect(pictures.updateOne.mock.calls).toEqual([
      [
        { ...boardPictureFilter.waitingWithId(PICTURE_ID), authorId: AUTHOR_ID },
        { $set: { messageId: MESSAGE_ID, ...said } },
      ],
    ]);
    expect(posting.chain).toEqual([['session', FAKE_SESSION]]);
  });

  it('fails when a picture is no longer waiting', async () => {
    pictures.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));

    await expect(
      boardFailureOf(
        BoardMessageRepository.create(createData, null, [
          { pictureId: PICTURE_ID, alt: '', songFileId: null },
        ])
      )
    ).resolves.toEqual({ code: 'NOT_FOUND', message: BOARD_PICTURE_GONE_MESSAGE });
  });
});
