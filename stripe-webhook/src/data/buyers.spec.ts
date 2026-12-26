/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { Types } from 'mongoose';

import { emailOfUser, findOrCreateBuyer } from './buyers.js';
import { dataModel } from '../lib/database.js';

vi.mock('../lib/database.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  dataModel: vi.fn(),
}));
vi.mock('../lib/secrets.js', () => ({ getSecrets: vi.fn() }));

const EMAIL = 'guest@example.com';
const STORED_ID = '64b7f0c2a1b2c3d4e5f60718';
const duplicate = Object.assign(new Error('E11000'), { code: 11000 });

const findOne = vi.fn();
const create = vi.fn();

/** Answer the next search with this document. */
const finding = (document: object | null): void => {
  findOne.mockReturnValueOnce({ lean: async () => document });
};

beforeEach(() => {
  // Safe: only these methods are called.
  vi.mocked(dataModel).mockResolvedValue({ findOne, create } as unknown as Awaited<
    ReturnType<typeof dataModel>
  >);
});

describe('findOrCreateBuyer', () => {
  it('makes a guest with a proved email and a username', async () => {
    finding(null);
    create.mockResolvedValueOnce({ _id: 'new' });

    expect(await findOrCreateBuyer(EMAIL)).toBe('new');
    expect(create).toHaveBeenCalledWith({
      email: EMAIL,
      emailVerified: true,
      username: expect.stringMatching(/\w+/),
    });
  });

  it('answers the user who is already there', async () => {
    finding({ _id: 'known' });

    expect(await findOrCreateBuyer(EMAIL)).toBe('known');
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['found', (id: Types.ObjectId): void => finding({ _id: id })],
    [
      'made',
      (id: Types.ObjectId): void => {
        finding(null);
        create.mockResolvedValueOnce({ _id: id });
      },
    ],
  ])('answers the id of a user %s as text, as MongoDB stores an ObjectId', async (_name, store) => {
    store(new Types.ObjectId(STORED_ID));

    expect(await findOrCreateBuyer(EMAIL)).toBe(STORED_ID);
  });

  it('answers the user another delivery made in between', async () => {
    finding(null);
    create.mockRejectedValueOnce(duplicate);
    finding({ _id: 'raced' });

    expect(await findOrCreateBuyer(EMAIL)).toBe('raced');
  });

  // Answering nobody would drop a purchase that was paid for.
  it('fails when only the username was taken, so Stripe sends the event again', async () => {
    finding(null);
    create.mockRejectedValueOnce(duplicate);
    finding(null);

    await expect(findOrCreateBuyer(EMAIL)).rejects.toBe(duplicate);
  });

  it('fails on any other error of the write', async () => {
    finding(null);
    create.mockRejectedValueOnce(new Error('connection lost'));

    await expect(findOrCreateBuyer(EMAIL)).rejects.toThrow('connection lost');
  });
});

describe('emailOfUser', () => {
  it.each([
    ['the stored email', { email: EMAIL }, EMAIL],
    ['nothing for a user who is gone', null, null],
  ])('answers %s', async (_name, stored, expected) => {
    finding(stored);

    expect(await emailOfUser('id')).toBe(expected);
  });
});
