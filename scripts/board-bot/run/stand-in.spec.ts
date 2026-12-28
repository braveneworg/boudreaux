/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { SESClient, SendRawEmailCommand } from '@aws-sdk/client-ses';

import { fileShelf } from './file-shelf';
import { startStandIn, type StandIn } from './stand-in';

const credentials = { accessKeyId: 'not-a-key', secretAccessKey: 'not-a-secret' };
const clientSettings = (endpoint: string) => ({ endpoint, region: 'us-east-1', credentials });

describe('startStandIn', () => {
  const jobs: unknown[] = [];
  let folder: string;
  let standIn: StandIn;
  let s3: S3Client;

  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'board-bot-stand-in-'));
    standIn = await startStandIn({
      shelf: fileShelf(folder),
      runJob: async (job) => void jobs.push(job),
    });
    s3 = new S3Client({
      ...clientSettings(standIn.url),
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
  });

  afterAll(async () => {
    await standIn.close();
    await rm(folder, { recursive: true });
  });

  const put = (Key: string, Body = 'abc') =>
    s3.send(new PutObjectCommand({ Bucket: 'uploads', Key, Body, ContentType: 'image/png' }));

  it('answers only on this machine', () => {
    expect(standIn.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it('stores a file and gives it back with its type and size', async () => {
    await put('a/picture one.png');

    const place = { Bucket: 'uploads', Key: 'a/picture one.png' };
    const head = await s3.send(new HeadObjectCommand(place));
    const got = await s3.send(new GetObjectCommand(place));

    expect([head.ContentType, head.ContentLength]).toEqual(['image/png', 3]);
    expect(await got.Body?.transformToString()).toBe('abc');
  });

  it('copies a file to another bucket', async () => {
    await put('b.png', 'to copy');

    await s3.send(
      new CopyObjectCommand({ Bucket: 'media', Key: 'c.png', CopySource: 'uploads/b.png' })
    );

    const copy = await s3.send(new GetObjectCommand({ Bucket: 'media', Key: 'c.png' }));
    expect(await copy.Body?.transformToString()).toBe('to copy');
  });

  it('removes one file, or several at once', async () => {
    await Promise.all(['d.png', 'e&f.png', 'g.png'].map((key) => put(key)));

    await s3.send(new DeleteObjectCommand({ Bucket: 'uploads', Key: 'd.png' }));
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: 'uploads',
        Delete: { Objects: [{ Key: 'e&f.png' }, { Key: 'g.png' }] },
      })
    );

    const left = await Promise.allSettled(
      ['d.png', 'e&f.png', 'g.png'].map((Key) =>
        s3.send(new HeadObjectCommand({ Bucket: 'uploads', Key }))
      )
    );
    expect(left.map(({ status }) => status)).toEqual(['rejected', 'rejected', 'rejected']);
  });

  it('takes an email and sends it nowhere', async () => {
    const ses = new SESClient(clientSettings(standIn.url));

    const sent = await ses.send(
      new SendRawEmailCommand({ RawMessage: { Data: Buffer.from('Subject: hi') } })
    );

    expect(sent.MessageId).toBe('not-sent');
  });

  it('runs a Lambda job here, and answers before it is done', async () => {
    const lambda = new LambdaClient(clientSettings(standIn.url));

    const answer = await lambda.send(
      new InvokeCommand({
        FunctionName: 'board-bot-reencoder',
        InvocationType: 'Event',
        Payload: JSON.stringify({ task: 'x' }),
      })
    );

    expect(answer.StatusCode).toBe(202);
    await vi.waitFor(() => expect(jobs).toEqual([{ task: 'x' }]));
  });

  it('refuses a request it does not know', async () => {
    const answer = await fetch(`${standIn.url}/uploads/a.png`, { method: 'PATCH' });

    expect(answer.status).toBe(501);
  });
});

describe('a stand-in without a shelf, as in a live run', () => {
  it('refuses to be the storage', async () => {
    const standIn = await startStandIn({ shelf: null, runJob: async () => undefined });

    const answer = await fetch(`${standIn.url}/uploads/a.png`, { method: 'PUT', body: 'abc' });
    await standIn.close();

    expect(answer.status).toBe(501);
  });
});
