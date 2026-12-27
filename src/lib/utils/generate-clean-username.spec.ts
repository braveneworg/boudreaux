/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { SEXUAL_WORD, SLUR } from '@/test-utils/blocked-words';

import { generateCleanUsername } from './generate-clean-username';

const { generateUsername } = vi.hoisted(() => ({ generateUsername: vi.fn<() => string>() }));
vi.mock('unique-username-generator', () => ({ generateUsername }));

beforeEach(() => {
  generateUsername.mockReset();
});

describe('generateCleanUsername', () => {
  it('answers the name as one word', () => {
    generateUsername.mockReturnValueOnce('clammy-dune-5088');

    expect(generateCleanUsername()).toBe('clammydune5088');
  });

  it('draws again while a name holds a word the filter blocks', () => {
    generateUsername
      .mockReturnValueOnce(`speechless-${SLUR}-1234`)
      .mockReturnValueOnce(`${SEXUAL_WORD}-badger-1234`)
      .mockReturnValueOnce('tidy-badger-1234');

    expect(generateCleanUsername()).toBe('tidybadger1234');
  });

  it('falls back to a plain name when every draw is blocked', () => {
    generateUsername.mockReturnValue(`${SEXUAL_WORD}-badger-1234`);

    expect(generateCleanUsername()).toBe('member1234');
  });
});
