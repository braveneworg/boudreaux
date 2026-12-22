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

const RESTORED_474 =
  'restoring boudreaux.users from archive\n' +
  '474 document(s) restored successfully. 0 document(s) failed to restore.\n';
const RESTORED_NONE = '0 document(s) restored successfully. 0 document(s) failed to restore.\n';

describe('restoreDatabase', () => {
  const testUri = 'mongodb://user:pass@localhost:27017/testdb';
  const backupFile = 'backup.archive';

  beforeEach(() => {
    existsSyncMock.mockReturnValue(true);
    execSyncMock.mockReturnValue(RESTORED_474);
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

  it('should show success message, with the count, after restore', () => {
    restoreDatabase(backupFile, testUri);

    expect(mockConsoleInfo).toHaveBeenCalledWith('✅ Restore completed: 474 documents restored.');
    expect(mockConsoleInfo).toHaveBeenCalledWith(expect.stringContaining('Database restored from'));
  });

  it('captures mongorestore’s output, its log included, and prints it', () => {
    restoreDatabase(backupFile, testUri);

    expect(execSyncMock).toHaveBeenCalledWith(expect.stringMatching(/ 2>&1$/), {
      encoding: 'utf8',
      stdio: ['inherit', 'pipe', 'inherit'],
      env: expect.any(Object),
    });
    expect(mockConsoleInfo).toHaveBeenCalledWith(RESTORED_474.trimEnd());
  });

  // An archive keeps its source database's name: restored under another
  // name, mongorestore restores nothing and still exits 0.
  it('fails when mongorestore restored no documents', () => {
    execSyncMock.mockReturnValue(RESTORED_NONE);

    expect(() => restoreDatabase(backupFile, testUri)).toThrow('Process exited with code 1');

    expect(mockConsoleError).toHaveBeenCalledWith(
      '❌ Restore failed: mongorestore restored no documents.'
    );
    expect(mockConsoleError).toHaveBeenCalledWith(
      expect.stringContaining("--nsFrom='<source database>.*' --nsTo='testdb.*'")
    );
    expect(mockConsoleInfo).not.toHaveBeenCalledWith(expect.stringContaining('Restore completed'));
  });

  it('fails when the output names no count', () => {
    execSyncMock.mockReturnValue('');

    expect(() => restoreDatabase(backupFile, testUri)).toThrow('Process exited with code 1');

    expect(mockConsoleError).toHaveBeenCalledWith(
      '❌ Restore failed: mongorestore restored no documents.'
    );
  });

  it('prints mongorestore’s output when it fails', () => {
    execSyncMock.mockImplementation(() => {
      throw Object.assign(new Error('Command failed'), { stdout: 'Failed: bad archive\n' });
    });

    expect(() => restoreDatabase(backupFile, testUri)).toThrow('Process exited with code 1');

    expect(mockConsoleError).toHaveBeenCalledWith('Failed: bad archive');
  });
});
