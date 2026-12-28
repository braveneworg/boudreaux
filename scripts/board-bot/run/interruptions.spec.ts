/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { hearInterruptions, type Interruptions } from './interruptions';

describe('hearInterruptions', () => {
  const said: string[] = [];
  let interruptions: Interruptions;

  beforeEach(() => {
    said.length = 0;
    interruptions = hearInterruptions((line) => said.push(line));
  });

  afterEach(() => interruptions.ignore());

  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
    'has the run stop on %s, and says so',
    (ending) => {
      process.emit(ending);

      expect(interruptions.signal.reason).toEqual(new Error('The run was interrupted'));
      expect(said).toEqual(['Stopping. The bots are signed out first: wait for it.']);
    }
  );

  it('goes on listening, so that a second Ctrl-C does not cut the cleaning up short', () => {
    process.emit('SIGINT');
    process.emit('SIGINT');

    expect(process.listenerCount('SIGINT')).toBeGreaterThan(0);
    expect(said).toHaveLength(2);
  });

  it('has the run stop on an error that nobody waited for', () => {
    const lost = new Error('socket hang up');

    process.emit('unhandledRejection', lost, Promise.resolve());

    expect(interruptions.signal.reason).toMatchObject({ cause: lost });
  });

  it('listens no longer once it is told so', () => {
    const before = process.listenerCount('SIGINT');

    interruptions.ignore();

    expect(process.listenerCount('SIGINT')).toBe(before - 1);
  });
});
