/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  attachmentProgressSchema,
  confirmBoardUploadSchema,
  removeBoardDraftSchema,
  requestBoardUploadSchema,
} from './board-attachment-schema';

const USER_ID = 'a'.repeat(24);
const UPLOAD_KEY = `uploads/${USER_ID}/11111111-2222-3333`;

const request = { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: false };
const confirm = { uploadKey: UPLOAD_KEY, fileName: 'take.mp3' };

describe('requestBoardUploadSchema', () => {
  it('accepts a type, a size and whether the agreement is accepted', () => {
    expect(requestBoardUploadSchema.safeParse(request).success).toBe(true);
  });

  it.each([
    ['no type', { contentType: ' ' }],
    ['a type longer than any real one', { contentType: 'a'.repeat(101) }],
    ['an empty file', { fileSize: 0 }],
    ['a size that is not a whole number', { fileSize: 1.5 }],
    ['no answer about the agreement', { acceptAgreement: undefined }],
  ])('refuses %s', (_what, over) => {
    expect(requestBoardUploadSchema.safeParse({ ...request, ...over }).success).toBe(false);
  });
});

describe('confirmBoardUploadSchema', () => {
  it('accepts an upload key and a file name', () => {
    expect(confirmBoardUploadSchema.safeParse(confirm).success).toBe(true);
  });

  it.each([
    ['a key that is not an upload’s', { uploadKey: `copies/${USER_ID}/${USER_ID}/copy.mp4` }],
    ['a key that climbs out of its prefix', { uploadKey: `uploads/${USER_ID}/../../secret-key` }],
    ['a blank file name', { fileName: '  ' }],
    ['a file name past the longest kept', { fileName: 'a'.repeat(201) }],
  ])('refuses %s', (_what, over) => {
    expect(confirmBoardUploadSchema.safeParse({ ...confirm, ...over }).success).toBe(false);
  });
});

describe('removeBoardDraftSchema', () => {
  it('accepts an attachment id', () => {
    expect(removeBoardDraftSchema.safeParse({ attachmentId: USER_ID }).success).toBe(true);
  });

  it('refuses anything that is not an id', () => {
    expect(removeBoardDraftSchema.safeParse({ attachmentId: 'nope' }).success).toBe(false);
  });
});

describe('attachmentProgressSchema', () => {
  it('accepts a stored checkpoint', () => {
    const stored = { stage: 'encoding', percent: 40, at: '2026-11-11T12:00:00.000Z' };

    expect(attachmentProgressSchema.safeParse(stored).success).toBe(true);
  });

  it('accepts a checkpoint without a percentage', () => {
    const stored = { stage: 'probing', at: '2026-11-11T12:00:00.000Z' };

    expect(attachmentProgressSchema.safeParse(stored).success).toBe(true);
  });

  it('refuses a stage it does not know', () => {
    const stored = { stage: 'thinking', at: '2026-11-11T12:00:00.000Z' };

    expect(attachmentProgressSchema.safeParse(stored).success).toBe(false);
  });

  it('refuses a missing checkpoint', () => {
    expect(attachmentProgressSchema.safeParse(null).success).toBe(false);
  });
});
