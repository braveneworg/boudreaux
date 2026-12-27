/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { attachmentStore } from './submission-attachment-store';

vi.mock('server-only', () => ({}));

const deletedAtOnce = vi.hoisted((): number[] => []);

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = async ({ count }: { count: number }): Promise<void> => {
      deletedAtOnce.push(count);
    };
  },
  DeleteObjectsCommand: class {
    readonly count: number;
    constructor({ Delete }: { Delete: { Objects: unknown[] } }) {
      this.count = Delete.Objects.length;
    }
  },
}));

describe('attachmentStore, deleting many files', () => {
  it('asks S3 to delete no more at once than it takes', async () => {
    vi.stubEnv('SUBMISSION_UPLOADS_BUCKET', 'private-bucket');
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test-id');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test-only');

    await attachmentStore.deletePrivate(Array.from({ length: 1001 }, (_, at) => `copies/${at}`));

    expect(deletedAtOnce).toEqual([1000, 1]);
  });
});
