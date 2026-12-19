/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readdirSync } from 'node:fs';
import path from 'node:path';

import type { NextRequest } from 'next/server';

import {
  legacySubmissionResponse,
  movedCommunityQuery,
  movedSubmissionPath,
} from './legacy-submission-url';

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

describe('movedSubmissionPath', () => {
  it('sends a submission’s first address to its deep link on the submissions page', () => {
    expect(movedSubmissionPath(`/community/${ID}`)).toBe(`/community/submissions?submission=${ID}`);
  });

  it('takes an id in capitals too: it is still an id', () => {
    expect(movedSubmissionPath(`/community/${ID.toUpperCase()}`)).toBe(
      `/community/submissions?submission=${ID.toUpperCase()}`
    );
  });

  it.each([
    ['/community/submit', '/community/submissions/submit'],
    ['/community/mine', '/community/submissions/mine'],
    [`/community/${ID}/edit`, `/community/submissions/${ID}/edit`],
  ])('sends %s to where it lives now, %s', (old, moved) => {
    expect(movedSubmissionPath(old)).toBe(moved);
  });

  it.each([
    '/community',
    '/community/',
    '/community/submissions',
    '/community/submissions/submit',
    '/community/submissions/mine',
    `/community/submissions/${ID}/edit`,
    '/community/not-an-id',
    '/community/not-an-id/edit',
    '/community/submitted',
    '/community/mines',
    `/community/${ID}0`,
    `/community-archive/${ID}`,
    '/videos',
  ])('answers nothing for %s, which was never a submission’s address', (pathname) => {
    expect(movedSubmissionPath(pathname)).toBeNull();
  });

  describe('the pages directly under /community', () => {
    // A static page added under /community must never be taken for an id.
    const staticPages = readdirSync(path.join(process.cwd(), 'src/app/community'), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('['))
      .map(({ name }) => name);

    it('finds the submissions page on disk', () => {
      expect(staticPages).toContain('submissions');
    });

    it.each(staticPages)('leaves /community/%s where it is', (segment) => {
      expect(movedSubmissionPath(`/community/${segment}`)).toBeNull();
    });
  });
});

describe('movedCommunityQuery', () => {
  const moved = (query: string) => movedCommunityQuery(new URLSearchParams(query));

  it('sends the old deep link on to the submissions page, with its submission', () => {
    expect(moved(`submission=${ID}`)).toBe(`/community/submissions?submission=${ID}`);
  });

  it('sends the old user filter on, encoded', () => {
    expect(moved('user=a%26b')).toBe('/community/submissions?user=a%26b');
  });

  it('keeps both when the old address had both', () => {
    expect(moved(`submission=${ID}&user=ada`)).toBe(
      `/community/submissions?user=ada&submission=${ID}`
    );
  });

  it('carries nothing else of the old query', () => {
    expect(moved(`user=ada&utm_source=mail&topic=${ID}`)).toBe('/community/submissions?user=ada');
  });

  it('takes the first of a parameter given twice', () => {
    expect(moved('user=ada&user=bo')).toBe('/community/submissions?user=ada');
  });

  it.each(['', `topic=${ID}`, 'view=announcements', 'view=search&q=tour', 'submission=', 'user'])(
    'answers nothing for the message board’s own address (%s)',
    (query) => {
      expect(moved(query)).toBeNull();
    }
  );
});

describe('legacySubmissionResponse', () => {
  it('permanently redirects an old path to where it lives now', () => {
    const response = visit(`/community/${ID}`);

    expect(response?.status).toBe(308);
    expect(response?.headers.get('location')).toBe(`/community/submissions?submission=${ID}`);
  });

  it('carries nothing of the old path’s query', () => {
    expect(visit('/community/mine?utm_source=mail')?.headers.get('location')).toBe(
      '/community/submissions/mine'
    );
  });

  it('permanently redirects the old deep link, which was the message board’s address with a query', () => {
    const response = visit(`/community?submission=${ID}`);

    expect(response?.status).toBe(308);
    expect(response?.headers.get('location')).toBe(`/community/submissions?submission=${ID}`);
  });

  it('permanently redirects the old user filter', () => {
    expect(visit('/community?user=ada')?.headers.get('location')).toBe(
      '/community/submissions?user=ada'
    );
  });

  it.each([
    '/community',
    `/community?topic=${ID}`,
    '/community?view=search&q=ada',
    '/community/submissions',
    // Where the old addresses were sent: never sent on again.
    `/community/submissions?submission=${ID}`,
    '/community/submissions?user=ada',
    '/community/submissions/mine',
  ])('answers nothing for %s, which has not moved', (pathAndQuery) => {
    expect(visit(pathAndQuery)).toBeNull();
  });
});
