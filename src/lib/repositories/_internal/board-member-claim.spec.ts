/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { claimMemberRow, claimWritingMember } from './board-member-claim';
import { isPresent } from './filter-kit';

import type { ClientSession } from 'mongoose';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const USER_ID = 'a'.repeat(24);
const NOW = new Date('2026-12-23T12:00:00.000Z');
// Safe: the fake models only hand the session on to the queries they answer.
const session = FAKE_SESSION as unknown as ClientSession;

const members = fakeModel();

/** The claim: the row's stamp, moved on every time, as `claimRow` writes it. */
const claimAt = (now: unknown): unknown[] => [
  { userId: USER_ID },
  [{ $set: { updatedAt: { $max: [now, { $add: ['$updatedAt', 1] }] } } }],
  { timestamps: false, updatePipeline: true },
];

beforeEach(() => {
  useFakeModels({ boardMember: members });
  members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  members.countDocuments.mockImplementation(() => fakeQuery(0));
});

describe('claimMemberRow', () => {
  it('writes the row a member has, in the transaction, and makes none', async () => {
    const claiming = fakeQuery({ matchedCount: 1 });
    members.updateOne.mockReturnValueOnce(claiming);

    await claimMemberRow(USER_ID, NOW, session);

    expect(members.updateOne.mock.calls).toEqual([claimAt(NOW)]);
    expect(claiming.chain).toEqual([['session', FAKE_SESSION]]);
  });

  it('makes the row of a member who has none, so two who make it collide', async () => {
    const making = fakeQuery({ upsertedCount: 1 });
    members.updateOne
      .mockReturnValueOnce(fakeQuery({ matchedCount: 0 }))
      .mockReturnValueOnce(making);

    await claimMemberRow(USER_ID, NOW, session);

    expect(members.updateOne.mock.calls).toEqual([
      claimAt(NOW),
      // Mongoose would write its own `updatedAt` over the one given.
      [
        { userId: USER_ID },
        { $set: { updatedAt: NOW } },
        { upsert: true, timestamps: { updatedAt: false } },
      ],
    ]);
    expect(making.chain).toEqual([['session', FAKE_SESSION]]);
  });
});

describe('claimWritingMember', () => {
  it('claims the row, then reads in the transaction whether it says removed', async () => {
    const reading = fakeQuery(0);
    members.countDocuments.mockReturnValueOnce(reading);

    await expect(claimWritingMember(USER_ID, session)).resolves.toBeUndefined();

    expect(members.updateOne.mock.calls).toEqual([claimAt(expect.any(Date))]);
    expect(members.countDocuments.mock.calls).toEqual([
      [{ userId: USER_ID, ...isPresent('removedAt') }],
    ]);
    expect(reading.chain).toEqual([['session', FAKE_SESSION]]);
    expect(members.updateOne.mock.invocationCallOrder[0]).toBeLessThan(
      members.countDocuments.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('refuses a removed member in the words the board tells them, with no cause', async () => {
    members.countDocuments.mockReturnValueOnce(fakeQuery(1));

    const refusing = claimWritingMember(USER_ID, session);

    await expect(refusing).rejects.toMatchObject({ name: 'DataError', cause: undefined });
    await expect(boardFailureOf(refusing)).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'You were removed from the message board. You can still read it.',
    });
  });

  it('lets a member write whose row was only just made', async () => {
    members.updateOne
      .mockReturnValueOnce(fakeQuery({ matchedCount: 0 }))
      .mockReturnValueOnce(fakeQuery({ upsertedCount: 1 }));

    await expect(claimWritingMember(USER_ID, session)).resolves.toBeUndefined();
    expect(members.updateOne).toHaveBeenCalledTimes(2);
  });
});
