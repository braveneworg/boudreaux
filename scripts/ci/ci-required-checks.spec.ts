/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

import { checkNames, jobsFor, readJobs } from './workflow-jobs';

import type { Job, Trigger } from './workflow-jobs';

/**
 * What ci.yml runs for each of its two triggers.
 *
 * A push to `main` builds the app the deploy ships and updates the README
 * badges, and runs nothing else: every check runs on the pull request. That
 * is safe only because the `main-branch` ruleset requires each pull request
 * check by name, with "branch must be up to date" on, so a pull request's
 * run tests the tree that lands. A required check GitHub never sees reported
 * blocks every pull request. A check the ruleset does not name can be red at
 * the merge, and nothing runs it again on `main`. So a job renamed, added or
 * removed in ci.yml changes the ruleset's list and REQUIRED_CHECKS with it
 * (docs/lessons/git-workflow/a-ci-job-name-is-also-in-the-ruleset.md).
 */

/** The checks the `main-branch` ruleset requires, as GitHub reports them. */
const REQUIRED_CHECKS = [
  'Build Next.js app',
  'Lint & Type Check',
  'Unit Tests (Shard 1/2)',
  'Unit Tests (Shard 2/2)',
  'Coverage & Regression Check',
  'Database Contract Specs',
  'Lambda Type Check & Tests',
  'nginx config syntax',
  'Re-encoder image build',
  'Build Next.js (E2E)',
  'E2E Tests (Shard 1/3)',
  'E2E Tests (Shard 2/3)',
  'E2E Tests (Shard 3/3)',
] as const;

const RENAMED_OR_MISSING =
  'The main-branch ruleset requires this check by name. A pull request waits ' +
  'for it for ever once no job reports it: put the name back, or change the ' +
  "ruleset's required checks and REQUIRED_CHECKS together.";

const NOT_REQUIRED =
  'A job that runs on pull requests and is not required by the main-branch ' +
  'ruleset can be red at the merge, and nothing runs it on main. Add its ' +
  "name to the ruleset's required checks and to REQUIRED_CHECKS.";

const ROOT = join(__dirname, '..', '..');
const read = (...parts: string[]): string => readFileSync(join(ROOT, ...parts), 'utf8');

const ci = read('.github', 'workflows', 'ci.yml');
const deploy = read('.github', 'workflows', 'deploy.yml');
const readme = read('README.md');

const JOBS = readJobs(ci);

const jobById = (id: string): Job => {
  const job = JOBS.find((candidate) => candidate.id === id);
  if (!job) {
    throw new Error(`ci.yml has no job "${id}"`);
  }
  return job;
};

const checksFor = (trigger: Trigger): string[] => jobsFor(JOBS, trigger).flatMap(checkNames);

describe('ci.yml — the checks a pull request reports', () => {
  it('runs for a pull request to main and for a push to main, and for nothing else', () => {
    expect(ci).toContain(
      '\non:\n  push:\n    branches: [main]\n  pull_request:\n    branches: [main]\n\n'
    );
  });

  // Each problem is compared as a sentence, so the failure says what to do.
  it.each(REQUIRED_CHECKS)('reports "%s" on a pull request', (check) => {
    const reported = checksFor('pull_request').includes(check);

    expect(reported ? [] : [`${check}: ${RENAMED_OR_MISSING}`]).toEqual([]);
  });

  it('reports no check on a pull request that the ruleset does not require', () => {
    const required: readonly string[] = REQUIRED_CHECKS;
    const notRequired = checksFor('pull_request').filter((check) => !required.includes(check));

    expect(notRequired.map((check) => `${check}: ${NOT_REQUIRED}`)).toEqual([]);
  });
});

describe('ci.yml — what a push to main runs', () => {
  it('runs the build and the badges, and skips every other job', () => {
    expect(
      jobsFor(JOBS, 'push')
        .map(({ id }) => id)
        .sort()
    ).toEqual(['badges', 'build']);
  });

  it('uploads the artifact the deploy downloads from the run', () => {
    const downloaded = [
      ...deploy.matchAll(
        /run_id: \$\{\{ github\.event\.workflow_run\.id \}\}\n +name: ([\w-]+)\n/g
      ),
    ].map(([, name]) => name);
    const uploadedOnPush = jobsFor(JOBS, 'push').flatMap(({ block }) =>
      [
        ...block.matchAll(/uses: actions\/upload-artifact@[^\n]+\n +with:\n +name: ([\w-]+)\n/g),
      ].map(([, name]) => name)
    );

    expect(downloaded.length).toBeGreaterThan(0);
    expect(downloaded.filter((name) => !uploadedOnPush.includes(name))).toEqual([]);
  });

  // A step the push skipped would leave the run green and the deploy with
  // nothing to ship, or with a build that is not the one a pull request made.
  it('gives the build no step that one trigger skips', () => {
    expect(jobById('build').block).not.toMatch(/^ +if:/m);
  });

  it('is the workflow whose run on main the deploy waits for', () => {
    const name = /^name: ([^\n]+)$/m.exec(ci)?.[1];

    expect(name).toBeDefined();
    expect(deploy).toContain(
      `\non:\n  workflow_run:\n    workflows: ["${name}"]\n    types:\n      - completed\n    branches: [main]\n`
    );
  });

  // A job that needs a gated job is skipped with it.
  // deploy-triggering-run.spec.ts pins each of the gate's three conditions,
  // and how every job comes by them.
  it('starts no job of the deploy unless a push to this repository started that run and it concluded success', () => {
    const gate =
      "\n    if: github.event.workflow_run.event == 'push' &&\n" +
      '      github.event.workflow_run.head_repository.full_name == github.repository &&\n' +
      "      github.event.workflow_run.conclusion == 'success'\n";
    const jobs = deploy
      .slice(deploy.indexOf('\njobs:\n'))
      .split(/\n(?= {2}[\w-]+:\n)/)
      .slice(1);
    const ungated = jobs.filter((job) => !job.includes(gate) && !/^ {4}needs: \[/m.test(job));

    expect(jobs.length).toBeGreaterThan(0);
    expect(ungated.map((job) => job.slice(0, job.indexOf(':')).trim())).toEqual([]);
  });
});

describe('ci.yml — the badges job', () => {
  it('cannot fail the run, so a badge never keeps a version from being deployed', () => {
    expect(jobById('badges').block).toMatch(/^ {4}continue-on-error: true$/m);
  });

  it('cannot hold the run, and with it the deploy, for more than five minutes', () => {
    expect(jobById('badges').block).toMatch(/^ {4}timeout-minutes: 5$/m);
  });

  it('writes the two gists the README reads its badges from', () => {
    const coverage = /\/([0-9a-f]{32})\/raw\/coverage-badge\.json/.exec(readme)?.[1];
    const version = /\/([0-9a-f]{32})\/raw\/version-badge\.json/.exec(readme)?.[1];

    expect(coverage).toBeDefined();
    expect(version).toBeDefined();
    expect(jobById('badges').block).toContain(
      `run: bash scripts/ci/update-readme-badges.sh ${coverage} ${version}\n`
    );
  });

  it('hands the script the gist token, and no other secret', () => {
    const secrets = [...jobById('badges').block.matchAll(/secrets\.([A-Z_]+)/g)].map(
      ([, name]) => name
    );

    expect(jobById('badges').block).toContain('GH_TOKEN: ${{ secrets.GIST_TOKEN }}');
    expect(secrets).toEqual(['GIST_TOKEN']);
  });
});
