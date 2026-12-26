/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DeleteRefusedError } from '@fakefour/data-models';
import {
  MongoNetworkError,
  MongoNetworkTimeoutError,
  MongoServerError,
  MongoServerSelectionError,
  type TopologyDescription,
} from 'mongodb';
import { Error as MongooseError } from 'mongoose';

import { DataError } from '@/lib/types/domain/errors';

import { toDataError } from './map-mongo-error';

const DUPLICATE_MESSAGE =
  'E11000 duplicate key error collection: app.User index: User_email_key dup key: { email: "fan@example.com" }';

const duplicateKey = (): MongoServerError =>
  new MongoServerError({ code: 11000, errmsg: DUPLICATE_MESSAGE, message: DUPLICATE_MESSAGE });

const castError = (): InstanceType<typeof MongooseError.CastError> =>
  new MongooseError.CastError('ObjectId', 'not-an-id', 'userId');

/** A validation failure on one path, holding `inner` as that path's error. */
const validationError = (
  inner: InstanceType<typeof MongooseError.CastError | typeof MongooseError.ValidatorError>
): InstanceType<typeof MongooseError.ValidationError> => {
  const error = new MongooseError.ValidationError();
  error.addError('userId', inner);
  return error;
};

describe('toDataError', () => {
  it.each([
    ['a duplicate key', 'DUPLICATE', duplicateKey],
    [
      'a document that is not there',
      'NOT_FOUND',
      () => new MongooseError.DocumentNotFoundError('No document found'),
    ],
    ['a malformed value', 'VALIDATION', castError],
    ['a write holding a malformed value', 'VALIDATION', () => validationError(castError())],
    [
      'a write missing a required field',
      'UNKNOWN',
      () =>
        validationError(new MongooseError.ValidatorError({ message: 'required', path: 'email' })),
    ],
    [
      'a database no server answers for',
      'UNAVAILABLE',
      // Safe: the mapper reads only the error's name; no topology is consulted.
      () => new MongoServerSelectionError('connect ECONNREFUSED', {} as TopologyDescription),
    ],
    ['a dropped connection', 'UNAVAILABLE', () => new MongoNetworkError('socket closed')],
    [
      'a connection that never opened',
      'UNAVAILABLE',
      () => new MongooseError('Operation `User.find()` buffering timed out after 10000ms'),
    ],
    ['a connection that timed out', 'TIMEOUT', () => new MongoNetworkTimeoutError('timed out')],
    [
      'an operation past its time limit',
      'TIMEOUT',
      () => new MongoServerError({ code: 50, errmsg: 'operation exceeded time limit' }),
    ],
    [
      'a write conflict',
      'UNKNOWN',
      () => new MongoServerError({ code: 112, errmsg: 'WriteConflict' }),
    ],
    [
      'an unknown field in a filter',
      'UNKNOWN',
      () => new MongooseError.StrictModeError('nickname'),
    ],
    ['anything else', 'UNKNOWN', () => new Error('boom')],
  ])('gives %s the code %s', (_scenario, code, make) => {
    expect(toDataError(make()).code).toBe(code);
  });

  it('keeps the original error as the cause', () => {
    const original = duplicateKey();

    expect(toDataError(original).cause).toBe(original);
  });

  it('names the index of a duplicate key and not the value', () => {
    expect(toDataError(duplicateKey()).message).toBe('Duplicate key on User_email_key');
  });

  it('names the path of a malformed value and not the value', () => {
    expect(toDataError(castError()).message).toBe('Malformed value at userId');
  });

  it('names the paths of a failed validation and not the values', () => {
    const error = validationError(
      new MongooseError.ValidatorError({
        message: '`fan@example.com` is not a valid enum value for path `format`.',
        path: 'format',
        value: 'fan@example.com',
      })
    );

    expect(toDataError(error)).toMatchObject({
      code: 'UNKNOWN',
      message: 'Invalid value at format',
    });
  });

  it('says only "Duplicate key" when the message names no index', () => {
    const error = new MongoServerError({ code: 11000, errmsg: 'E11000', message: 'E11000' });

    expect(toDataError(error).message).toBe('Duplicate key');
  });

  it('says only "Malformed value" when the cast error names no path', () => {
    const error = Object.assign(new Error('Cast failed'), { name: 'CastError' });

    expect(toDataError(error)).toMatchObject({ code: 'VALIDATION', message: 'Malformed value' });
  });

  it('gives a validation failure that lists no errors the code UNKNOWN', () => {
    const error = Object.assign(new Error('Validation failed'), { name: 'ValidationError' });

    expect(toDataError(error).code).toBe('UNKNOWN');
  });

  // The schema package words it "Cannot remove …", as the database tools read
  // it; a repository's caller has always read "Cannot delete …".
  it('reads a delete the rules refused as VALIDATION, in the application’s words', () => {
    const refusal = new DeleteRefusedError({
      parent: 'venue',
      child: 'tourDate',
      field: 'venueId',
      rule: 'restrict',
    });

    expect(toDataError(refusal)).toMatchObject({
      name: 'DataError',
      code: 'VALIDATION',
      message: 'Cannot delete venue: tourDate.venueId still points at it',
      cause: refusal,
    });
  });

  it('tells a refused delete by its name, whichever copy of the package threw it', () => {
    const refusal = Object.assign(new Error('Cannot remove venue'), {
      name: 'DeleteRefusedError',
      rule: { parent: 'venue', child: 'tourDate', field: 'venueId', rule: 'restrict' },
    });

    expect(toDataError(refusal).message).toBe(
      'Cannot delete venue: tourDate.venueId still points at it'
    );
  });

  it('keeps the words of a refused delete that carries no rule', () => {
    const refusal = Object.assign(new Error('Cannot remove venue'), { name: 'DeleteRefusedError' });

    expect(toDataError(refusal)).toMatchObject({
      code: 'VALIDATION',
      message: 'Cannot remove venue',
    });
  });

  it('passes a DataError on as it is', () => {
    const raised = new DataError('LIMIT_EXCEEDED', 'Playlist is full');

    expect(toDataError(raised)).toBe(raised);
  });

  it('tells a duplicate key by its code, whichever copy of the driver threw it', () => {
    const lookalike = Object.assign(new Error(DUPLICATE_MESSAGE), {
      name: 'MongoBulkWriteError',
      code: 11000,
    });

    expect(toDataError(lookalike).code).toBe('DUPLICATE');
  });

  it('gives a thrown value that is not an error the code UNKNOWN', () => {
    expect(toDataError('nope').code).toBe('UNKNOWN');
  });
});
