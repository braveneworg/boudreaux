/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { applyDeleteRules, DeleteRefusedError } from './apply-delete-rules';

import type { ClientSession, Connection } from 'mongoose';

// What the walker asks of the connection it is handed, and in what order.
// What MongoDB then stores is `apply-delete-rules.contract.spec.ts`'s to say.

type Call = [model: string, method: string, ...args: unknown[]];

/**
 * The session a caller's transaction would hand over.
 * Safe: the walker hands it on to each query and never reads it.
 */
const SESSION = { id: 'the-callers-session' } as unknown as ClientSession;

/**
 * A connection that answers each read from `stored`, keyed `Model.method`,
 * and records every call and the session each was given.
 */
const fakeConnection = (
  stored: Record<string, unknown>
): { connection: Connection; calls: Call[]; sessions: unknown[] } => {
  const calls: Call[] = [];
  const sessions: unknown[] = [];
  const answer = (model: string, method: string, fallback: unknown): unknown => {
    const key = `${model}.${method}`;
    return key in stored ? Reflect.get(stored, key) : fallback;
  };
  const query = (result: unknown): object => {
    const asked = {
      session: (session: unknown) => {
        sessions.push(session);
        return asked;
      },
      lean: () => asked,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    return asked;
  };
  const method =
    (model: string, name: string, fallback: unknown) =>
    (...args: unknown[]) => {
      calls.push([model, name, ...args]);
      return query(answer(model, name, fallback));
    };
  const connection = {
    model: (model: string) => ({
      find: method(model, 'find', []),
      exists: method(model, 'exists', null),
      deleteMany: method(model, 'deleteMany', { deletedCount: 0 }),
      updateMany: method(model, 'updateMany', { modifiedCount: 0 }),
    }),
  };
  // Safe: the walker asks a connection for its models, and a model for these four methods.
  return { connection: connection as unknown as Connection, calls, sessions };
};

const writesOf = (calls: Call[]): Call[] =>
  calls.filter(([, method]) => method === 'deleteMany' || method === 'updateMany');

describe('applyDeleteRules', () => {
  it('removes the record by its id first, then each row below by the link that names its parent', async () => {
    const { connection, calls } = fakeConnection({
      'Tour.find': [{ _id: 'tour' }],
      'Tour.deleteMany': { deletedCount: 1 },
      'TourDate.find': [{ _id: 'date' }],
    });

    const removed = await applyDeleteRules(
      connection,
      'tour',
      { title: 'Spring' },
      { session: SESSION, onRestrict: 'refuse' }
    );

    expect({ removed, writes: writesOf(calls) }).toEqual({
      removed: 1,
      writes: [
        ['Tour', 'deleteMany', { _id: { $in: ['tour'] } }],
        ['TourDate', 'deleteMany', { tourId: { $in: ['tour'] } }],
        ['TourDateHeadliner', 'deleteMany', { tourDateId: { $in: ['date'] } }],
        ['TourDateImage', 'deleteMany', { tourDateId: { $in: ['date'] } }],
        ['TourImage', 'deleteMany', { tourId: { $in: ['tour'] } }],
      ],
    });
  });

  it('reads every rule before its first write', async () => {
    const { connection, calls } = fakeConnection({
      'Tour.find': [{ _id: 'tour' }],
      'TourDate.find': [{ _id: 'date' }],
    });

    await applyDeleteRules(connection, 'tour', {}, { session: null, onRestrict: 'refuse' });

    const methods = calls.map(([, method]) => method);
    expect(methods.lastIndexOf('find')).toBeLessThan(methods.indexOf('deleteMany'));
  });

  it.each([[SESSION], [null]])(
    'hands the session it was given to every query: %o',
    async (session) => {
      const { connection, calls, sessions } = fakeConnection({
        'Release.find': [{ _id: 'release' }],
      });

      await applyDeleteRules(connection, 'release', {}, { session, onRestrict: 'refuse' });

      expect(sessions).toEqual(calls.map(() => session));
    }
  );

  it('clears the link of a row a set null rule keeps', async () => {
    const { connection, calls } = fakeConnection({ 'Release.find': [{ _id: 'release' }] });

    await applyDeleteRules(connection, 'release', {}, { session: null, onRestrict: 'refuse' });

    expect(writesOf(calls)).toContainEqual([
      'Image',
      'updateMany',
      { releaseId: { $in: ['release'] } },
      { $set: { releaseId: null } },
    ]);
  });

  it('refuses with the rule a row still stands on, having written nothing', async () => {
    const { connection, calls } = fakeConnection({
      'Venue.find': [{ _id: 'venue' }],
      'TourDate.exists': { _id: 'date' },
    });

    const refusal: unknown = await applyDeleteRules(
      connection,
      'venue',
      {},
      { session: null, onRestrict: 'refuse' }
    ).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(DeleteRefusedError);
    expect({ refusal, writes: writesOf(calls) }).toEqual({
      refusal: expect.objectContaining({
        name: 'DeleteRefusedError',
        message: 'Cannot remove venue: tourDate.venueId still points at it',
        rule: { parent: 'venue', child: 'tourDate', field: 'venueId', rule: 'restrict' },
      }),
      writes: [],
    });
  });

  it('takes the row that would refuse, and what points at it, when told to', async () => {
    const { connection, calls } = fakeConnection({
      'Venue.find': [{ _id: 'venue' }],
      'TourDate.find': [{ _id: 'date' }],
      'TourDate.exists': { _id: 'date' },
    });

    await applyDeleteRules(connection, 'venue', {}, { session: null, onRestrict: 'take' });

    expect({
      asked: calls.some(([, method]) => method === 'exists'),
      writes: writesOf(calls),
    }).toEqual({
      asked: false,
      writes: [
        ['Venue', 'deleteMany', { _id: { $in: ['venue'] } }],
        ['TourDate', 'deleteMany', { venueId: { $in: ['venue'] } }],
        ['TourDateHeadliner', 'deleteMany', { tourDateId: { $in: ['date'] } }],
        ['TourDateImage', 'deleteMany', { tourDateId: { $in: ['date'] } }],
      ],
    });
  });

  it('answers 0 and writes nothing when no record matches', async () => {
    const { connection, calls } = fakeConnection({});

    const removed = await applyDeleteRules(
      connection,
      'tour',
      { title: 'None' },
      { session: null, onRestrict: 'refuse' }
    );

    expect({ removed, calls }).toEqual({
      removed: 0,
      calls: [['Tour', 'find', { title: 'None' }, { _id: 1 }]],
    });
  });
});
