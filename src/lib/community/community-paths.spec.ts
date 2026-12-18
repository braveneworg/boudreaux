/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ALL_SUBMISSIONS_ID,
  COMMUNITY_CRUMB,
  MY_SUBMISSIONS_PATH,
  SUBMISSION_PARAM,
  SUBMISSIONS_CRUMB,
  SUBMISSIONS_PATH,
  SUBMIT_PATH,
  submissionDeepLink,
  submissionEditPath,
  submissionReadPath,
  submissionViewPath,
  userSubmissionsPath,
} from './community-paths';

describe('community paths', () => {
  it('names the community page, under the message board’s address', () => {
    expect(SUBMISSIONS_PATH).toBe('/community/submissions');
  });

  it('names the form and the owner’s list under it', () => {
    expect(SUBMIT_PATH).toBe('/community/submissions/submit');
    expect(MY_SUBMISSIONS_PATH).toBe('/community/submissions/mine');
  });

  it('addresses a submission’s edit page by its id', () => {
    expect(submissionEditPath('c'.repeat(24))).toBe(
      `/community/submissions/${'c'.repeat(24)}/edit`
    );
  });

  it('leads the way back with the message board, then the community page', () => {
    expect([COMMUNITY_CRUMB, SUBMISSIONS_CRUMB]).toEqual([
      { anchorText: 'Community', url: '/community', isActive: false },
      { anchorText: 'Submissions', url: '/community/submissions', isActive: false },
    ]);
  });

  it('addresses a submission as the community page with it open, by its id alone', () => {
    expect(submissionDeepLink('c'.repeat(24))).toBe(
      `/community/submissions?submission=${'c'.repeat(24)}`
    );
  });

  it('names the deep link’s parameter', () => {
    expect(SUBMISSION_PARAM).toBe('submission');
  });

  it('addresses the route that answers one submission to its reader', () => {
    expect(submissionReadPath('c'.repeat(24))).toBe(`/api/community/submissions/${'c'.repeat(24)}`);
  });

  it('addresses one user’s list as a filter on the community page', () => {
    expect(userSubmissionsPath('ada')).toBe('/community/submissions?user=ada');
  });

  it('encodes a username that would break the address', () => {
    expect(userSubmissionsPath('a&b c/d?e')).toBe('/community/submissions?user=a%26b%20c%2Fd%3Fe');
  });

  it('addresses the route that counts a view of a submission', () => {
    expect(submissionViewPath('c'.repeat(24))).toBe(
      `/api/community/submissions/${'c'.repeat(24)}/view`
    );
  });

  it('names the full list’s anchor', () => {
    expect(ALL_SUBMISSIONS_ID).toBe('all-submissions');
  });
});
