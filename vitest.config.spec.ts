/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import packageJson from './package.json' with { type: 'json' };
import config, { DB_CONTRACT_SPECS, SHELL_SCRIPT_SPECS, UNIT_DATABASE_URL } from './vitest.config';

type EnvShape = Record<string, string | undefined>;

interface ProjectShape {
  extends?: boolean | string;
  test?: {
    name?: string;
    include?: string[];
    exclude?: string[];
    pool?: string;
    globalSetup?: string[];
    setupFiles?: string[];
    env?: EnvShape;
  };
}

/** The config's root `test` block: what every project inherits (`extends: true`), and the projects. */
interface RootTestShape {
  env?: EnvShape;
  setupFiles?: string[];
  projects?: ProjectShape[];
}

const SHELL_PROJECT = 'shell-scripts';
const DB_PROJECT = 'db-contract';

/** Evaluate the config factory under the current (stubbed) environment. */
const resolveRootTest = async (): Promise<RootTestShape> => {
  const resolved = await (typeof config === 'function'
    ? config({ command: 'serve', mode: 'test' })
    : config);
  // Safe: the config writes every project inline as an object, and this reads
  // only the fields the specs below assert on, each through `?.`.
  return (resolved.test ?? {}) as RootTestShape;
};

const resolveProjects = async (): Promise<ProjectShape[]> =>
  (await resolveRootTest()).projects ?? [];

/** A plain local run: not CI, and neither the shell nor the database specs asked for. */
const stubPlainLocalRun = (): void => {
  vi.stubEnv('CI', '');
  vi.stubEnv('VITEST_SHELL_SPECS', '');
  vi.stubEnv('VITEST_DB_SPECS', '');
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
  beforeEach(stubPlainLocalRun);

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
  beforeEach(stubPlainLocalRun);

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

  it('counts a script’s contract spec and the schema package’s as one, so each runs only against the database', () => {
    expect(DB_CONTRACT_SPECS).toEqual([
      'src/**/*.contract.spec.ts',
      'scripts/**/*.contract.spec.ts',
      'packages/**/*.contract.spec.ts',
    ]);
  });

  it('runs the database specs in the forks pool, with the database guard as their own setup file', async () => {
    vi.stubEnv('VITEST_DB_SPECS', '1');

    const projects = await resolveProjects();
    const db = projects.find(({ test }) => test?.name === DB_PROJECT);

    expect(db?.test?.pool).toBe('forks');
    expect(db?.test?.setupFiles).toEqual(['./setupTests.db.ts']);
    expect(db?.test?.globalSetup).toEqual(['./setupIndexes.db.ts']);
  });
});

describe('vitest.config — the setup file every project runs', () => {
  beforeEach(stubPlainLocalRun);

  // `setupTests.ts` holds the stand-in that keeps a spec from loading an env
  // file (`scripts/check-env-file-loaders.spec.ts`). A project has it only
  // while it runs that file: Vitest hands a project that extends the root
  // the root's setup files, ahead of any of its own.
  it('is the root’s, and every project extends the root', async () => {
    vi.stubEnv('CI', 'true');
    vi.stubEnv('VITEST_DB_SPECS', '1');

    const { setupFiles, projects = [] } = await resolveRootTest();

    expect({
      setupFiles,
      extending: projects.map((project) => [project.test?.name, project.extends]),
    }).toEqual({
      setupFiles: ['./setupTests.ts'],
      extending: [
        ['node', true],
        ['jsdom', true],
        ['jsdom-forks', true],
        ['node-forks', true],
        [SHELL_PROJECT, true],
        [DB_PROJECT, true],
      ],
    });
  });
});

describe('vitest.config — the unit specs’ database address', () => {
  beforeEach(stubPlainLocalRun);

  it('is on localhost port 1, where nothing listens', () => {
    const { protocol, hostname, port } = new URL(UNIT_DATABASE_URL);

    expect({ protocol, hostname, port }).toEqual({
      protocol: 'mongodb:',
      hostname: 'localhost',
      port: '1',
    });
  });

  it('is given to every project but db-contract', async () => {
    vi.stubEnv('CI', 'true');
    vi.stubEnv('VITEST_DB_SPECS', '1');

    const projects = await resolveProjects();
    const addresses = projects.map(({ test }) => [test?.name, test?.env?.DATABASE_URL]);

    expect(addresses).toEqual([
      ['node', UNIT_DATABASE_URL],
      ['jsdom', UNIT_DATABASE_URL],
      ['jsdom-forks', UNIT_DATABASE_URL],
      ['node-forks', UNIT_DATABASE_URL],
      [SHELL_PROJECT, UNIT_DATABASE_URL],
      [DB_PROJECT, undefined],
    ]);
  });

  // `vitest.config.exported-address.spec.ts` runs this case by its title from
  // a shell that exports another address. Compared here and not by the
  // matcher: a failure must not print an address the shell exported.
  it('is what this spec, a unit spec, runs on', () => {
    expect(process.env.DATABASE_URL === UNIT_DATABASE_URL).toBe(true);
  });

  it('is not in the root `env`, which `extends: true` would hand to db-contract', async () => {
    vi.stubEnv('VITEST_DB_SPECS', '1');

    const { env, projects = [] } = await resolveRootTest();

    expect({
      inherits: projectNames(projects).includes(DB_PROJECT),
      rootAddress: env?.DATABASE_URL,
    }).toEqual({ inherits: true, rootAddress: undefined });
  });

  // A guard, not a result of this config: db-contract gets its address from
  // the command, so the command has to go on naming the Docker one.
  it('is not what test:db runs on: its command still names the Docker address', () => {
    expect(packageJson.scripts['test:db']).toContain(
      "DATABASE_URL='mongodb://localhost:27018/boudreaux-contract?replicaSet=rs0' VITEST_DB_SPECS=1 "
    );
  });
});
