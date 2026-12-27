/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeText } from '@/lib/language-filter/encoded-text';
import { SEXUAL_WORD, SLUR } from '@/test-utils/blocked-words';

import { changeUsernameSchema } from './change-username-schema';
import { profileActionSchema, profileSchema } from './profile-schema';

const messagesOf = (result: { success: boolean; error?: { issues: object[] } }): unknown[] =>
  (result.error?.issues ?? []).map((issue) => {
    const { path, message } = issue as { path: string[]; message: string };

    return [path.join('.'), message];
  });

const HATEFUL = 'That is considered hate speech, so it isn’t allowed.';
const SEXUAL = 'Sexual language isn’t allowed here.';

describe('the profile’s language', () => {
  it.each([
    [`Big${SLUR}`, HATEFUL],
    [`big_${SEXUAL_WORD}`, SEXUAL],
  ])('refuses the username %s on its own field', (username, message) => {
    const result = changeUsernameSchema.safeParse({ username, confirmUsername: username });

    expect(messagesOf(result)).toEqual([['username', message]]);
  });

  it.each(['firstName', 'lastName', 'addressLine1', 'addressLine2', 'city'] as const)(
    'refuses a slur as %s, in the form and in the action',
    (field) => {
      const written = { [field]: SLUR };

      expect(messagesOf(profileSchema.safeParse(written))).toEqual([[field, HATEFUL]]);
      expect(messagesOf(profileActionSchema.safeParse(written))).toEqual([[field, HATEFUL]]);
    }
  );

  it('leaves real names and places alone', () => {
    const written = {
      firstName: decodeText('RGljaw=='),
      lastName: decodeText('VmFuIER5a2U='),
      city: decodeText('Q29vbiBSYXBpZHM='),
    };

    expect(profileSchema.safeParse(written).success).toBe(true);
  });
});
