/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { EventEmitter } from 'events';
import { resolve } from 'path';

import { restoreDatabase } from './mongo-restore';

const { existsSyncMock, spawnMock } = vi.hoisted(() => ({
  existsSyncMock: vi.fn(),
  spawnMock: vi.fn(),
}));

vi.mock('../src/lib/system-utils', () => ({
  existsSync: existsSyncMock,
  spawn: spawnMock,
}));

const mockConsoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
const mockConsoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
const mockStderrWrite = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
vi.spyOn(process, 'exit').mockImplementation((code?: number | string | null): never => {
  throw new Error(`Process exited with code ${code}`);
});

const testUri = 'mongodb://user:secret-pass@localhost:27017/testdb';
const backupFile = 'backup.archive';

const summary = (restored: number, failed: number): string =>
  `2026-12-22T08:48:09.360-0500\t${restored} document(s) restored successfully. ` +
  `${failed} document(s) failed to restore.\n`;

/** A mongorestore that writes its log to stderr in the given pieces, then exits with the code. */
const mongorestoreRun = (pieces: string[], code: number | null = 0): EventEmitter => {
  const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
  queueMicrotask(() => {
    pieces.forEach((piece) => child.stderr.emit('data', Buffer.from(piece)));
    child.emit('close', code);
  });
  return child;
};

const restoreFails = (): Promise<void> =>
  expect(restoreDatabase(backupFile, testUri)).rejects.toThrow('Process exited with code 1');

describe('restoreDatabase', () => {
  beforeEach(() => {
    existsSyncMock.mockReturnValue(true);
  });

  it('should run mongorestore on the archive with no shell, the URI as its own argument', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun([summary(474, 0)]));

    await restoreDatabase(backupFile, testUri);

    expect(spawnMock).toHaveBeenCalledWith(
      'mongorestore',
      [`--uri=${testUri}`, `--archive=${resolve(backupFile)}`, '--gzip', '--drop'],
      { stdio: ['inherit', 'inherit', 'pipe'] }
    );
    expect(mockConsoleInfo).toHaveBeenCalledWith('Database: testdb');
  });

  it('should show mongorestore’s log as it comes', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun(['progress\n', summary(474, 0)]));

    await restoreDatabase(backupFile, testUri);

    expect(mockStderrWrite.mock.calls.map(([chunk]) => String(chunk))).toEqual([
      'progress\n',
      summary(474, 0),
    ]);
  });

  // mongorestore's own log prints the whole URI when it cannot connect.
  it('should hide the URI’s password in mongorestore’s log, even split across pieces', async () => {
    const failure = `error connecting to host: failed to connect to ${testUri}\n`;
    spawnMock.mockImplementationOnce(() =>
      mongorestoreRun([failure.slice(0, 70), failure.slice(70)], 1)
    );

    await restoreFails();

    const shown = mockStderrWrite.mock.calls.map(([chunk]) => String(chunk)).join('');
    expect(shown).toBe(
      'error connecting to host: failed to connect to mongodb://user:***@localhost:27017/testdb\n'
    );
  });

  it('should show a last line that has no line break', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun([summary(474, 0), 'trailing']));

    await restoreDatabase(backupFile, testUri);

    expect(mockStderrWrite).toHaveBeenLastCalledWith('trailing');
  });

  it('should show success message, with the count, after restore', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun([summary(474, 0)]));

    await restoreDatabase(backupFile, testUri);

    expect(mockConsoleInfo).toHaveBeenCalledWith('✅ Restore completed: 474 documents restored.');
    expect(mockConsoleInfo).toHaveBeenCalledWith(expect.stringContaining('Database restored from'));
  });

  it('should read the count when the summary line arrives split', async () => {
    const line = summary(474, 0);
    spawnMock.mockImplementationOnce(() => mongorestoreRun([line.slice(0, 40), line.slice(40)]));

    await restoreDatabase(backupFile, testUri);

    expect(mockConsoleInfo).toHaveBeenCalledWith('✅ Restore completed: 474 documents restored.');
  });

  it('should exit if backup file does not exist', async () => {
    existsSyncMock.mockReturnValueOnce(false);

    await restoreFails();

    expect(mockConsoleError).toHaveBeenCalledWith(expect.stringContaining('Backup file not found'));
    expect(spawnMock).not.toHaveBeenCalled();
  });

  // An archive keeps its source database's name: restored under another
  // name, mongorestore restores nothing and still exits 0.
  it('should fail when mongorestore restored no documents, saying how to map the names', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun([summary(0, 0)]));

    await restoreFails();

    expect(mockConsoleError).toHaveBeenCalledWith(
      '❌ Restore failed: mongorestore restored no documents.'
    );
    expect(mockConsoleError).toHaveBeenCalledWith(
      expect.stringContaining(
        "a --uri that names no database, and --nsFrom='<source database>.*' --nsTo='testdb.*'"
      )
    );
    expect(mockConsoleInfo).not.toHaveBeenCalledWith(expect.stringContaining('Restore completed'));
  });

  it('should fail when the log names no count', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun(['no summary\n']));

    await restoreFails();

    expect(mockConsoleError).toHaveBeenCalledWith(
      '❌ Restore failed: mongorestore restored no documents.'
    );
  });

  it('should fail when documents failed to restore, giving both counts', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun([summary(470, 4)]));

    await restoreFails();

    expect(mockConsoleError).toHaveBeenCalledWith(
      '❌ Restore failed: 4 documents failed to restore (470 restored).'
    );
  });

  it('should fail with mongorestore’s exit code, never printing the URI', async () => {
    spawnMock.mockImplementationOnce(() => mongorestoreRun(['Failed: bad archive\n'], 1));

    await restoreFails();

    expect(mockConsoleError).toHaveBeenCalledWith(
      '❌ Restore failed: mongorestore exited with code 1.'
    );
    expect(JSON.stringify(mockConsoleError.mock.calls)).not.toContain('secret-pass');
  });

  it('should fail when mongorestore cannot be started', async () => {
    spawnMock.mockImplementationOnce(() => {
      const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
      queueMicrotask(() => child.emit('error', new Error('spawn mongorestore ENOENT')));
      return child;
    });

    await restoreFails();

    expect(mockConsoleError).toHaveBeenCalledWith(
      '❌ Restore failed: mongorestore could not be started (spawn mongorestore ENOENT).'
    );
    expect(mockConsoleError).toHaveBeenCalledWith(
      'Make sure MongoDB Database Tools are installed:'
    );
  });
});
