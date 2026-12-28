/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { safeMessage } from './safe-message';

import type { FileShelf } from './file-shelf';

/** Answers for AWS on this machine, so that a run sends no email and calls no Lambda. */
export interface StandIn {
  url: string;
  close: () => Promise<void>;
}

interface StandInParts {
  /** The storage, or null when the run uses the real one. */
  shelf: FileShelf | null;
  /** Does a job the site asked a Lambda for. */
  runJob: (job: unknown) => Promise<void>;
}

interface Asked {
  method: string;
  /** `/bucket/key`, decoded. */
  name: string;
  query: URLSearchParams;
  request: IncomingMessage;
  body: Buffer;
}

interface Answer {
  status: number;
  type?: string;
  body?: string | Buffer;
  /** The size of a file a HEAD asked about. */
  size?: number;
}

const XML = 'text/xml';
const EMAIL_TAKEN: Answer = {
  status: 200,
  type: XML,
  body:
    '<SendRawEmailResponse xmlns="http://ses.amazonaws.com/doc/2010-12-01/"><SendRawEmailResult>' +
    '<MessageId>not-sent</MessageId></SendRawEmailResult></SendRawEmailResponse>',
};
const UNKNOWN: Answer = { status: 501, body: 'The board bot does not answer this' };
const NOT_THERE: Answer = { status: 404 };

/** The names in the XML of a request to delete several files. */
const namesToDelete = (xml: string): string[] =>
  [...xml.matchAll(/<Key>([^<]*)<\/Key>/g)].map(([, key = '']) =>
    key.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
  );

const copyFrom = async (shelf: FileShelf, source: string, name: string): Promise<Answer> => {
  const file = await shelf.get(`/${decodeURIComponent(source).replace(/^\//, '')}`);
  if (!file) return NOT_THERE;
  await shelf.put(name, file);
  return {
    status: 200,
    type: XML,
    body: '<CopyObjectResult><ETag>"copied"</ETag></CopyObjectResult>',
  };
};

const store = async (shelf: FileShelf, { name, request, body }: Asked): Promise<Answer> => {
  const source = request.headers['x-amz-copy-source'];
  if (typeof source === 'string') return copyFrom(shelf, source, name);
  // The SDK can wrap a body in checksummed chunks, which would be kept as part of the file.
  if (request.headers['content-encoding']?.includes('aws-chunked')) return UNKNOWN;
  await shelf.put(name, { type: request.headers['content-type'] ?? '', body });
  return { status: 200 };
};

const read = async (shelf: FileShelf, { name, method }: Asked): Promise<Answer> => {
  const file = await shelf.get(name);
  if (!file) return NOT_THERE;
  const { type, body } = file;
  return { status: 200, type, size: body.length, ...(method === 'GET' && { body }) };
};

const removeSeveral = async (shelf: FileShelf, { name, body }: Asked): Promise<Answer> => {
  const bucket = name.replace(/\/$/, '');
  await Promise.all(namesToDelete(body.toString()).map((key) => shelf.remove(`${bucket}/${key}`)));
  return { status: 200, type: XML, body: '<DeleteResult></DeleteResult>' };
};

const answerForStorage = async (shelf: FileShelf, asked: Asked): Promise<Answer> => {
  switch (asked.method) {
    case 'PUT':
      return store(shelf, asked);
    case 'GET':
    case 'HEAD':
      return read(shelf, asked);
    case 'DELETE':
      await shelf.remove(asked.name);
      return { status: 204 };
    case 'POST':
      return asked.query.has('delete') ? removeSeveral(shelf, asked) : UNKNOWN;
    default:
      return UNKNOWN;
  }
};

const LAMBDA_CALL = /^\/2015-03-31\/functions\/[^/]+\/invocations$/;

const answerTo = async ({ shelf, runJob }: StandInParts, asked: Asked): Promise<Answer> => {
  if (LAMBDA_CALL.test(asked.name)) {
    // As AWS does for an event: taken now, done later. The job reports to the site itself.
    void runJob(JSON.parse(asked.body.toString())).catch((error: unknown) => {
      console.error('A re-encode failed:', safeMessage(error));
    });
    return { status: 202 };
  }
  if (asked.method === 'POST' && asked.name === '/') return EMAIL_TAKEN;
  return shelf ? answerForStorage(shelf, asked) : UNKNOWN;
};

const bodyOf = async (request: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
};

const reply = (response: ServerResponse, { status, type, body, size }: Answer): void => {
  response.statusCode = status;
  if (type) response.setHeader('content-type', type);
  if (size !== undefined) response.setHeader('content-length', size);
  response.end(body);
};

/** Starts answering on a free port, to this machine only. */
export const startStandIn = async (parts: StandInParts): Promise<StandIn> => {
  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const address = new URL(request.url ?? '/', 'http://stand-in');
    const body = await bodyOf(request);
    const asked: Asked = {
      method: request.method ?? '',
      name: decodeURIComponent(address.pathname),
      query: address.searchParams,
      request,
      body,
    };
    reply(response, await answerTo(parts, asked));
  };
  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      console.error('The stand-in failed:', safeMessage(error));
      reply(response, { status: 500 });
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The stand-in has no port');

  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
};
