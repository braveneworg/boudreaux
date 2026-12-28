/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { CopyObjectCommand, DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { publishedAttachmentKey } from '@fakefour/job-contract';

import { s3Of } from './s3';

import type { Storage } from './place';
import type { S3Client } from '@aws-sdk/client-s3';

/** Where S3 keeps a file. */
interface StoredAt {
  Bucket: string;
  Key: string;
}

const nameOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : 'unknown';

/** Deletes each file, whatever becomes of the others. @throws When one is left, naming it. */
const deleteAll = async (client: S3Client, files: readonly StoredAt[]): Promise<void> => {
  const left: string[] = [];
  for (const file of files) {
    try {
      await client.send(new DeleteObjectCommand(file));
    } catch {
      left.push(`${file.Bucket}/${file.Key}`);
    }
  }
  if (left.length > 0) {
    throw new Error(`Delete this by hand, for the key in the env file may not: ${left.join(', ')}`);
  }
};

/**
 * Does once, with a file of a few bytes, what a live run does with every
 * picture: uploads it, writes its copy, publishes that, and deletes all
 * three. On AWS a Lambda writes the copies, with a role of its own. Here the
 * bot does (ADR-0042), with the site's key, which may not be allowed to.
 *
 * @throws When the storage refuses one of them, naming what it refused.
 */
export const checkStorage = async (storage: Storage): Promise<void> => {
  if (storage.isLocal) return;
  const { uploadsBucket, mediaBucket } = storage;
  const client = s3Of(storage);
  const name = `board-bot-check-${randomUUID()}`;
  const upload = { Bucket: uploadsBucket, Key: `uploads/${name}` };
  const copy = { Bucket: uploadsBucket, Key: `copies/${name}` };
  const published = { Bucket: mediaBucket, Key: publishedAttachmentKey(copy.Key) };
  const CopySource = `${copy.Bucket}/${copy.Key}`;

  const steps = [
    {
      file: upload,
      what: 'write to uploads/ in the uploads bucket',
      write: () => client.send(new PutObjectCommand({ ...upload, Body: 'x' })),
    },
    {
      file: copy,
      what: 'write to copies/ in the uploads bucket',
      write: () => client.send(new PutObjectCommand({ ...copy, Body: 'x' })),
    },
    {
      file: published,
      what: 'publish a copy to the media bucket',
      write: () => client.send(new CopyObjectCommand({ ...published, CopySource })),
    },
  ];

  const written: StoredAt[] = [];
  try {
    for (const { file, what, write } of steps) {
      try {
        await write();
      } catch (cause) {
        throw new Error(`The key in the env file may not ${what} (${nameOf(cause)})`, { cause });
      }
      written.push(file);
    }
  } finally {
    await deleteAll(client, written);
  }
};
