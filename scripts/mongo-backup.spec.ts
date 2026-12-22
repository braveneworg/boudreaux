/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { showUsage } from './mongo-backup';

describe('mongo-backup', () => {
  const mockConsoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});

  describe('showUsage', () => {
    it('should display usage information', () => {
      showUsage();

      expect(mockConsoleInfo).toHaveBeenCalledWith('MongoDB Backup and Restore Script');
      expect(mockConsoleInfo).toHaveBeenCalledWith(expect.stringContaining('pnpm run mongo:dump'));
      expect(mockConsoleInfo).toHaveBeenCalledWith(
        expect.stringContaining('pnpm run mongo:restore')
      );
    });

    it('should show examples', () => {
      showUsage();

      expect(mockConsoleInfo).toHaveBeenCalledWith('Examples:');
      expect(mockConsoleInfo).toHaveBeenCalledWith('  pnpm run mongo:dump');
      expect(mockConsoleInfo).toHaveBeenCalledWith(
        '  pnpm run mongo:dump backups/my-backup.archive'
      );
      expect(mockConsoleInfo).toHaveBeenCalledWith(
        '  pnpm run mongo:restore backups/my-backup.archive'
      );
    });
  });
});
