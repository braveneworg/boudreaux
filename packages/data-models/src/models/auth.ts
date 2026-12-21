/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { optional, optionalWithDefault, required, stampedNow, withDefault } from '../fields';
import { CREATED_AND_UPDATED, Int64, ObjectId, defineModel, index, unique } from '../kit';

/** Field names follow better-auth's (ADR-0036 keeps every stored shape). */

export const user = defineModel(
  'User',
  'users',
  {
    name: optional(String),
    email: required(String),
    emailVerified: withDefault(Boolean, false),
    previousEmail: optional(String),
    image: optional(String),
    termsAndConditions: withDefault(Boolean, false),
    termsAcceptedAt: optional(Date),
    username: optional(String),
    role: optionalWithDefault(String, 'user'),
    banned: optionalWithDefault(Boolean, false),
    banReason: optional(String),
    banExpires: optional(Date),
    firstName: optional(String),
    lastName: optional(String),
    phone: optional(String),
    addressLine1: optional(String),
    addressLine2: optional(String),
    city: optional(String),
    state: optional(String),
    zipCode: optional(String),
    country: optional(String),
    allowSmsNotifications: optionalWithDefault(Boolean, false),
    allowEmailNotifications: optionalWithDefault(Boolean, false),
    createdAt: stampedNow,
    updatedAt: stampedNow,
    uploadAgreementAt: optional(Date),
    uploadAgreementVersion: optional(Int64),
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ email: 1 }),
      unique({ username: 1 }),
      index({ role: 1 }),
      index({ allowSmsNotifications: 1, phone: 1 }),
    ],
  }
);

export const account = defineModel(
  'Account',
  'accounts',
  {
    userId: required(ObjectId),
    providerId: required(String),
    accountId: required(String),
    accessToken: optional(String),
    refreshToken: optional(String),
    idToken: optional(String),
    accessTokenExpiresAt: optional(Date),
    refreshTokenExpiresAt: optional(Date),
    scope: optional(String),
    password: optional(String),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ providerId: 1, accountId: 1 }),
      index({ userId: 1 }),
      index({ providerId: 1 }),
    ],
  }
);

export const session = defineModel(
  'Session',
  'sessions',
  {
    token: required(String),
    userId: required(ObjectId),
    expiresAt: required(Date),
    ipAddress: optional(String),
    userAgent: optional(String),
    impersonatedBy: optional(String),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [unique({ token: 1 }), index({ userId: 1 }), index({ expiresAt: 1 })],
  }
);

export const verification = defineModel(
  'Verification',
  'verifications',
  {
    identifier: required(String),
    value: required(String),
    expiresAt: required(Date),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  { timestamps: CREATED_AND_UPDATED, indexes: [index({ identifier: 1 })] }
);

/** Its id is the credential's own, given by the application: `credentialID`, stored as `_id`. */
export const authenticator = defineModel(
  'Authenticator',
  'authenticators',
  {
    _id: required(String),
    userId: required(ObjectId),
    providerAccountId: required(String),
    credentialPublicKey: required(String),
    counter: required(Int64),
    credentialDeviceType: required(String),
    credentialBackedUp: required(Boolean),
    transports: optional(String),
  },
  { indexes: [unique({ userId: 1, _id: 1 })] }
);
