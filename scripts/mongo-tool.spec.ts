/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { exitText, runMongoTool, startFailureOf } from './mongo-tool';
import { fakeToolRun, unstartableToolRun } from '../src/test-utils/fake-tool-run';

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));

vi.mock('../src/lib/system-utils', () => ({ spawn: spawnMock }));

const mockStderrWrite = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

const testUri = 'mongodb://user:secret%2Fpass@localhost:27017/testdb';

const shown = (): string => mockStderrWrite.mock.calls.map(([chunk]) => String(chunk)).join('');

describe('runMongoTool', () => {
  it('should run the tool with no shell, the URI as its own argument', async () => {
    spawnMock.mockImplementationOnce(() => fakeToolRun([]));

    await runMongoTool('mongodump', testUri, ['--archive=a.archive', '--gzip']);

    expect(spawnMock).toHaveBeenCalledWith(
      'mongodump',
      [`--uri=${testUri}`, '--archive=a.archive', '--gzip'],
      { stdio: ['inherit', 'inherit', 'pipe'] }
    );
  });

  it('should show the log a line at a time as it comes', async () => {
    spawnMock.mockImplementationOnce(() => fakeToolRun(['one\ntw', 'o\n']));

    await runMongoTool('mongodump', testUri, []);

    expect(mockStderrWrite.mock.calls.map(([chunk]) => String(chunk))).toEqual(['one\n', 'two\n']);
  });

  it('should show a last line that has no line break', async () => {
    spawnMock.mockImplementationOnce(() => fakeToolRun(['done\n', 'trailing']));

    await runMongoTool('mongodump', testUri, []);

    expect(mockStderrWrite).toHaveBeenLastCalledWith('trailing');
  });

  // The tools print the whole URI when they cannot connect.
  it('should hide the password, split across pieces, as the URI spells it', async () => {
    const line = `failed to connect to ${testUri}\n`;
    spawnMock.mockImplementationOnce(() => fakeToolRun([line.slice(0, 30), line.slice(30)], 1));

    await runMongoTool('mongodump', testUri, []);

    expect(shown()).toBe('failed to connect to mongodb://user:***@localhost:27017/testdb\n');
  });

  it('should hide the password as the tool may decode it', async () => {
    spawnMock.mockImplementationOnce(() => fakeToolRun(['auth as user with secret/pass\n'], 1));

    await runMongoTool('mongodump', testUri, []);

    expect(shown()).toBe('auth as user with ***\n');
  });

  it('should leave the log as it is for a URI with no password', async () => {
    spawnMock.mockImplementationOnce(() => fakeToolRun(['connected to mongodb://localhost\n']));

    await runMongoTool('mongodump', 'mongodb://localhost:27017/testdb', []);

    expect(shown()).toBe('connected to mongodb://localhost\n');
  });

  it('should resolve with the exit code and the log’s last 4 KiB, password hidden', async () => {
    const long = `${'x'.repeat(5000)}\n`;
    spawnMock.mockImplementationOnce(() => fakeToolRun([long, 'user:secret%2Fpass end\n'], 3));

    const run = await runMongoTool('mongodump', testUri, []);

    expect(run.code).toBe(3);
    expect(run.logTail).toHaveLength(4096);
    expect(run.logTail).toMatch(/user:\*\*\* end\n$/);
  });

  // decodeURIComponent throws on a stray %, which URL accepts as written.
  it('should hide a password that is not valid percent-encoding, the tool still run once', async () => {
    spawnMock.mockImplementationOnce(() => fakeToolRun(['auth with 50%off\n']));

    const run = await runMongoTool('mongodump', 'mongodb://user:50%off@localhost:27017/db', []);

    expect(run.code).toBe(0);
    expect(shown()).toBe('auth with ***\n');
    expect(spawnMock).toHaveBeenCalledOnce();
  });

  it('should resolve with the signal that stopped the tool', async () => {
    spawnMock.mockImplementationOnce(() => fakeToolRun([], null, 'SIGTERM'));

    const run = await runMongoTool('mongodump', testUri, []);

    expect(run).toEqual({ code: null, signal: 'SIGTERM', logTail: '' });
  });

  it('should reject when the tool cannot be started', async () => {
    spawnMock.mockImplementationOnce(() => unstartableToolRun('spawn mongodump ENOENT'));

    await expect(runMongoTool('mongodump', testUri, [])).rejects.toThrow('spawn mongodump ENOENT');
  });
});

describe('exitText', () => {
  it('should give the exit code', () => {
    expect(exitText({ code: 1, signal: null, logTail: '' })).toBe('exited with code 1');
  });

  it('should give the signal that stopped the tool', () => {
    expect(exitText({ code: null, signal: 'SIGTERM', logTail: '' })).toBe('was stopped by SIGTERM');
  });
});

describe('startFailureOf', () => {
  it('should give an error’s message', () => {
    expect(startFailureOf(new Error('spawn mongodump ENOENT'))).toBe('spawn mongodump ENOENT');
  });

  it('should give anything else as text', () => {
    expect(startFailureOf('no tool')).toBe('no tool');
  });
});
