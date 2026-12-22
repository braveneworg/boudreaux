/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { resolve } from 'path';

import { dumpDatabase } from './mongo-dump';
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
  const mockProcessExit = vi
    .spyOn(process, 'exit')
    .mockImplementation((code?: number | string | null): never => {
      throw new Error(`Process exited with code ${code}`);
    });
  describe('dumpDatabase', () => {
    const testUri = 'mongodb://user:secret-pass@localhost:27017/testdb';
    const dumpFails = (): Promise<void> =>
      expect(dumpDatabase(testUri, 'backup.archive')).rejects.toThrow('Process exited with code 1');
    const failedToConnect = `Failed: can't create session: failed to connect to ${testUri}\n`;

    beforeEach(() => {
      existsSyncMock.mockReturnValue(true);
      readdirSyncMock.mockReturnValue([]);
      vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    });

    it('should run mongodump to a gzip archive with no shell, the URI as its own argument', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun(['done\n']));

      await dumpDatabase(testUri, 'backup.archive');

      expect(spawnMock).toHaveBeenCalledWith(
        'mongodump',
        [`--uri=${testUri}`, `--archive=${resolve('backup.archive')}`, '--gzip'],
        { stdio: ['inherit', 'inherit', 'pipe'] }
      );
    });

    it('should name the database it dumps', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([]));

      await dumpDatabase(testUri, 'backup.archive');

      expect(mockConsoleInfo).toHaveBeenCalledWith('Database: testdb');
    });

    describe('with no file named', () => {
      const NOW = new Date('2026-02-07T10:00:00.000Z');

      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('should write a timestamped archive in backups', async () => {
        spawnMock.mockImplementationOnce(() => fakeToolRun([]));

        await dumpDatabase(testUri);

        expect(mockConsoleInfo).toHaveBeenCalledWith(
          `Output file: ${resolve('backups/2026-02-07T10-00-00-mongo-backup.archive')}`
        );
      });
    });

    it('should create backup directory if it does not exist', async () => {
      existsSyncMock.mockReturnValueOnce(false);
      spawnMock.mockImplementationOnce(() => fakeToolRun([]));

      await dumpDatabase(testUri, 'backups/new-dir/backup.archive');

      expect(mkdirSyncMock).toHaveBeenCalledWith(expect.stringContaining('new-dir'), {
        recursive: true,
      });
    });

    it('should report a good backup', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([]));

      await dumpDatabase(testUri, 'backups/backup.archive');

      expect(mockConsoleInfo).toHaveBeenCalledWith('✅ Backup completed successfully!');
    });

    it('should clean up old backups in the archive’s folder after a good backup', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([]));

      await dumpDatabase(testUri, 'backups/backup.archive');

      expect(readdirSyncMock).toHaveBeenCalledWith(resolve('backups'));
    });

    it('should fail with mongodump’s exit code', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([failedToConnect], 1));

      await dumpFails();

      expect(mockConsoleError).toHaveBeenCalledWith(
        '❌ Backup failed: mongodump exited with code 1.'
      );
    });

    it('should fail when a signal stopped mongodump', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([], null, 'SIGTERM'));

      await dumpFails();

      expect(mockConsoleError).toHaveBeenCalledWith(
        '❌ Backup failed: mongodump was stopped by SIGTERM.'
      );
    });

    // mongodump's own log prints the whole URI when it cannot connect.
    it('should print the password nowhere when it fails', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([failedToConnect], 1));

      await dumpFails();

      const printed = JSON.stringify([
        mockConsoleError.mock.calls,
        mockConsoleInfo.mock.calls,
        vi.mocked(process.stderr.write).mock.calls.map(([chunk]) => String(chunk)),
      ]);
      expect(printed).not.toContain('secret-pass');
    });

    it('should keep old backups when it fails', async () => {
      spawnMock.mockImplementationOnce(() => fakeToolRun([failedToConnect], 1));

      await dumpFails();

      expect(readdirSyncMock).not.toHaveBeenCalled();
    });

    it('should fail when mongodump cannot be started', async () => {
      spawnMock.mockImplementationOnce(() => unstartableToolRun('spawn mongodump ENOENT'));

      await dumpFails();

      expect(mockConsoleError).toHaveBeenCalledWith(
        '❌ Backup failed: mongodump could not be started (spawn mongodump ENOENT).'
      );
    });

    it('should say how to install the tools when mongodump cannot be started', async () => {
      spawnMock.mockImplementationOnce(() => unstartableToolRun('spawn mongodump ENOENT'));

      await dumpFails();

      expect(mockConsoleError).toHaveBeenCalledWith(
        'Make sure MongoDB Database Tools are installed:'
      );
      expect(mockProcessExit).toHaveBeenCalledWith(1);
    });
  });
});
