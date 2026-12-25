/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NO_SERVER, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { VisitorIdentityRepository } from './visitor-identity-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const HASH = 'a'.repeat(64);
const FIRST_SEEN = new Date('2026-01-01T00:00:00Z');

const identities = fakeModel();

const storedVisitor = (overrides: object = {}): { _id: string } => ({
  _id: 'b'.repeat(24),
  ...{ visitorId: 'visitor-abc', fingerprintHash: HASH },
  ...{ firstSeenAt: FIRST_SEEN, lastSeenAt: FIRST_SEEN },
  ...{ createdAt: FIRST_SEEN, updatedAt: FIRST_SEEN },
  ...overrides,
});

const rowOf = ({ _id, ...fields }: { _id: string }): object => ({ id: _id, ...fields });

describe('VisitorIdentityRepository', () => {
  const repo = VisitorIdentityRepository;

  beforeEach(() => {
    useFakeModels({ visitorIdentity: identities });
  });

  describe('findByVisitorId', () => {
    it('returns the row when one exists', async () => {
      const stored = storedVisitor();
      const reading = fakeQuery(stored);
      identities.findOne.mockReturnValueOnce(reading);

      expect(await repo.findByVisitorId('visitor-abc')).toEqual(rowOf(stored));
      expect(identities.findOne.mock.calls).toEqual([[{ visitorId: 'visitor-abc' }]]);
      expect(reading.chain).toEqual([['lean']]);
    });

    it('returns null when no row exists', async () => {
      identities.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await repo.findByVisitorId('visitor-missing')).toBeNull();
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      identities.findOne.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(repo.findByVisitorId('visitor-abc')).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('findByFingerprintHash', () => {
    it('returns the most recently seen row matching the hash', async () => {
      const stored = storedVisitor();
      const reading = fakeQuery(stored);
      identities.findOne.mockReturnValueOnce(reading);

      expect(await repo.findByFingerprintHash(HASH)).toEqual(rowOf(stored));
      expect(identities.findOne.mock.calls).toEqual([[{ fingerprintHash: HASH }]]);
      expect(reading.chain).toEqual([['sort', { lastSeenAt: -1 }], ['lean']]);
    });

    it('returns null when no row matches', async () => {
      identities.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await repo.findByFingerprintHash('b'.repeat(64))).toBeNull();
    });
  });

  describe('upsert', () => {
    const now = new Date('2026-05-07T12:00:00Z');

    it('creates a new row with firstSeenAt = lastSeenAt = now when none exists', async () => {
      const stored = storedVisitor({ firstSeenAt: now, lastSeenAt: now });
      const writing = fakeQuery(stored);
      identities.findOneAndUpdate.mockReturnValueOnce(writing);

      const result = await repo.upsert({ visitorId: 'visitor-abc', fingerprintHash: HASH }, now);

      expect(result).toEqual(rowOf(stored));
      expect(identities.findOneAndUpdate.mock.calls).toEqual([
        [
          { visitorId: 'visitor-abc' },
          { $set: { fingerprintHash: HASH, lastSeenAt: now }, $setOnInsert: { firstSeenAt: now } },
          { upsert: true, returnDocument: 'after' },
        ],
      ]);
      expect(writing.chain).toEqual([['orFail'], ['lean']]);
    });

    it('updates fingerprintHash and lastSeenAt without touching firstSeenAt on collision', async () => {
      const moved = { fingerprintHash: 'b'.repeat(64), lastSeenAt: now };
      identities.findOneAndUpdate.mockReturnValueOnce(fakeQuery(storedVisitor(moved)));

      const result = await repo.upsert(
        { visitorId: 'visitor-abc', fingerprintHash: moved.fingerprintHash },
        now
      );

      expect(result).toMatchObject({ ...moved, firstSeenAt: FIRST_SEEN });
      expect(identities.findOneAndUpdate.mock.calls[0]?.[1].$set).toEqual(moved);
    });

    it('defaults `now` to current time when not provided', async () => {
      identities.findOneAndUpdate.mockReturnValueOnce(fakeQuery(storedVisitor()));

      await repo.upsert({ visitorId: 'visitor-abc', fingerprintHash: HASH });

      expect(identities.findOneAndUpdate.mock.calls.map(([, update]) => update)).toEqual([
        {
          $set: { fingerprintHash: HASH, lastSeenAt: expect.any(Date) },
          $setOnInsert: { firstSeenAt: expect.any(Date) },
        },
      ]);
    });
  });
});
