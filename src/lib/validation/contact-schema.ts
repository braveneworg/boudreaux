/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { isValidEmailFormat } from '@/lib/utils/auth/auth-utils';

const PHONE_REGEX = /^[+]?[(]?[0-9]{1,4}[)]?[-\s./0-9]*$/;

export const contactSchema = z.object({
  firstName: z
    .string()
    .min(1, { message: 'First name is required' })
    .max(50, { message: 'First name must be 50 characters or less' }),
  lastName: z
    .string()
    .min(1, { message: 'Last name is required' })
    .max(50, { message: 'Last name must be 50 characters or less' }),
  email: z
    .string()
    .refine((value) => isValidEmailFormat(value), { message: 'Invalid email address' }),
  phone: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || PHONE_REGEX.test(val), {
      message: 'Invalid phone number',
    }),
  message: z
    .string()
    .min(10, { message: 'Please provide more detail (at least 10 characters)' })
    .max(5000, { message: 'Message must be 5000 characters or less' }),
  general: z.string().optional(),
});

export type ContactFormSchemaType = z.infer<typeof contactSchema>;
