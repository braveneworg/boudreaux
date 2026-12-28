/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { checkStorage } from './storage-check';

import type { Storage } from './place';

type Sent = { does: string; Bucket: string; Key: string };

const { sent, refused } = vi.hoisted(() => ({
  sent: [] as Sent[],
  refused: { does: '', bucket: '' },
}));

vi.mock('@aws-sdk/client-s3', () => {
  const command = (does: string) =>
    class {
      sent: Sent;
      constructor({ Bucket, Key }: { Bucket: string; Key: string }) {
        this.sent = { does, Bucket, Key };
      }
    };
  return {
    S3Client: class {
      send = async (asked: { sent: Sent }): Promise<object> => {
        const { does, Bucket, Key } = asked.sent;
        if (does === refused.does && `${Bucket}/${Key}`.startsWith(refused.bucket)) {
          throw Object.assign(new Error('Access Denied'), { name: 'AccessDenied' });
        }
        sent.push(asked.sent);
        return {};
      };
    },
    PutObjectCommand: command('put'),
    CopyObjectCommand: command('copy'),
    DeleteObjectCommand: command('delete'),
  };
});

const storage: Storage = {
  isLocal: false,
  region: 'us-east-1',
  accessKeyId: 'not-a-key',
  secretAccessKey: 'not-a-secret',
  mediaBucket: 'the-media',
  uploadsBucket: 'the-uploads',
};

const placesOf = (does: string): string[] =>
  sent.filter((one) => one.does === does).map(({ Bucket, Key }) => `${Bucket}/${Key}`);

describe('checkStorage', () => {
  beforeEach(() => {
    sent.length = 0;
    refused.does = '';
    refused.bucket = '';
  });

  it('writes one small file everywhere a picture goes, and takes each away again', async () => {
    await checkStorage(storage);

    const written = [...placesOf('put'), ...placesOf('copy')];
    expect(written).toEqual([
      expect.stringMatching(/^the-uploads\/uploads\/board-bot-check-/),
      expect.stringMatching(/^the-uploads\/copies\/board-bot-check-/),
      expect.stringMatching(/^the-media\/media\/submissions\/board-bot-check-/),
    ]);
    expect(placesOf('delete').sort()).toEqual([...written].sort());
  });

  it('names what the key may not do, and leaves nothing behind', async () => {
    refused.does = 'put';
    refused.bucket = 'the-uploads/copies/';

    await expect(checkStorage(storage)).rejects.toThrow(
      'The key in the env file may not write to copies/ in the uploads bucket (AccessDenied)'
    );
    expect(placesOf('delete')).toEqual(placesOf('put'));
  });

  it('names a file it may not delete, and still deletes the others', async () => {
    refused.does = 'delete';
    refused.bucket = 'the-uploads/copies/';

    await expect(checkStorage(storage)).rejects.toThrow(
      /^Delete this by hand, for the key in the env file may not: the-uploads\/copies\/board-bot-check-\S+$/
    );
    expect(placesOf('delete')).toHaveLength(2);
  });

  it('has nothing to check on this machine', async () => {
    await checkStorage({ ...storage, isLocal: true });

    expect(sent).toEqual([]);
  });
});
