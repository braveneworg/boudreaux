/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { join, resolve } from 'path';

import { cleanupOldBackups, dumpDatabase } from './mongo-dump';
import { fakeToolRun, unstartableToolRun } from '../src/test-utils/fake-tool-run';

const { existsSyncMock, mkdirSyncMock, readdirSyncMock, statSyncMock, unlinkSyncMock, spawnMock } =
  vi.hoisted(() => ({
    existsSyncMock: vi.fn(),
    mkdirSyncMock: vi.fn(),
    readdirSyncMock: vi.fn(),
    statSyncMock: vi.fn(),
    unlinkSyncMock: vi.fn(),
    spawnMock: vi.fn(),
  }));

vi.mock('../src/lib/system-utils', () => ({
  existsSync: existsSyncMock,
  mkdirSync: mkdirSyncMock,
  readdirSync: readdirSyncMock,
  statSync: statSyncMock,
  unlinkSync: unlinkSyncMock,
  spawn: spawnMock,
}));

describe('mongo-dump', () => {
  const mockConsoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
  const mockConsoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  const mockConsoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const mockProcessExit = vi
    .spyOn(process, 'exit')
    .mockImplementation((code?: number | string | null): never => {
      throw new Error(`Process exited with code ${code}`);
    });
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

  describe('dumpDatabase', () => {
    const testUri = 'mongodb://user:secret-pass@localhost:27017/testdb';
    const dumpFails = (): Promise<void> =>
      expect(dumpDatabase('backup.archive', testUri)).rejects.toThrow('Process exited with code 1');

    beforeEach(() => {
      existsSyncMock.mockReturnValue(true);
      readdirSyncMock.mockReturnValue([]);
      vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    });

    it('should run mongodump to a gzip archive with no shell, the URI as its own argument', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun(['done\n']));

      await dumpDatabase('backup.archive', testUri);

      expect(spawnMock).toHaveBeenCalledWith(
        'mongodump',
        [`--uri=${testUri}`, `--archive=${resolve('backup.archive')}`, '--gzip'],
        { stdio: ['inherit', 'inherit', 'pipe'] }
      );
      expect(mockConsoleInfo).toHaveBeenCalledWith('Database: testdb');
    });

    it('should create backup with default filename', async () => {
      const now = new Date();
      vi.setSystemTime(now);
      spawnMock.mockImplementationOnce(() => fakeToolRun([]));

      await dumpDatabase(undefined, testUri);

      const expectedTimestamp = now.toISOString().replace(/:/g, '-').replace(/\..+/, '');
      expect(mockConsoleInfo).toHaveBeenCalledWith(
        `Output file: ${resolve(`backups/${expectedTimestamp}-mongo-backup.archive`)}`
      );
      vi.useRealTimers();
    });

    it('should create backup directory if it does not exist', async () => {
      existsSyncMock.mockReturnValueOnce(false);
      spawnMock.mockImplementationOnce(() => fakeToolRun([]));

      await dumpDatabase('backups/new-dir/backup.archive', testUri);

      expect(mkdirSyncMock).toHaveBeenCalledWith(expect.stringContaining('new-dir'), {
        recursive: true,
      });
    });

    it('should report the backup and clean up old backups in the archive’s folder', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([]));

      await dumpDatabase('backups/backup.archive', testUri);

      expect(mockConsoleInfo).toHaveBeenCalledWith('✅ Backup completed successfully!');
      expect(readdirSyncMock).toHaveBeenCalledWith(resolve('backups'));
    });

    it('should fail with mongodump’s exit code, never printing the URI, and keep old backups', async () => {
      spawnMock.mockImplementationOnce(() =>
        fakeToolRun([`Failed: can't create session: failed to connect to ${testUri}\n`], 1)
      );

      await dumpFails();

      expect(mockConsoleError).toHaveBeenCalledWith(
        '❌ Backup failed: mongodump exited with code 1.'
      );
      const printed = JSON.stringify([
        mockConsoleError.mock.calls,
        mockConsoleInfo.mock.calls,
        vi.mocked(process.stderr.write).mock.calls.map(([chunk]) => String(chunk)),
      ]);
      expect(printed).not.toContain('secret-pass');
      expect(readdirSyncMock).not.toHaveBeenCalled();
    });

    it('should fail when mongodump cannot be started', async () => {
      spawnMock.mockImplementationOnce(() => unstartableToolRun('spawn mongodump ENOENT'));

      await dumpFails();

      expect(mockConsoleError).toHaveBeenCalledWith(
        '❌ Backup failed: mongodump could not be started (spawn mongodump ENOENT).'
      );
      expect(mockConsoleError).toHaveBeenCalledWith(
        'Make sure MongoDB Database Tools are installed:'
      );
      expect(mockProcessExit).toHaveBeenCalledWith(1);
    });
  });
});
