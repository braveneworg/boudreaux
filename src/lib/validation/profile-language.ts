/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { hasSlurInName, usernameRefusalKind } from '@/lib/language-filter/language-filter';

import type { z } from 'zod';

const HATE_SPEECH = 'That is considered hate speech, so it isn’t allowed.';
const SEXUAL_LANGUAGE = 'Sexual language isn’t allowed here.';

/** Refuse a username the language filter blocks. For the one being chosen, not one looked up. */
export const refuseBlockedUsername = (username: string, context: z.RefinementCtx): void => {
  const kind = usernameRefusalKind(username);
  if (kind !== null) {
    context.addIssue({
      code: 'custom',
      message: kind === 'hateful' ? HATE_SPEECH : SEXUAL_LANGUAGE,
    });
  }
};

/** Refuse a person's name, or a line of an address, that holds a slur. */
export const refuseSlurInName = (name: string, context: z.RefinementCtx): void => {
  if (hasSlurInName(name)) {
    context.addIssue({ code: 'custom', message: HATE_SPEECH });
  }
};
