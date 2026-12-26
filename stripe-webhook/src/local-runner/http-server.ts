/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';

/** The path API Gateway routes to the Lambda (`template.yaml`). */
export const WEBHOOK_PATH = '/webhooks/stripe';

/** The largest body taken. Stripe's events are far smaller. */
export const MAX_BODY_BYTES = 1024 * 1024;

type DeliveryHandler = (event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyResultV2>;

interface Answer {
  status: number;
  body: string;
  headers?: Record<string, string>;
}

/** The request's body, or `null` once it is over the size limit. */
const readBody = async (request: IncomingMessage): Promise<Buffer | null> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    // Safe: no encoding is set on the request, so every chunk is a Buffer.
    const bytes = chunk as Buffer;
    size += bytes.length;
    if (size > MAX_BODY_BYTES) {
      return null;
    }
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
};

/** One value per header, as API Gateway gives them. Node has lowercased the names. */
const headersOf = (request: IncomingMessage): Record<string, string> =>
  Object.fromEntries(
    Object.entries(request.headers).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, Array.isArray(value) ? value.join(',') : value]]
    )
  );

/** The delivery as API Gateway hands it to the Lambda. The body stays as sent, for the signature check. */
const toLambdaEvent = (request: IncomingMessage, body: Buffer): APIGatewayProxyEventV2 => {
  const now = new Date();
  const routeKey = `POST ${WEBHOOK_PATH}`;
  return {
    version: '2.0',
    routeKey,
    rawPath: WEBHOOK_PATH,
    rawQueryString: '',
    headers: headersOf(request),
    requestContext: {
      accountId: 'local',
      apiId: 'local',
      domainName: request.headers.host ?? 'localhost',
      domainPrefix: 'local',
      http: {
        method: 'POST',
        path: WEBHOOK_PATH,
        protocol: `HTTP/${request.httpVersion}`,
        sourceIp: request.socket.remoteAddress ?? '',
        userAgent: request.headers['user-agent'] ?? '',
      },
      requestId: randomUUID(),
      routeKey,
      stage: 'local',
      time: now.toISOString(),
      timeEpoch: now.getTime(),
    },
    body: body.toString('base64'),
    isBase64Encoded: true,
  };
};

const toAnswer = (result: APIGatewayProxyResultV2): Answer =>
  typeof result === 'string'
    ? { status: 200, body: result }
    : { status: result.statusCode ?? 200, body: result.body ?? '' };

const answerTo = async (request: IncomingMessage, handler: DeliveryHandler): Promise<Answer> => {
  if (request.url !== WEBHOOK_PATH) {
    return { status: 404, body: 'Not found' };
  }
  if (request.method !== 'POST') {
    return { status: 405, body: 'Method not allowed', headers: { allow: 'POST' } };
  }
  const body = await readBody(request);
  if (body === null) {
    // The rest of the body is not read, so the connection cannot be used again.
    return { status: 413, body: 'Payload too large', headers: { connection: 'close' } };
  }
  return toAnswer(await handler(toLambdaEvent(request, body)));
};

const respond = async (
  request: IncomingMessage,
  response: ServerResponse,
  handler: DeliveryHandler
): Promise<void> => {
  let answer: Answer;
  try {
    answer = await answerTo(request, handler);
  } catch (error) {
    console.error('The webhook handler threw:', error);
    answer = { status: 500, body: 'Internal server error' };
  }
  response.writeHead(answer.status, { 'content-type': 'text/plain', ...answer.headers });
  response.end(answer.body);
};

/**
 * The HTTP adapter of the local runner: a server that hands every
 * `POST /webhooks/stripe` to the handler as API Gateway hands it to the
 * Lambda, and answers with the status and the body the handler gives.
 *
 * It answers 404 for another path, 405 for another method, 413 for a body
 * over `MAX_BODY_BYTES` and 500 where the handler throws. It is not
 * listening yet: the caller picks the address.
 *
 * @param handler - the handler of one delivery
 */
export const createWebhookServer = (handler: DeliveryHandler): Server =>
  createServer((request, response) => {
    // Not awaited: `node:http` takes no promise back, and `respond` answers
    // a handler that throws itself.
    void respond(request, response, handler);
  });
