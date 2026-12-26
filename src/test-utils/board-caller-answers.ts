/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';
import type { NextResponse } from 'next/server';

/**
 * Who asks a board route in `board-caller-routes.spec.ts`, how each is
 * asked, and what each is answered, in the words its table is written in.
 */

export const ID = 'c'.repeat(24);
const USER_ID = 'a'.repeat(24);

export const NOT_FOUND = '404 Not found';
export const INVALID_QUERY = '400 Invalid query';

/** The session of each caller the table is read for. */
export const SESSIONS = {
  'a suspended account': { user: { id: USER_ID, banned: true } },
  'a guest': null,
  'a member': { user: { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' } },
} as const;

type Caller = keyof typeof SESSIONS;

type Route = (request: NextRequest, context: { params: Promise<unknown> }) => Promise<NextResponse>;

const hangUps: AbortController[] = [];

/** Ask a route as a browser would, and hang up when the test ends: one of them answers a stream. */
export const ask = (route: Route, path: string, id?: string) => async (): Promise<string> => {
  const hangUp = new AbortController();
  hangUps.push(hangUp);
  const response = await route(
    new NextRequest(`http://localhost:3000/api/board/${path}`, { signal: hangUp.signal }),
    { params: Promise.resolve(id === undefined ? {} : { id }) }
  );
  if (response.status < 400) {
    return `${response.status}`;
  }
  const { error } = (await response.json()) as { error: string };

  return `${response.status} ${error}`;
};

/** Every caller is answered the same. */
export const everyone = (answer: string): Record<Caller, string> => ({
  'a suspended account': answer,
  'a guest': answer,
  'a member': answer,
});

/** The board's rule: a suspended account is answered not found, everyone else the read. */
export const allButSuspended = (answer: string): Record<Caller, string> => ({
  ...everyone(answer),
  'a suspended account': NOT_FOUND,
});

/** Hang up on every route a case asked. */
export const hangUpAll = (): void => {
  hangUps.splice(0).forEach((hangUp) => hangUp.abort());
};

/** One route, asked one way, and what each caller is answered. */
export interface CallerRow {
  route: string;
  asked: string;
  get: () => Promise<string>;
  answers: Record<Caller, string>;
}
