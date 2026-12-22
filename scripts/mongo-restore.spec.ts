/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { restoreDatabase } from './mongo-restore';

const { execSyncMock, existsSyncMock } = vi.hoisted(() => ({
  execSyncMock: vi.fn(),
  existsSyncMock: vi.fn(),
}));

vi.mock('../src/lib/system-utils', () => ({
  execSync: execSyncMock,
  existsSync: existsSyncMock,
}));

const mockConsoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
const mockConsoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
const mockProcessExit = vi
  .spyOn(process, 'exit')
  .mockImplementation((code: number | string | null | undefined) => {
    throw new Error(`Process exited with code ${code}`);
  }) as unknown as typeof process.exit;

describe('restoreDatabase', () => {
  const testUri = 'mongodb://user:pass@localhost:27017/testdb';
  const backupFile = 'backup.archive';

  beforeEach(() => {
    existsSyncMock.mockReturnValue(true);
    execSyncMock.mockReturnValue(Buffer.from(''));
  });

  it('should restore from backup file', () => {
    restoreDatabase(backupFile, testUri);

    expect(execSyncMock).toHaveBeenCalledWith(
      expect.stringContaining('mongorestore'),
      expect.any(Object)
    );
    expect(mockConsoleInfo).toHaveBeenCalledWith(
      '⚠️  WARNING: This will restore the database and may overwrite existing data!'
    );
    expect(mockConsoleInfo).toHaveBeenCalledWith('Database: testdb');
  });

  it('should exit if backup file does not exist', () => {
    existsSyncMock.mockReturnValue(false);

    expect(() => restoreDatabase('nonexistent.archive', testUri)).toThrow(
      'Process exited with code 1'
    );

    expect(mockConsoleError).toHaveBeenCalledWith(expect.stringContaining('Backup file not found'));
    expect(mockProcessExit).toHaveBeenCalledWith(1);
  });

  it('should use --gzip and --drop flags in mongorestore command', () => {
    restoreDatabase(backupFile, testUri);

    const call = execSyncMock.mock.calls[0][0] as string;
    expect(call).toContain('--gzip');
    expect(call).toContain('--drop');
  });

  it('should handle mongorestore failure', () => {
    execSyncMock.mockImplementation(() => {
      throw new Error('mongorestore command failed');
    });

    expect(() => restoreDatabase(backupFile, testUri)).toThrow('Process exited with code 1');

    expect(mockConsoleError).toHaveBeenCalledWith('❌ Restore failed!');
    expect(mockProcessExit).toHaveBeenCalledWith(1);
  });

  it('should include database URI in mongorestore command', () => {
    restoreDatabase(backupFile, testUri);

    expect(execSyncMock).toHaveBeenCalledWith(
      expect.stringContaining(`--uri="${testUri}"`),
      expect.any(Object)
    );
  });

  it('should show success message after restore', () => {
    restoreDatabase(backupFile, testUri);

    expect(mockConsoleInfo).toHaveBeenCalledWith('✅ Restore completed successfully!');
    expect(mockConsoleInfo).toHaveBeenCalledWith(expect.stringContaining('Database restored from'));
  });
});
