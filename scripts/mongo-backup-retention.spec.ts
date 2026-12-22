/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { join } from 'path';

import { cleanupOldBackups } from './mongo-backup-retention';

const { existsSyncMock, readdirSyncMock, statSyncMock, unlinkSyncMock } = vi.hoisted(() => ({
  existsSyncMock: vi.fn(),
  readdirSyncMock: vi.fn(),
  statSyncMock: vi.fn(),
  unlinkSyncMock: vi.fn(),
}));

vi.mock('../src/lib/system-utils', () => ({
  existsSync: existsSyncMock,
  readdirSync: readdirSyncMock,
  statSync: statSyncMock,
  unlinkSync: unlinkSyncMock,
}));

const mockConsoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
const mockConsoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('cleanupOldBackups', () => {
  beforeEach(() => {
    existsSyncMock.mockReturnValue(true);
  });

  it('should not delete files if count is less than keepCount', () => {
    readdirSyncMock.mockReturnValue(['file1.archive', 'file2.archive', 'file3.archive']);

    statSyncMock.mockImplementation((_path: string) => ({
      mtime: new Date(),
    }));

    cleanupOldBackups('/test/backups', 5);

    expect(unlinkSyncMock).not.toHaveBeenCalled();
  });

  it('should delete oldest files when count exceeds keepCount', () => {
    const files = [
      'file1.archive',
      'file2.archive',
      'file3.archive',
      'file4.archive',
      'file5.archive',
      'file6.archive',
      'file7.archive',
    ];

    readdirSyncMock.mockReturnValue(files);

    let counter = 0;
    statSyncMock.mockImplementation(() => ({
      mtime: new Date(2024, 0, ++counter),
    }));

    cleanupOldBackups('/test/backups', 5);

    expect(unlinkSyncMock).toHaveBeenCalledTimes(2);
    expect(mockConsoleInfo).toHaveBeenCalledWith('Cleaning up 2 old backup(s)...');
  });

  it('should only process .archive files', () => {
    readdirSyncMock.mockReturnValue(['file1.archive', 'file2.txt', 'file3.archive', 'README.md']);

    statSyncMock.mockReturnValue({
      mtime: new Date(),
    });

    cleanupOldBackups('/test/backups', 1);

    expect(unlinkSyncMock).toHaveBeenCalledTimes(1);
  });

  it('should handle non-existent directory gracefully', () => {
    existsSyncMock.mockReturnValue(false);

    cleanupOldBackups('/nonexistent', 5);

    expect(readdirSyncMock).not.toHaveBeenCalled();
    expect(unlinkSyncMock).not.toHaveBeenCalled();
  });

  it('should handle errors during cleanup', () => {
    readdirSyncMock.mockImplementation(() => {
      throw new Error('Permission denied');
    });

    cleanupOldBackups('/test/backups', 5);

    expect(mockConsoleWarn).toHaveBeenCalledWith(
      'Warning: Failed to clean up old backups:',
      'Permission denied'
    );
  });

  it('should sort files by modification time (newest first)', () => {
    const files = ['old.archive', 'new.archive', 'middle.archive'];

    readdirSyncMock.mockReturnValue(files);

    const dates = [
      new Date(2024, 0, 1), // old
      new Date(2024, 0, 3), // new
      new Date(2024, 0, 2), // middle
    ];

    let callCount = 0;
    statSyncMock.mockImplementation(() => ({
      mtime: dates[callCount++ % 3],
    }));

    cleanupOldBackups('/test/backups', 2);

    // Should delete the oldest file
    expect(unlinkSyncMock).toHaveBeenCalledTimes(1);
    expect(unlinkSyncMock).toHaveBeenCalledWith(join('/test/backups', 'old.archive'));
  });
});
