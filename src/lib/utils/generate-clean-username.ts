/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { generateUsername } from 'unique-username-generator';

import { usernameRefusalKind } from '@/lib/language-filter/language-filter';

/** How many names are drawn. About one in some thousands is blocked. */
const DRAWS = 10;

/**
 * A random username the language filter allows. The generator's own word
 * list holds a few words it does not. Safe in the browser.
 */
export const generateCleanUsername = (): string => {
  let drawn = '';
  for (let draw = 0; draw < DRAWS; draw += 1) {
    // Drawn with its words apart, so each is read whole.
    drawn = generateUsername('-', 4);
    if (usernameRefusalKind(drawn) === null) {
      return drawn.replaceAll('-', '');
    }
  }

  return `member${drawn.replace(/\D/g, '')}`;
};
