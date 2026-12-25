/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardAttachmentRecord } from '@/test-utils/board-record-fixtures';
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { boardDraftFilter } from './_internal/board-draft-filter';
import { BoardAttachmentRepository } from './board-attachment-repository';

// The writes and the read of a row marked discarded: a draft its member
// removed while it was re-encoding (ADR-0034). Which rows each filter
// matches is the fragment's contract spec's to prove; these hold each call
// to the fragment it is built from.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const ID = 'a'.repeat(24);
const NOW = new Date('2026-12-24T12:00:00.000Z');
const UPLOAD_KEY = `uploads/${'b'.repeat(24)}/upload`;
const DRAFT_WITH_ID = boardDraftFilter.withId(ID);
const DISCARDED_WITH_ID = boardDraftFilter.discardedWithId(ID);

const ATTACHMENT = boardAttachmentRecord({ id: ID, discardedAt: NOW });
const STORED = { ...ATTACHMENT, _id: ID };

const attachments = fakeModel();

describe('BoardAttachmentRepository, for a row marked discarded', () => {
  beforeEach(() => {
    useFakeModels({ boardAttachment: attachments });
  });

  it.each([
    ['says it marked a draft', 1, true],
    ['says it marked nothing that is no longer a draft', 0, false],
  ])('markDraftDiscarded %s', async (_outcome, matchedCount, marked) => {
    attachments.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount }));

    await expect(BoardAttachmentRepository.markDraftDiscarded(ID, NOW)).resolves.toBe(marked);
    expect(attachments.updateOne.mock.calls).toEqual([
      [DRAFT_WITH_ID, { $set: { discardedAt: NOW } }],
    ]);
  });

  it('finds a row marked discarded by its id, and nothing when none is stored', async () => {
    attachments.findOne.mockReturnValueOnce(fakeQuery(STORED)).mockReturnValueOnce(fakeQuery(null));

    const found = [
      await BoardAttachmentRepository.findDiscardedById(ID),
      await BoardAttachmentRepository.findDiscardedById(ID),
    ];

    expect(found).toEqual([ATTACHMENT, null]);
    expect(attachments.findOne.mock.calls).toEqual([[DISCARDED_WITH_ID], [DISCARDED_WITH_ID]]);
  });

  it.each([
    ['says it deleted a row marked discarded', 1, true],
    ['says it deleted nothing that is not marked', 0, false],
  ])('removeDiscarded %s', async (_outcome, deletedCount, removed) => {
    attachments.deleteOne.mockReturnValueOnce(fakeQuery({ deletedCount }));

    await expect(BoardAttachmentRepository.removeDiscarded(ID)).resolves.toBe(removed);
    expect(attachments.deleteOne.mock.calls).toEqual([[DISCARDED_WITH_ID]]);
  });

  // A row marked discarded was made from an upload too, and no draft read
  // finds it: this read asks about every row.
  it.each([
    ['an attachment was made from an upload', { _id: ID }, true],
    ['none was', null, false],
  ])('hasAttachmentMadeFrom says whether %s', async (_outcome, found, made) => {
    attachments.exists.mockReturnValueOnce(fakeQuery(found));

    await expect(BoardAttachmentRepository.hasAttachmentMadeFrom(UPLOAD_KEY)).resolves.toBe(made);
    expect(attachments.exists.mock.calls).toEqual([[{ uploadKey: UPLOAD_KEY }]]);
  });
});
