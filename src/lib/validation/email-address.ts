/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { isValidEmailFormat } from '@/lib/utils/auth/auth-utils';

/** An email address, in the one form the site's sign-in accepts. */
export const emailAddress = z
  .string()
  .refine((value) => isValidEmailFormat(value), { message: 'Invalid email address' });
