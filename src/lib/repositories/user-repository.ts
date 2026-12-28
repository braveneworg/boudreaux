/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { projectionOf, toPartialRow, toRow, type Row } from '@fakefour/data-models';

import { CONSTANTS } from '@/lib/constants';
import { dataModel } from '@/lib/mongoose';
import type {
  CreateUserData,
  UpdateUserProfileData,
  User,
  UserAdminRecord,
  UserContactRecord,
  UserEmailRecord,
  UserIdRecord,
  UserListRecord,
  UserPageQuery,
  UserRoleRecord,
  UserSmsRecipientRecord,
  UserUsernameRecord,
} from '@/lib/types/domain/user';

import { equalsText } from './_internal/filter-kit';
import { givenFields } from './_internal/given-fields';
import { repository } from './_internal/repository';
import { userFilter } from './_internal/user-filter';

import type { AssertExact } from './_internal/drift';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// `User` domain type diverges from the stored rows it is made of.
type _UserDrift = AssertExact<
  User,
  Row<'user'> & { accounts: Row<'account'>[]; sessions: Row<'session'>[] }
>;
const _userDrift: _UserDrift = true;

type UserField = keyof Row<'user'>;

/** What a role is granted or refused by. */
const ROLE_FIELDS = ['id', 'username', 'role', 'banned'] as const;
const LIST_FIELDS = ['id', 'username', 'email', 'role', 'banned', 'createdAt'] as const;

/** What names one user: each is unique. */
type UserKey = { _id: string } | { email: string } | { username: string };

/** A stored user as the whole record, with their accounts and sessions. */
const withSignIns = async (stored: unknown): Promise<User> => {
  const user = toRow('user', stored);
  const ofUser = { userId: user.id };
  const [accounts, sessions] = await Promise.all([
    dataModel('account').find(ofUser).sort({ _id: 1 }).lean(),
    dataModel('session').find(ofUser).sort({ _id: 1 }).lean(),
  ]);
  return {
    ...user,
    accounts: accounts.map((account) => toRow('account', account)),
    sessions: sessions.map((session) => toRow('session', session)),
  };
};

const findWhole = async (key: UserKey): Promise<User | null> => {
  const stored = await dataModel('user').findOne(key).lean();
  return stored && withSignIns(stored);
};

/** The named fields of one user, and nothing else of theirs. */
const findFields = async <F extends UserField>(
  key: UserKey,
  fields: readonly F[]
): Promise<Pick<Row<'user'>, F> | null> => {
  const stored = await dataModel('user').findOne(key, projectionOf(fields)).lean();
  return stored && toPartialRow('user', stored, fields);
};

/** The named fields of every user a filter matches. */
const listFields = async <F extends UserField>(
  filter: object,
  fields: readonly F[]
): Promise<Array<Pick<Row<'user'>, F>>> => {
  const stored = await dataModel('user').find(filter, projectionOf(fields)).lean();
  return stored.map((user) => toPartialRow('user', user, fields));
};

/** Write the fields given a value, and answer the whole user; `NOT_FOUND` for nobody. */
const updateWhole = async (id: string, data: object): Promise<User> =>
  withSignIns(
    await dataModel('user')
      .findOneAndUpdate({ _id: id }, { $set: givenFields(data) }, { returnDocument: 'after' })
      .orFail()
      .lean()
  );

