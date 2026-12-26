/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { toPartialRow } from '@fakefour/data-models';
import { generateUsername } from 'unique-username-generator';

import { dataModel, isDuplicate } from '../lib/database.js';

/** A stored user's id as the application reads it, by the schema package's reading of a row. */
const idOf = (stored: unknown): string => toPartialRow('user', stored, ['id']).id;

const userIdBy = async (email: string): Promise<string | undefined> => {
  const users = await dataModel('user');
  const found = await users.findOne({ email }, { _id: 1 }).lean();
  return found ? idOf(found) : undefined;
};

/**
 * Make a user for a first-time guest. When another delivery of the event made
 * them first, the unique email refuses the second, and theirs is answered.
 */
const createGuest = async (email: string): Promise<string> => {
  const users = await dataModel('user');
  try {
    const created = await users.create({
      email,
      // Stripe confirmed the address by taking the payment.
      emailVerified: true,
      username: generateUsername('', 0, 15),
    });
    return idOf(created);
  } catch (error) {
    const raced = isDuplicate(error) ? await userIdBy(email) : undefined;
    // The unique username refused it, or the user is gone again: the retry decides.
    if (!raced) throw error;
    return raced;
  }
};

/** The id of the user with this email, made when there is none. */
export const findOrCreateBuyer = async (email: string): Promise<string> =>
  (await userIdBy(email)) ?? (await createGuest(email));

/** A user's email, or null when they have none stored. */
export const emailOfUser = async (userId: string): Promise<string | null> => {
  const users = await dataModel('user');
  const user = await users.findOne({ _id: userId }, { email: 1 }).lean();
  return user?.email ?? null;
};
