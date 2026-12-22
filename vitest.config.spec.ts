/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import config, { DB_CONTRACT_SPECS, SHELL_SCRIPT_SPECS } from './vitest.config';

interface ProjectShape {
  test?: {
    name?: string;
    include?: string[];
    exclude?: string[];
    pool?: string;
    globalSetup?: string[];
    setupFiles?: string[];
  };
}

const SHELL_PROJECT = 'shell-scripts';
const DB_PROJECT = 'db-contract';

/** Evaluate the config factory under the current (stubbed) environment. */
const resolveProjects = async (): Promise<ProjectShape[]> => {
  const resolved = await (typeof config === 'function'
    ? config({ command: 'serve', mode: 'test' })
    : config);
  const { projects = [] } = resolved.test ?? {};
  return projects as ProjectShape[];
};

const projectNames = (projects: ProjectShape[]): string[] =>
  projects.map(({ test }) => test?.name ?? '');

/** A spec's text, with that of each sibling module it imports (a harness that runs the script). */
const withLocalImports = (spec: string): string => {
  const text = readFileSync(spec, 'utf8');
  const siblings = [...text.matchAll(/from '\.\/([\w-]+)'/g)]
    .map(([, name]) => join(dirname(spec), `${name}.ts`))
    .filter((path) => existsSync(path));
  return [text, ...siblings.map((path) => readFileSync(path, 'utf8'))].join('\n');
};

describe('vitest.config — shell-script specs', () => {
  beforeEach(() => {
    vi.stubEnv('CI', '');
    vi.stubEnv('VITEST_SHELL_SPECS', '');
    vi.stubEnv('VITEST_DB_SPECS', '');
  });

  it.each(SHELL_SCRIPT_SPECS)('%s exists', (spec) => {
    expect(existsSync(spec)).toBe(true);
  });

  it.each(SHELL_SCRIPT_SPECS)('%s drives a shell script through a child process', (spec) => {
    expect(withLocalImports(spec)).toMatch(/spawnSync|execFileSync|execSync/);
  });

  it('leaves them out of every project in a plain local run', async () => {
    const projects = await resolveProjects();

    expect(projectNames(projects)).not.toContain(SHELL_PROJECT);
    for (const { test } of projects) {
      expect(test?.exclude).toEqual(expect.arrayContaining([...SHELL_SCRIPT_SPECS]));
    }
  });

  it('runs them under the shell-scripts project in CI', async () => {
    vi.stubEnv('CI', 'true');

    const projects = await resolveProjects();
    const shell = projects.find(({ test }) => test?.name === SHELL_PROJECT);

    expect(shell?.test?.include).toEqual([...SHELL_SCRIPT_SPECS]);
  });

  it('runs them locally on demand with VITEST_SHELL_SPECS=1', async () => {
    vi.stubEnv('VITEST_SHELL_SPECS', '1');

    const projects = await resolveProjects();

    expect(projectNames(projects)).toContain(SHELL_PROJECT);
  });
});

describe('vitest.config — db-contract specs', () => {
  beforeEach(() => {
    vi.stubEnv('CI', '');
    vi.stubEnv('VITEST_SHELL_SPECS', '');
    vi.stubEnv('VITEST_DB_SPECS', '');
  });

  it('leaves contract specs out of every project in a plain local run', async () => {
    const projects = await resolveProjects();

    expect(projectNames(projects)).not.toContain(DB_PROJECT);
    for (const { test } of projects) {
      expect(test?.exclude).toEqual(expect.arrayContaining([...DB_CONTRACT_SPECS]));
    }
  });

  it('leaves contract specs out in CI too — the unit shards have no database', async () => {
    vi.stubEnv('CI', 'true');

    const projects = await resolveProjects();

    expect(projectNames(projects)).not.toContain(DB_PROJECT);
  });

  it('runs them under the db-contract project only with VITEST_DB_SPECS=1', async () => {
    vi.stubEnv('VITEST_DB_SPECS', '1');

    const projects = await resolveProjects();
    const db = projects.find(({ test }) => test?.name === DB_PROJECT);

    expect(db?.test?.include).toEqual([...DB_CONTRACT_SPECS]);
  });

  it('counts a script’s contract spec as one, so it runs only against the database', () => {
    expect(DB_CONTRACT_SPECS).toEqual([
      'src/**/*.contract.spec.ts',
      'scripts/**/*.contract.spec.ts',
    ]);
  });

  it('runs the database specs in the forks pool with the database guard, not the unit mocks', async () => {
    vi.stubEnv('VITEST_DB_SPECS', '1');

    const projects = await resolveProjects();
    const db = projects.find(({ test }) => test?.name === DB_PROJECT);

    expect(db?.test?.pool).toBe('forks');
    expect(db?.test?.setupFiles).toEqual(['./setupTests.db.ts']);
    expect(db?.test?.globalSetup).toEqual(['./setupIndexes.db.ts']);
  });
});
