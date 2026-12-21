/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { withDatabase } from './with-database';

describe('withDatabase', () => {
  const task = vi.fn();

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses to run without a URL', async () => {
    vi.stubEnv('DATABASE_URL', '');

    await expect(withDatabase(task)).rejects.toThrow('DATABASE_URL is not set');
  });

  // The driver would open a database called `test`, and a check of that one proves nothing.
  it.each([
    'mongodb://localhost:27018',
    'mongodb://localhost:27018/',
    'mongodb://localhost:27018/?replicaSet=rs0',
    'mongodb://one:27017,two:27017/?replicaSet=rs0',
    'mongodb+srv://cluster.example/?appName=x/y',
  ])('refuses %s, which names no database', async (url) => {
    vi.stubEnv('DATABASE_URL', url);

    await expect(withDatabase(task)).rejects.toThrow('DATABASE_URL names no database');
    expect(task).not.toHaveBeenCalled();
  });
});
