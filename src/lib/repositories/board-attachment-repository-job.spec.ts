/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeQuery,
} from '@/test-utils/fake-data-model';

import { mayBeginRunFilter } from './_internal/async-job-filter';
import { BoardAttachmentRepository } from './board-attachment-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const NOW = new Date('2026-12-19T09:00:00.000Z');

const attachments = fakeModel();

/** Have the next write match this many attachments. */
const matched = (matchedCount: number): FakeQuery => {
  const writing = fakeQuery({ matchedCount });
  attachments.updateOne.mockReturnValueOnce(writing);
  return writing;
};

describe('BoardAttachmentRepository, the re-encode job', () => {
  beforeEach(() => {
    useFakeModels({ boardAttachment: attachments });
  });

  it('marks the job pending with its start, clearing the last run’s error and progress', async () => {
    const writing = matched(1);

    await BoardAttachmentRepository.markReencodePending(ID, NOW);

    expect(attachments.updateOne.mock.calls).toEqual([
      [
        { _id: ID },
        {
          $set: {
            reencodeStatus: 'pending',
            reencodeStartedAt: NOW,
            reencodeError: null,
            reencodeProgress: null,
          },
        },
      ],
    ]);
    expect(writing.chain).toEqual([['orFail']]);
  });

  it('rejects a write to an attachment that is not stored as not found', async () => {
    attachments.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

    await expect(BoardAttachmentRepository.markReencodePending(ID, NOW)).rejects.toMatchObject({
      name: 'DataError',
      code: 'NOT_FOUND',
    });
  });

  it('begins a run with one conditional write, and says it began', async () => {
    matched(1);

    await expect(BoardAttachmentRepository.beginReencodeRun(ID, NOW)).resolves.toBe(true);
    expect(attachments.updateOne.mock.calls).toEqual([
      [
        { _id: ID, ...mayBeginRunFilter('reencodeStatus', 'reencodeStartedAt', NOW) },
        { $set: { reencodeStatus: 'processing', reencodeStartedAt: NOW, reencodeError: null } },
      ],
    ]);
  });

  it('says a run did not begin when another runner holds the job', async () => {
    matched(0);

    await expect(BoardAttachmentRepository.beginReencodeRun(ID, NOW)).resolves.toBe(false);
  });

  it.each(['token-1', null])('stores the job token %s', async (token) => {
    matched(1);

    await BoardAttachmentRepository.setReencodeJobToken(ID, token);

    expect(attachments.updateOne.mock.calls).toEqual([
      [{ _id: ID }, { $set: { reencodeJobToken: token } }],
    ]);
  });

  it('claims a processing job by its token, clearing the token so it is won once', async () => {
    matched(1);

    await expect(BoardAttachmentRepository.claimReencodeJobToken(ID, 'token-1')).resolves.toBe(
      true
    );
    expect(attachments.updateOne.mock.calls).toEqual([
      [
        { _id: ID, reencodeJobToken: 'token-1', reencodeStatus: 'processing' },
        { $set: { reencodeJobToken: null } },
      ],
    ]);
  });

  it('says the claim was lost when the token no longer matches', async () => {
    matched(0);

    await expect(BoardAttachmentRepository.claimReencodeJobToken(ID, 'token-1')).resolves.toBe(
      false
    );
  });

  it('stores the latest checkpoint', async () => {
    const progress = { stage: 'encoding', percent: 40, at: NOW.toISOString() };
    matched(1);

    await BoardAttachmentRepository.setReencodeProgress(ID, progress);

    expect(attachments.updateOne.mock.calls).toEqual([
      [{ _id: ID }, { $set: { reencodeProgress: progress } }],
    ]);
  });

  it('marks the job failed with its reason', async () => {
    matched(1);

    await BoardAttachmentRepository.recordReencodeFailed(ID, 'too-long');

    expect(attachments.updateOne.mock.calls).toEqual([
      [{ _id: ID }, { $set: { reencodeStatus: 'failed', reencodeError: 'too-long' } }],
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
    matched(1);

    await BoardAttachmentRepository.recordReencoded(ID, written);

    expect(attachments.updateOne.mock.calls).toEqual([
      [{ _id: ID }, { $set: { ...written, reencodeStatus: 'succeeded', reencodeError: null } }],
    ]);
  });
});
