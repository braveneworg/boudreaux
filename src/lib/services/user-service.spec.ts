/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { UserRepository } from '@/lib/repositories/user-repository';
import { DataError, type DataErrorCode } from '@/lib/types/domain/errors';

import { UserService } from './user-service';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: {
    findByEmail: vi.fn(),
    updateUsername: vi.fn(),
  },
}));

const dataError = (code: DataErrorCode): DataError => new DataError(code, 'forced');

describe('UserService', () => {
  describe('findByEmail', () => {
    it('delegates to UserRepository.findByEmail', async () => {
      const user = { id: 'u1', email: 'a@b.co' };
      vi.mocked(UserRepository.findByEmail).mockResolvedValue(user as never);

      await expect(UserService.findByEmail('a@b.co')).resolves.toBe(user);
      expect(UserRepository.findByEmail).toHaveBeenCalledWith('a@b.co');
    });
  });

  describe('updateUsername', () => {
    it('returns success when the update succeeds', async () => {
      vi.mocked(UserRepository.updateUsername).mockResolvedValue({} as never);
      await expect(UserService.updateUsername('u1', 'alice')).resolves.toEqual({
        success: true,
        duplicate: false,
      });
      expect(UserRepository.updateUsername).toHaveBeenCalledWith('u1', 'alice');
    });

    it('returns duplicate when the repository raises a DUPLICATE DataError', async () => {
      vi.mocked(UserRepository.updateUsername).mockRejectedValue(dataError('DUPLICATE'));
      await expect(UserService.updateUsername('u1', 'taken')).resolves.toEqual({
        success: false,
        duplicate: true,
      });
    });

    it('rethrows any other DataError', async () => {
      vi.mocked(UserRepository.updateUsername).mockRejectedValue(dataError('NOT_FOUND'));
      await expect(UserService.updateUsername('u1', 'x')).rejects.toBeInstanceOf(DataError);
    });

    it('rethrows generic errors', async () => {
      vi.mocked(UserRepository.updateUsername).mockRejectedValue(new Error('boom'));
      await expect(UserService.updateUsername('u1', 'x')).rejects.toThrow('boom');
    });
  });
});
