/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardPictureRecord } from '@/test-utils/board-record-fixtures';
import { NO_DOCUMENT, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { boardMessageFilter } from './_internal/board-message-filter';
import { boardPictureFilter } from './_internal/board-picture-filter';
import { BoardPictureRepository } from './board-picture-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const APPROVED_ID = 'c'.repeat(24);
const HELD_ID = 'd'.repeat(24);
const PICTURE = boardPictureRecord(ID, { authorId: AUTHOR_ID });
const STORED = { ...PICTURE, _id: ID };
const NEWEST_FIRST = ['sort', { createdAt: -1, _id: -1 }];

const pictures = fakeModel();
const messages = fakeModel();

describe('BoardPictureRepository', () => {
  beforeEach(() => {
    useFakeModels({ boardPicture: pictures, boardMessage: messages });
  });

  it('stores a picture', async () => {
    const data = {
      authorId: AUTHOR_ID,
      uploadKey: PICTURE.uploadKey,
      uploadBytes: 2048,
      uploadType: 'image/jpeg',
    };
    pictures.create.mockResolvedValueOnce({ toObject: () => STORED });

    await expect(BoardPictureRepository.create(data)).resolves.toEqual(PICTURE);
    expect(pictures.create.mock.calls).toEqual([[data]]);
  });

  it('fails with DUPLICATE for a second picture of one upload', async () => {
    pictures.create.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));

    await expect(
      BoardPictureRepository.create({
        authorId: AUTHOR_ID,
        uploadKey: PICTURE.uploadKey,
        uploadBytes: 2048,
        uploadType: 'image/jpeg',
      })
    ).rejects.toMatchObject({ name: 'DataError', code: 'DUPLICATE' });
  });

  it.each([
    ['its id', () => BoardPictureRepository.findById(ID), { _id: ID }],
    [
      'its upload',
      () => BoardPictureRepository.findByUploadKey(PICTURE.uploadKey),
      { uploadKey: PICTURE.uploadKey },
    ],
  ])('finds a picture by %s, or answers null', async (_by, find, filter) => {
    pictures.findOne.mockReturnValueOnce(fakeQuery(STORED)).mockReturnValueOnce(fakeQuery(null));

    await expect(find()).resolves.toEqual(PICTURE);
    await expect(find()).resolves.toBeNull();
    expect(pictures.findOne.mock.calls).toEqual([[filter], [filter]]);
  });

  it('finds what an author has not posted, the newest first', async () => {
    const reading = fakeQuery([STORED]);
    pictures.find.mockReturnValueOnce(reading);

    await expect(BoardPictureRepository.findWaitingOf(AUTHOR_ID)).resolves.toEqual([PICTURE]);
    expect(pictures.find.mock.calls).toEqual([[boardPictureFilter.waitingOf(AUTHOR_ID)]]);
    expect(reading.chain).toContainEqual(NEWEST_FIRST);
  });

  it('finds the pictures of several messages', async () => {
    pictures.find.mockReturnValueOnce(fakeQuery([STORED]));

    await expect(BoardPictureRepository.findByMessageIds([APPROVED_ID])).resolves.toEqual([
      PICTURE,
    ]);
    expect(pictures.find.mock.calls).toEqual([[{ messageId: { $in: [APPROVED_ID] } }]]);
  });

  it('asks nothing for no messages', async () => {
    await expect(BoardPictureRepository.findByMessageIds([])).resolves.toEqual([]);
    expect(pictures.find).not.toHaveBeenCalled();
  });

  it('finds what an author posted in approved messages, and none in one that is held', async () => {
    const approved = { ...STORED, messageId: APPROVED_ID };
    const held = { ...STORED, _id: 'e'.repeat(24), messageId: HELD_ID };
    const unposted = { ...STORED, _id: 'f'.repeat(24), messageId: null };
    pictures.find.mockReturnValueOnce(fakeQuery([approved, held, unposted]));
    messages.find.mockReturnValueOnce(fakeQuery([{ _id: APPROVED_ID }]));

    const found = await BoardPictureRepository.findApprovedByAuthor(AUTHOR_ID);

    expect(found.map(({ id }) => id)).toEqual([ID]);
    expect(messages.find.mock.calls).toEqual([
      [
        { _id: { $in: [APPROVED_ID, HELD_ID] }, ...boardMessageFilter.publicWithAuthor },
        { _id: 1 },
      ],
    ]);
  });

  it('deletes a picture', async () => {
    pictures.findOne.mockReturnValueOnce(fakeQuery(STORED));
    pictures.find.mockReturnValueOnce(fakeQuery([{ _id: ID }]));
    pictures.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

    await BoardPictureRepository.remove(ID);

    expect(pictures.deleteMany.mock.calls).toEqual([[{ _id: { $in: [ID] } }]]);
  });

  it('rejects deleting a picture that is not stored as not found', async () => {
    pictures.findOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

    await expect(BoardPictureRepository.remove(ID)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it.each([
    ['deletes a waiting picture', 1, true],
    ['leaves one a message claimed meanwhile, and says so', 0, false],
  ])('%s', async (_does, deletedCount, expected) => {
    pictures.deleteOne.mockReturnValueOnce(fakeQuery({ deletedCount }));

    await expect(BoardPictureRepository.removeWaiting(ID)).resolves.toBe(expected);
    expect(pictures.deleteOne.mock.calls).toEqual([[boardPictureFilter.waitingWithId(ID)]]);
  });
});
