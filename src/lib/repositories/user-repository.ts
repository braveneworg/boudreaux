/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  CreateUserData,
  UpdateUserProfileData,
  User,
  UserAdminRecord,
  UserContactRecord,
  UserEmailRecord,
  UserIdRecord,
  UserRoleRecord,
  UserSmsRecipientRecord,
  UserUsernameRecord,
} from '@/lib/types/domain/user';

import { givenFields } from './_internal/given-fields';
import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toPartialRow, toRow, type Row } from './_internal/stored-rows';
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

const findWhole = (key: UserKey): Promise<User | null> =>
  runQuery(async () => {
    const stored = await dataModel('user').findOne(key).lean();
    return stored && withSignIns(stored);
  });

/** The named fields of one user, and nothing else of theirs. */
const findFields = <F extends UserField>(
  key: UserKey,
  fields: readonly F[]
): Promise<Pick<Row<'user'>, F> | null> =>
  runQuery(async () => {
    const stored = await dataModel('user').findOne(key, projectionOf(fields)).lean();
    return stored && toPartialRow('user', stored, fields);
  });

/** The named fields of every user a filter matches. */
const listFields = <F extends UserField>(
  filter: object,
  fields: readonly F[]
): Promise<Array<Pick<Row<'user'>, F>>> =>
  runQuery(async () => {
    const stored = await dataModel('user').find(filter, projectionOf(fields)).lean();
    return stored.map((user) => toPartialRow('user', user, fields));
  });

/** Write the fields given a value, and answer the whole user; `NOT_FOUND` for nobody. */
const updateWhole = (id: string, data: object): Promise<User> =>
  runQuery(async () =>
    withSignIns(
      await dataModel('user')
        .findOneAndUpdate({ _id: id }, { $set: givenFields(data) }, { returnDocument: 'after' })
        .orFail()
        .lean()
    )
  );

/**
 * Data access for users. Returns hand-written domain types; failures surface
 * as a `DataError`.
 */
export class UserRepository {
  /** Look up a full user record by email. Returns `null` when not found. */
  static async findByEmail(email: string): Promise<User | null> {
    return findWhole({ email });
  }

  /** Look up a full user record by id. Returns `null` when not found. */
  static async findById(id: string): Promise<User | null> {
    return findWhole({ _id: id });
  }

  /** Look up a user by email, selecting only their id. */
  static async findIdByEmail(email: string): Promise<UserIdRecord | null> {
    return findFields({ email }, ['id']);
  }

  /** Look up a user by id, selecting only their email. */
  static async findEmailById(id: string): Promise<UserEmailRecord | null> {
    return findFields({ _id: id }, ['email']);
  }

  /** Look up a user by username, selecting id, username and email. */
  static async findByUsername(username: string): Promise<UserContactRecord | null> {
    return findFields({ username }, ['id', 'username', 'email']);
  }

  /** Create a user with the supplied data, returning the full user payload. */
  static async create(data: CreateUserData): Promise<User> {
    return runQuery(async () => {
      const created = await dataModel('user').create(data);
      // Nobody has signed in as a user who did not exist.
      return { ...toRow('user', created.toObject()), accounts: [], sessions: [] };
    });
  }

  /** Create a guest user, returning only the new id. */
  static async createGuest(data: CreateUserData): Promise<UserIdRecord> {
    return runQuery(async () =>
      toPartialRow('user', (await dataModel('user').create(data)).toObject(), ['id'])
    );
  }

  /** Update a user's username, returning the full user payload. */
  static async updateUsername(id: string, username: string): Promise<User> {
    return updateWhole(id, { username });
  }

  /**
   * Update a user's email, preserving the prior address in `previousEmail` so
   * downstream flows (audit, re-verification) can reference it. Returns the full
   * user payload.
   */
  static async updateEmail(
    id: string,
    email: string,
    previousEmail: string,
    allowEmailNotifications?: boolean
  ): Promise<User> {
    return updateWhole(id, { email, previousEmail, allowEmailNotifications });
  }

  /**
   * Update a user's editable profile fields, returning the full user payload.
   */
  static async updateProfile(id: string, data: UpdateUserProfileData): Promise<User> {
    return updateWhole(id, data);
  }

  /** The username of each named user, for a list that holds only their ids. */
  static async findUsernamesByIds(ids: string[]): Promise<UserUsernameRecord[]> {
    if (ids.length === 0) {
      return [];
    }

    return listFields({ _id: { $in: ids } }, ['id', 'username']);
  }

  /** Fetch every admin user with the fields needed for notification fan-out. */
  static async findAdmins(): Promise<UserAdminRecord[]> {
    return listFields({ role: 'admin' }, [
      'id',
      'email',
      'username',
      'phone',
      'allowSmsNotifications',
    ]);
  }

  /**
   * Return the id and phone of every user who has opted in to SMS notifications
   * and has a non-null, non-empty phone number set in the database.
   * Used by the SMS blast service to build the recipient list.
   */
  static async findSmsOptedInUsers(): Promise<UserSmsRecipientRecord[]> {
    return listFields(userFilter.smsReachable, ['id', 'phone']);
  }

  /**
   * Count users eligible to receive an SMS blast (opted in with a valid phone).
   * Used by the admin UI to show the estimated recipient count before sending.
   */
  static async countSmsOptedIn(): Promise<number> {
    return runQuery(async () => dataModel('user').countDocuments(userFilter.smsReachable));
  }

  /** The role and ban flag of the user with a username, or `null` when none has it. */
  static async findRoleByUsername(username: string): Promise<UserRoleRecord | null> {
    return findFields({ username }, ['id', 'username', 'role', 'banned']);
  }

  /** The version of the upload agreement a user accepted; `null` for none, or no such user. */
  static async findUploadAgreementVersion(id: string): Promise<number | null> {
    const user = await findFields({ _id: id }, ['uploadAgreementVersion']);

    return user?.uploadAgreementVersion ?? null;
  }

  /** Record that a user accepted the upload agreement at a version of its wording. */
  static async acceptUploadAgreement(id: string, version: number, at: Date): Promise<void> {
    await runQuery(async () =>
      dataModel('user')
        .updateOne(
          { _id: id },
          { $set: { uploadAgreementVersion: version, uploadAgreementAt: at } }
        )
        .orFail()
    );
  }
}
