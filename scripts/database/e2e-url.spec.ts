/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { requireE2eDatabaseUrl } from './e2e-url';

const DOCKER_URL = 'mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0';

describe('requireE2eDatabaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('answers the Docker database when none is named', () => {
    vi.stubEnv('E2E_DATABASE_URL', undefined);

    expect(requireE2eDatabaseUrl()).toBe(DOCKER_URL);
  });

  it('answers another database on the Docker Mongo', () => {
    vi.stubEnv('E2E_DATABASE_URL', 'mongodb://localhost:27018/another?replicaSet=rs0');

    expect(requireE2eDatabaseUrl()).toBe('mongodb://localhost:27018/another?replicaSet=rs0');
  });

  it('never reads DATABASE_URL', () => {
    vi.stubEnv('E2E_DATABASE_URL', '');
    vi.stubEnv('DATABASE_URL', 'mongodb://live.example.com/boudreaux');

    expect(requireE2eDatabaseUrl()).toBe(DOCKER_URL);
  });

  it.each([
    'mongodb://live.example.com/boudreaux',
    'mongodb://live.example.com/localhost:27018',
    'mongodb://localhost:27017/boudreaux',
    'localhost:27018',
  ])('refuses %s', (url) => {
    expect(() => requireE2eDatabaseUrl(url)).toThrow('Refusing to run');
  });
});
