/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DeleteObjectsCommand, S3Client } from '@aws-sdk/client-s3';

import type { FileShelf } from './file-shelf';
import type { Storage } from './place';

/** The most names S3 takes in one request. */
const S3_BATCH = 1000;

/** Deletes the files of what is cleared. A file that is not there is no error. */
export interface ClearedFiles {
  /** `uploads` is the private bucket, `media` the one the public is served from. */
  remove: (bucket: 'uploads' | 'media', keys: readonly string[]) => Promise<void>;
}

/** The files of a Docker run, on this machine. */
export const filesOnShelf = (shelf: FileShelf, storage: Storage): ClearedFiles => ({
  remove: async (bucket, keys) => {
    const name = bucket === 'uploads' ? storage.uploadsBucket : storage.mediaBucket;
    await Promise.all(keys.map((key) => shelf.remove(`/${name}/${key}`)));
  },
});

/** The files of a live run, in S3. @throws When S3 refuses to delete any of them. */
export const filesInS3 = ({
  region,
  accessKeyId,
  secretAccessKey,
  uploadsBucket,
  mediaBucket,
}: Storage): ClearedFiles => {
  const client = new S3Client({ region, credentials: { accessKeyId, secretAccessKey } });
  return {
    remove: async (bucket, keys) => {
      for (let start = 0; start < keys.length; start += S3_BATCH) {
        const { Errors = [] } = await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket === 'uploads' ? uploadsBucket : mediaBucket,
            Delete: {
              Objects: keys.slice(start, start + S3_BATCH).map((Key) => ({ Key })),
              Quiet: true,
            },
          })
        );
        const [refused] = Errors;
        if (refused) throw new Error(`S3 did not delete ${Errors.length} files: ${refused.Code}`);
      }
    },
  };
};
