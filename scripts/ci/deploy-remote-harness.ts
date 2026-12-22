/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { writeStubs } from './deploy-remote-stubs';

/**
 * deploy-remote.sh runs on the EC2 host over SSH (roll-host.yml's "Deploy via
 * SSH" step), and its exit status is the step's: non-zero fails the roll, so
 * deploy.yml's version-bump never tags or releases the images. These specs run
 * the real script against stubs placed first on PATH, in a throwaway HOME.
 *
 * The stubs model one host. `docker` keeps which image `website:latest` points
 * at, which containers `docker ps` lists, and which image the website container
 * runs; `compose down` empties the host and `compose up` starts what `latest`
 * points at. `curl` answers /api/health from that state. A crash-looping
 * website (the boot check refusing a missing value, under
 * `restart: unless-stopped`) is still listed by `docker ps` as restarting, so
 * it is modelled as "running but unhealthy". Every value is a fake.
 */
const SCRIPT = join(__dirname, 'deploy-remote.sh');

export const WEBSITE_IMAGE = 'ghcr.io/test-owner/boudreaux/website';
export const NGINX_IMAGE = 'ghcr.io/test-owner/boudreaux/nginx';
export const NEW_WEBSITE = `${WEBSITE_IMAGE}@sha256:new-website`;
export const NEW_NGINX = `${NGINX_IMAGE}@sha256:new-nginx`;
export const PREV_WEBSITE = `${WEBSITE_IMAGE}@sha256:prev-website`;
export const PREV_NGINX = `${NGINX_IMAGE}@sha256:prev-nginx`;
export const ALL_CONTAINERS = [
  'nginx',
  'website',
  'loki',
  'alloy',
  'grafana',
  'prometheus',
  'node-exporter',
  'cadvisor',
];

export interface World {
  /** What the host runs before the deploy; `null` is a first deploy. */
  previous?: { nginx: string; website: string } | null;
  /** Website images whose /api/health fails once started. */
  unhealthy?: string[];
  /** Website images `compose up` cannot start (it exits non-zero). */
  upFails?: string[];
  /** Website images after whose start `docker ps` lists no website container. */
  websiteNotRunning?: string[];
  /** Website images after whose start `docker ps` lists nothing. */
  nothingRuns?: string[];
  /** Image references `docker pull` fails for. */
  pullFails?: string[];
  /** The host is on the self-signed fallback certificate. */
  selfSigned?: boolean;
  /** rollback.yml's run (`ROLLBACK_RUN=true`). */
  rollbackRun?: boolean;
  /** The site is in maintenance: the flag `maintenance.yml` writes is on the host. */
  maintenance?: boolean;
}

export interface RunResult {
  status: number;
  output: string;
  /** Every `docker …` and `curl …` command line, in order. */
  calls: string[];
  /** The image the website container runs at the end, or '' when none. */
  serving: string;
  /** What `docker ps` lists at the end. */
  running: string[];
  /** `.deploy/digests.json` at the end, or null when it was never written. */
  digests: string | null;
}

const readOr = (path: string, fallback: string): string =>
  existsSync(path) ? readFileSync(path, 'utf8') : fallback;

const lines = (text: string): string[] => text.split('\n').filter(Boolean);

interface Previous {
  nginx: string;
  website: string;
}

interface HostDirs {
  bin: string;
  deployDir: string;
  home: string;
  state: string;
}

const previousOf = (world: World): Previous | null =>
  world.previous === undefined ? { nginx: PREV_NGINX, website: PREV_WEBSITE } : world.previous;

const list = (refs: string[] | undefined): string => (refs ?? []).join(' ');

const writeHost = (dirs: HostDirs, world: World, previous: Previous | null): void => {
  mkdirSync(dirs.state);
  mkdirSync(join(dirs.deployDir, 'certbot-webroot'), { recursive: true });
  writeFileSync(join(dirs.deployDir, 'certificate.pem'), 'fake certificate\n');
  writeFileSync(join(dirs.deployDir, 'private_key.pem'), 'fake key\n');
  writeFileSync(join(dirs.deployDir, '.env.deploy'), 'FAKE_SETTING=placeholder\n');
  if (world.selfSigned) {
    writeFileSync(join(dirs.deployDir, '.selfsigned'), '');
  }
  if (world.maintenance) {
    mkdirSync(join(dirs.deployDir, 'maintenance'));
    writeFileSync(join(dirs.deployDir, 'maintenance', 'on'), '');
  }

  const website = previous ? `${previous.website}\n` : '';
  writeFileSync(join(dirs.state, 'calls.log'), '');
  writeFileSync(join(dirs.state, 'website-latest'), website);
  writeFileSync(join(dirs.state, 'serving'), website);
  writeFileSync(join(dirs.state, 'running'), previous ? `${ALL_CONTAINERS.join('\n')}\n` : '');
};

/** Only fakes: nothing from the parent environment reaches the script. */
const scriptEnv = (dirs: HostDirs, world: World, previous: Previous | null): NodeJS.ProcessEnv => ({
  FAKE_NOTHING_RUNS: list(world.nothingRuns),
  FAKE_PREV_NGINX: previous?.nginx ?? '',
  FAKE_PREV_WEBSITE: previous?.website ?? '',
  FAKE_PULL_FAILS: list(world.pullFails),
  FAKE_SELF_SIGNED: world.selfSigned ? '1' : '',
  FAKE_STATE: dirs.state,
  FAKE_UNHEALTHY: list(world.unhealthy),
  FAKE_UP_FAILS: list(world.upFails),
  FAKE_WEBSITE_NOT_RUNNING: list(world.websiteNotRunning),
  GHCR_TOKEN: 'fake-ghcr-token',
  GHCR_USERNAME: 'fake-user',
  HOME: dirs.home,
  LANG: 'C',
  NGINX_DIGEST: 'sha256:new-nginx',
  NGINX_IMAGE,
  NODE_ENV: 'test',
  PATH: `${dirs.bin}:/usr/bin:/bin`,
  ROLLBACK_RUN: world.rollbackRun ? 'true' : 'false',
  USER: 'ubuntu',
  WEBSITE_DIGEST: 'sha256:new-website',
  WEBSITE_IMAGE,
});

const readDigests = (deployDir: string): string | null => {
  const path = join(deployDir, '.deploy', 'digests.json');
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
};

export const runDeploy = (world: World = {}): RunResult => {
  const previous = previousOf(world);
  const root = mkdtempSync(join(tmpdir(), 'deploy-remote-'));
  const home = join(root, 'home');
  const dirs: HostDirs = {
    bin: join(root, 'bin'),
    deployDir: join(home, 'boudreaux'),
    home,
    state: join(root, 'state'),
  };

  try {
    writeStubs(dirs.bin);
    writeHost(dirs, world, previous);
    const result = spawnSync('bash', [SCRIPT], {
      encoding: 'utf8',
      env: scriptEnv(dirs, world, previous),
    });

    return {
      calls: lines(readFileSync(join(dirs.state, 'calls.log'), 'utf8')),
      digests: readDigests(dirs.deployDir),
      output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
      running: lines(readOr(join(dirs.state, 'running'), '')),
      serving: readOr(join(dirs.state, 'serving'), '').trim(),
      status: result.status ?? -1,
    };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
};

export const composeUps = (calls: string[]): string[] =>
  calls.filter((call) => /^docker compose .* up -d/.test(call));
export const healthCurls = (calls: string[]): string[] =>
  calls.filter((call) => call.startsWith('curl ') && call.includes('/api/health'));
export const ERROR_LINE = /^::error::/m;
