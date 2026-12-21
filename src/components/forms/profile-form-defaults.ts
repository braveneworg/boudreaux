/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { UserScalars } from '@/lib/types/domain/user';
import type { ProfileFormData } from '@/lib/types/form-data';
import { splitFullName } from '@/lib/utils/split-full-name';

/** The stored fields the personal form edits, and the full name they come from. */
type StoredProfile = Pick<UserScalars, keyof ProfileFormData | 'name'>;

/** A text field's value: a field never filled in is empty. */
const textOf = (stored: string | null): string => stored ?? '';

/**
 * The names stored, or the full name split in two for a user who has only that,
 * as a social sign-in stores it. One name left empty was emptied on purpose.
 */
const namesOf = ({
  name,
  firstName,
  lastName,
}: StoredProfile): Pick<ProfileFormData, 'firstName' | 'lastName'> =>
  firstName || lastName
    ? { firstName: textOf(firstName), lastName: textOf(lastName) }
    : splitFullName(textOf(name));

/**
 * What the personal form opens with. The form saves every field back, so each
 * one has to come from the stored user: a field that opened empty would be
 * erased by the next save. The result goes to the browser, so it names each
 * field: the whole user carries account and session tokens.
 */
export const profileFormDefaults = (stored: StoredProfile): ProfileFormData => ({
  ...namesOf(stored),
  phone: textOf(stored.phone),
  addressLine1: textOf(stored.addressLine1),
  addressLine2: textOf(stored.addressLine2),
  city: textOf(stored.city),
  state: textOf(stored.state),
  zipCode: textOf(stored.zipCode),
  country: textOf(stored.country),
  allowSmsNotifications: stored.allowSmsNotifications ?? false,
  allowEmailNotifications: stored.allowEmailNotifications ?? false,
});