/**
 * Data access for users. Returns hand-written domain types. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const UserRepository = repository({
  /** Look up a full user record by email. Returns `null` when not found. */
  findByEmail: async (email: string): Promise<User | null> => findWhole({ email }),

  /** Look up a full user record by id. Returns `null` when not found. */
  findById: async (id: string): Promise<User | null> => findWhole({ _id: id }),

  /** Look up a user by email, selecting only their id. */
  findIdByEmail: async (email: string): Promise<UserIdRecord | null> =>
    findFields({ email }, ['id']),

  /** Look up a user by id, selecting only their email. */
  findEmailById: async (id: string): Promise<UserEmailRecord | null> =>
    findFields({ _id: id }, ['email']),

  /** Look up a user by username, selecting id, username and email. */
  findByUsername: async (username: string): Promise<UserContactRecord | null> =>
    findFields({ username }, ['id', 'username', 'email']),

  /** Create a user with the supplied data, returning the full user payload. */
  create: async (data: CreateUserData): Promise<User> => {
    const created = await dataModel('user').create(data);
    // Nobody has signed in as a user who did not exist.
    return { ...toRow('user', created.toObject()), accounts: [], sessions: [] };
  },

  /** Update a user's username, returning the full user payload. */
  updateUsername: async (id: string, username: string): Promise<User> =>
    updateWhole(id, { username }),

  /**
   * Update a user's email, preserving the prior address in `previousEmail` so
   * downstream flows (audit, re-verification) can reference it. Returns the full
   * user payload.
   */
  updateEmail: async (
    id: string,
    email: string,
    previousEmail: string,
    allowEmailNotifications?: boolean
  ): Promise<User> => updateWhole(id, { email, previousEmail, allowEmailNotifications }),

  /**
   * Update a user's editable profile fields, returning the full user payload.
   */
  updateProfile: async (id: string, data: UpdateUserProfileData): Promise<User> =>
    updateWhole(id, data),

  /** The username of each named user, for a list that holds only their ids. */
  findUsernamesByIds: async (ids: string[]): Promise<UserUsernameRecord[]> => {
    if (ids.length === 0) {
      return [];
    }

    return listFields({ _id: { $in: ids } }, ['id', 'username']);
  },

  /** Fetch every admin user with the fields needed for notification fan-out. */
  findAdmins: async (): Promise<UserAdminRecord[]> =>
    listFields({ role: 'admin' }, ['id', 'email', 'username', 'phone', 'allowSmsNotifications']),

  /**
   * Return the id and phone of every user who has opted in to SMS notifications
   * and has a non-null, non-empty phone number set in the database.
   * Used by the SMS blast service to build the recipient list.
   */
  findSmsOptedInUsers: async (): Promise<UserSmsRecipientRecord[]> =>
    listFields(userFilter.smsReachable, ['id', 'phone']),

  /**
   * Count users eligible to receive an SMS blast (opted in with a valid phone).
   * Used by the admin UI to show the estimated recipient count before sending.
   */
  countSmsOptedIn: async (): Promise<number> =>
    dataModel('user').countDocuments(userFilter.smsReachable),

  /** The role and ban flag of the user with a username, or `null` when none has it. */
  findRoleByUsername: async (username: string): Promise<UserRoleRecord | null> =>
    findFields({ username }, ROLE_FIELDS),

  /**
   * The role and ban flag of the users with an email, whatever its case:
   * an account keeps its email as it was typed. At most two, the oldest
   * first, which is enough to tell one from several.
   */
  findRolesByEmail: async (email: string): Promise<UserRoleRecord[]> => {
    const stored = await dataModel('user')
      .find({ email: equalsText(email) }, projectionOf(ROLE_FIELDS))
      .sort({ _id: 1 })
      .limit(2)
      .lean();
    return stored.map((user) => toPartialRow('user', user, ROLE_FIELDS));
  },

  /** The version of the upload agreement a user accepted; `null` for none, or no such user. */
  findUploadAgreementVersion: async (id: string): Promise<number | null> => {
    const user = await findFields({ _id: id }, ['uploadAgreementVersion']);

    return user?.uploadAgreementVersion ?? null;
  },

  /** The role and ban flag of the user with an id, or `null` when nobody has it. */
  findRoleById: async (id: string): Promise<UserRoleRecord | null> =>
    findFields({ _id: id }, ROLE_FIELDS),

  /**
   * One page of the users a search finds, for the admins' list: the last
   * stored first. A blank search finds everyone.
   */
  findPage: async ({ search, skip, take }: UserPageQuery): Promise<UserListRecord[]> => {
    // A page of none reads nothing: MongoDB would take a limit of 0 for no limit.
    if (take === 0) {
      return [];
    }

    const stored = await dataModel('user')
      .find(userFilter.matching(search), projectionOf(LIST_FIELDS))
      .sort({ _id: -1 })
      .skip(skip)
      .limit(take)
      .lean();
    return stored.map((user) => toPartialRow('user', user, LIST_FIELDS));
  },

  /**
   * Make a user an admin. The write names the state it needs: a banned user
   * is not matched, so one banned since they were read is not made an admin.
   * `NOT_FOUND` for nobody, and for a banned user.
   */
  grantAdminRole: async (id: string): Promise<void> => {
    await dataModel('user')
      .updateOne({ _id: id, ...userFilter.notBanned }, { $set: { role: CONSTANTS.ROLES.ADMIN } })
      .orFail();
  },

  /** Record that a user accepted the upload agreement at a version of its wording. */
  acceptUploadAgreement: async (id: string, version: number, at: Date): Promise<void> => {
    await dataModel('user')
      .updateOne({ _id: id }, { $set: { uploadAgreementVersion: version, uploadAgreementAt: at } })
      .orFail();
  },
});
