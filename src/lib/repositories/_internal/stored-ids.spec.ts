/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { storedIdOf } from './stored-ids';

describe('storedIdOf', () => {
  it('reads a 24-digit hex id as the ObjectId it is stored as', () => {
    const id = storedIdOf('releaseId', '64B000000000000000000001');

    expect([id instanceof Types.ObjectId, id.toHexString()]).toEqual([
      true,
      '64b000000000000000000001',
    ]);
  });

  it.each(['', 'release-abc1', '64b00000000000000000000', '64b00000000000000000000g'])(
    'refuses %j as a malformed value at the field, as Prisma’s P2023 did',
    (text) => {
      expect(() => storedIdOf('releaseId', text)).toThrow(
        expect.objectContaining({
          name: 'DataError',
          code: 'VALIDATION',
          message: 'Malformed value at releaseId',
        })
      );
    }
  );
});
