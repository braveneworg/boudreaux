/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { prisma } from '@/lib/prisma';
import type { SmsBlastRecord } from '@/lib/types/domain';

import { SmsBlastRepository } from './sms-blast-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    smsBlast: {
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

const mockCreate = vi.mocked(prisma.smsBlast.create);
const mockFindMany = vi.mocked(prisma.smsBlast.findMany);

const mockBlast: SmsBlastRecord = {
  id: 'blast-1',
  message: 'Test announcement to all subscribers',
  sentById: 'user-1',
  sentByEmail: 'admin@example.com',
  recipientCount: 10,
  sentCount: 9,
  failedCount: 1,
  createdAt: new Date('2026-07-01T00:00:00.000Z'),
};

const mockCreateData = {
  message: 'Test announcement to all subscribers',
  sentById: 'user-1',
  sentByEmail: 'admin@example.com',
  recipientCount: 10,
  sentCount: 9,
  failedCount: 1,
};

describe('SmsBlastRepository', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockFindMany.mockReset();
  });

  describe('create', () => {
    it('passes create data through and returns the created row', async () => {
      mockCreate.mockResolvedValue(mockBlast);

      const result = await SmsBlastRepository.create(mockCreateData);

      expect(result).toEqual(mockBlast);
      expect(mockCreate).toHaveBeenCalledWith({ data: mockCreateData });
    });
  });

  describe('findRecent', () => {
    it('returns blasts ordered by createdAt descending with the given take', async () => {
      mockFindMany.mockResolvedValue([mockBlast]);

      const result = await SmsBlastRepository.findRecent(5);

      expect(result).toEqual([mockBlast]);
      expect(mockFindMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
        take: 5,
      });
    });

    it('forwards different take values', async () => {
      mockFindMany.mockResolvedValue([]);

      await SmsBlastRepository.findRecent(20);

      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 20 }));
    });
  });

  describe('countSince', () => {
    const SINCE = new Date('2026-12-01T00:00:00.000Z');

    it('counts the blasts sent after a moment', async () => {
      vi.mocked(prisma.smsBlast.count).mockResolvedValueOnce(2);

      await expect(SmsBlastRepository.countSince(SINCE)).resolves.toBe(2);
      expect(vi.mocked(prisma.smsBlast.count).mock.calls).toEqual([
        [{ where: { createdAt: { gt: SINCE } } }],
      ]);
    });

    it('counts every blast when there is no moment to count from', async () => {
      vi.mocked(prisma.smsBlast.count).mockResolvedValueOnce(7);

      await expect(SmsBlastRepository.countSince(null)).resolves.toBe(7);
      expect(vi.mocked(prisma.smsBlast.count).mock.calls).toEqual([[{ where: {} }]]);
    });
  });
});
