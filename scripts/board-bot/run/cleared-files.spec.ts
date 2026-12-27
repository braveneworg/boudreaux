/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { filesInS3, filesOnShelf } from './cleared-files';
import { fileShelf } from './file-shelf';

import type { Storage } from './place';

const { sent, answer } = vi.hoisted(() => ({
  sent: [] as Array<{ Bucket: string; keys: string[] }>,
  answer: vi.fn(() => ({})),
}));

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = async ({ input }: { input: { Bucket: string; keys: string[] } }): Promise<object> => {
      sent.push(input);
      return answer();
    };
  },
  DeleteObjectsCommand: class {
    input: { Bucket: string; keys: string[] };
    constructor({ Bucket, Delete }: { Bucket: string; Delete: { Objects: { Key: string }[] } }) {
      this.input = { Bucket, keys: Delete.Objects.map(({ Key }) => Key) };
    }
  },
}));

const storage: Storage = {
  isLocal: false,
  region: 'us-east-1',
  accessKeyId: 'not-a-key',
  secretAccessKey: 'not-a-secret',
  mediaBucket: 'the-media',
  uploadsBucket: 'the-uploads',
};

const names = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `uploads/${index}`);

describe('filesInS3', () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it('deletes from the bucket that is named, and by the names given', async () => {
    const files = filesInS3(storage);

    await files.remove('uploads', ['uploads/a']);
    await files.remove('media', ['media/submissions/a']);

    expect(sent).toEqual([
      { Bucket: 'the-uploads', keys: ['uploads/a'] },
      { Bucket: 'the-media', keys: ['media/submissions/a'] },
    ]);
  });

  it('asks for no more than S3 takes at once, and leaves none out', async () => {
    await filesInS3(storage).remove('uploads', names(2001));

    expect(sent.map(({ keys }) => keys.length)).toEqual([1000, 1000, 1]);
    expect(sent.flatMap(({ keys }) => keys)).toEqual(names(2001));
  });

  it('asks for nothing when there are no files', async () => {
    await filesInS3(storage).remove('media', []);

    expect(sent).toEqual([]);
  });

  it('stops when S3 keeps a file, before its row is deleted', async () => {
    answer.mockReturnValueOnce({ Errors: [{ Key: 'uploads/a', Code: 'AccessDenied' }] });

    await expect(filesInS3(storage).remove('uploads', ['uploads/a'])).rejects.toThrow(
      'S3 did not delete 1 files: AccessDenied'
    );
  });
});

describe('filesOnShelf', () => {
  it('deletes a file from the bucket that is named, and no other', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'cleared-files-'));
    try {
      const shelf = fileShelf(folder);
      const file = { type: 'image/png', body: Buffer.from('x') };
      await shelf.put('/the-uploads/a.png', file);
      await shelf.put('/the-media/a.png', file);

      await filesOnShelf(shelf, storage).remove('uploads', ['a.png', 'not-there.png']);

      expect(await shelf.get('/the-uploads/a.png')).toBeNull();
      expect(await shelf.get('/the-media/a.png')).not.toBeNull();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
