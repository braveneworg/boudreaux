/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardAttachmentKindOrRefusal } from './board-attachment-rules';

const MEGABYTE = 1024 * 1024;
const NOT_ACCEPTED = 'That kind of file is not accepted. Attach a video or an audio file.';

describe('boardAttachmentKindOrRefusal', () => {
  it.each([
    ['video/mp4', 'VIDEO'],
    ['video/quicktime', 'VIDEO'],
    ['audio/mpeg', 'AUDIO'],
    ['audio/wav', 'AUDIO'],
  ])('accepts %s as %s', (contentType, kind) => {
    expect(boardAttachmentKindOrRefusal(contentType, MEGABYTE)).toEqual({ kind });
  });

  it.each([
    ['a picture', 'image/jpeg'],
    ['a document', 'application/pdf'],
    ['no type at all', ''],
  ])('refuses %s: a message carries video or audio', (_what, contentType) => {
    expect(boardAttachmentKindOrRefusal(contentType, MEGABYTE)).toEqual({ refusal: NOT_ACCEPTED });
  });

  it.each([
    ['audio', 'audio/mpeg', 50, 'An audio file can be up to 50 MB.'],
    ['video', 'video/mp4', 500, 'A video can be up to 500 MB.'],
  ])(
    'refuses %s one byte past its limit, and says the limit',
    (_kind, type, megabytes, refusal) => {
      expect(boardAttachmentKindOrRefusal(type, megabytes * MEGABYTE + 1)).toEqual({ refusal });
    }
  );

  it.each([
    ['audio', 'audio/mpeg', 50],
    ['video', 'video/mp4', 500],
  ])('accepts %s exactly at its limit', (_kind, type, megabytes) => {
    expect(boardAttachmentKindOrRefusal(type, megabytes * MEGABYTE)).toHaveProperty('kind');
  });
});
