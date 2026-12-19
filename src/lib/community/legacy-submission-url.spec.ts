/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { NextRequest } from 'next/server';

import { legacySubmissionResponse, wasSubmissionAddress } from './legacy-submission-url';

vi.mock('next/server', () => ({
  NextResponse: {
    redirect: (url: URL, status: number) => ({
      status,
      headers: new Headers({ location: `${url.pathname}${url.search}` }),
    }),
  },
}));

const ID = '0123456789abcdef01234567';

const visit = (pathAndQuery: string) =>
  legacySubmissionResponse({
    nextUrl: new URL(`http://localhost${pathAndQuery}`),
  } as NextRequest);

describe('wasSubmissionAddress', () => {
  it.each([
    `/community/${ID}`,
    `/community/${ID.toUpperCase()}`,
    `/community/${ID}/edit`,
    '/community/submit',
    '/community/mine',
    '/community/submissions',
    '/community/submissions/submit',
    '/community/submissions/mine',
    `/community/submissions/${ID}/edit`,
  ])('knows %s, an address submissions had', (pathname) => {
    expect(wasSubmissionAddress(pathname)).toBe(true);
  });

  it.each([
    '/community',
    '/community/',
    '/community/not-an-id',
    '/community/not-an-id/edit',
    '/community/submitted',
    '/community/submissions-archive',
    `/community/${ID}0`,
    `/community-archive/${ID}`,
    '/videos',
  ])('does not know %s, which was never a submission’s address', (pathname) => {
    expect(wasSubmissionAddress(pathname)).toBe(false);
  });
});

describe('legacySubmissionResponse', () => {
  it('permanently redirects an address submissions had to the message board', () => {
    const response = visit(`/community/submissions/${ID}/edit`);

    expect([response?.status, response?.headers.get('location')]).toEqual([308, '/community']);
  });

  it('carries nothing of the old address’s query', () => {
    expect(visit('/community/submissions?user=ada&utm_source=mail')?.headers.get('location')).toBe(
      '/community'
    );
  });

  it.each([`submission=${ID}`, 'user=ada', `user=ada&topic=${ID}`])(
    'permanently redirects the message board’s address with the old query (%s) to the board alone',
    (query) => {
      const response = visit(`/community?${query}`);

      expect([response?.status, response?.headers.get('location')]).toEqual([308, '/community']);
    }
  );

  it.each([
    '/community',
    `/community?topic=${ID}`,
    '/community?view=search&q=ada',
    '/community?submission=',
    '/community/typo',
  ])('answers nothing for %s, which the proxy goes on to handle', (pathAndQuery) => {
    expect(visit(pathAndQuery)).toBeNull();
  });
});
