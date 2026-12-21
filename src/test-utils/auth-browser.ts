/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createHmac } from 'node:crypto';

import { createTurnstileGateValue, TURNSTILE_GATE_COOKIE } from '@/lib/auth/turnstile-gate';

/** Where the auth contracts are served from: `AUTH_URL` in each of them. */
export const AUTH_ORIGIN = 'http://localhost:3000';

/** A clearly fake secret, long enough for `auth.ts` to accept. */
const FAKE_AUTH_SECRET = `test-secret-${'x'.repeat(32)}`;

/**
 * Give the auth instance the variables it reads, and any others named. Call it
 * before each test too: `setupTests.ts` takes a stub back after each one, and
 * the Turnstile gate reads the secret on each request.
 */
export const stubAuthEnv = (others: Record<string, string> = {}): void => {
  const variables = { AUTH_SECRET: FAKE_AUTH_SECRET, AUTH_URL: AUTH_ORIGIN, ...others };
  for (const [name, value] of Object.entries(variables)) vi.stubEnv(name, value);
};

const SESSION_COOKIE = 'boudreaux.session_token';

/** What the browser needs of the auth instance: its HTTP handler. */
interface AuthHandler {
  handler: (request: Request) => Promise<Response>;
}

/** What a session read answers. */
interface SessionView {
  user: Record<string, unknown>;
  session: Record<string, unknown>;
}

/** One visitor's browser, which keeps the cookies it is given. */
export interface AuthBrowser {
  get: (path: string) => Promise<Response>;
  post: (path: string, body?: object) => Promise<Response>;
  /** Read the session from the database, past the cached copy in the cookie. */
  session: () => Promise<SessionView | null>;
  /** Hold the cookie of a session that is already stored, signed as the site signs it. */
  holdSession: (token: string) => void;
}

/** The value of a session cookie: the token and its HMAC-SHA256, as better-auth writes it. */
const signedToken = (token: string): string =>
  encodeURIComponent(
    `${token}.${createHmac('sha256', FAKE_AUTH_SECRET).update(token).digest('base64')}`
  );

const isExpired = (setCookie: string): boolean => /max-age=0(;|$)/i.test(setCookie);

/**
 * A browser that talks to the real auth instance over its HTTP handler, as a
 * visitor's does: same origin, cookies kept, Turnstile passed, no redirect
 * followed.
 */
export const authBrowser = ({ handler }: AuthHandler): AuthBrowser => {
  const jar = new Map([
    [
      TURNSTILE_GATE_COOKIE,
      createTurnstileGateValue({ now: Date.now(), secret: FAKE_AUTH_SECRET }),
    ],
  ]);

  const send = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const url = path.startsWith('http') ? path : `${AUTH_ORIGIN}/api/auth${path}`;
    const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const headers = { origin: AUTH_ORIGIN, 'content-type': 'application/json', cookie };
    const response = await handler(new Request(url, { ...init, headers }));
    for (const setCookie of response.headers.getSetCookie()) {
      const [pair = ''] = setCookie.split(';');
      const name = pair.slice(0, pair.indexOf('='));
      if (isExpired(setCookie)) jar.delete(name);
      else jar.set(name, pair.slice(name.length + 1));
    }
    return response;
  };

  return {
    get: (path) => send(path),
    post: (path, body = {}) => send(path, { method: 'POST', body: JSON.stringify(body) }),
    session: async () => (await send('/get-session?disableCookieCache=true')).json(),
    holdSession: (token) => {
      jar.set(SESSION_COOKIE, signedToken(token));
    },
  };
};
