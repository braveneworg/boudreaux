/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * How the two deploys touch the database: deploy.yml creates the indexes a
 * changed schema package declares (ADR-0012), and both it and the webhook's
 * own deploy refuse to run while a collection has its old name (ADR-0036).
 * The scripts' behaviour has specs of its own; these assertions pin how the
 * workflows call them, so a refactor cannot silently drop a check, move it
 * after the change it guards, or widen the secret's scope.
 */

const WORKFLOWS = join(__dirname, '..', '..', '.github', 'workflows');

const workflow = readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8');
const webhookWorkflow = readFileSync(join(WORKFLOWS, 'deploy-stripe-webhook.yml'), 'utf8');

const NAME_CHECK = /run: pnpm exec tsx scripts\/check-collection-names\.ts\s*$/m;

/** The text of one top-level job: from `  <name>:` to the next job header. */
const jobBlock = (name: string): string => {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  if (start === -1) {
    return '';
  }
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 2);
};

/** The text of one step inside a job, from its `- name:` line to the next step. */
const stepBlock = (job: string, name: string): string => {
  const start = job.indexOf(`- name: ${name}`);
  if (start === -1) {
    return '';
  }
  const rest = job.slice(start);
  const next = rest.slice(1).search(/\n\s+- name: /);
  return next === -1 ? rest : rest.slice(0, next + 1);
};

describe('deploy.yml — gated index script', () => {
  const schemaJob = jobBlock('schema-push');

  it('has a schema-push job', () => {
    expect(schemaJob).not.toBe('');
  });

  it('runs only after the images and assets are built, so a failed build changes nothing', () => {
    expect(schemaJob).toMatch(/needs: \[build-images, build-nginx, sync-to-s3\]/);
  });

  it('checks out the deployed commit with full history for the marker lookup', () => {
    const checkout = stepBlock(schemaJob, 'Checkout');

    expect(checkout).toMatch(/ref: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/);
    expect(checkout).toMatch(/fetch-depth: 0/);
  });

  it('asks the gate about the deployed commit against origin/main', () => {
    const gate = stepBlock(schemaJob, 'Decide whether the schema changed');

    expect(gate).toMatch(/id: gate/);
    expect(gate).toMatch(/HEAD_SHA: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/);
    expect(gate).toMatch(/bash scripts\/ci\/schema-push-gate\.sh "\$HEAD_SHA" origin\/main/);
  });

  it('creates the indexes only when the gate says push', () => {
    const indexes = stepBlock(schemaJob, 'Create the declared indexes');

    expect(indexes).toMatch(/if: steps\.gate\.outputs\.decision == 'push'/);
    expect(indexes).toMatch(/run: pnpm run db:indexes\s*$/m);
  });

  it('checks the collection names on every deploy, whatever the gate says', () => {
    const names = stepBlock(schemaJob, 'Refuse the old collection names');

    expect(names).toMatch(NAME_CHECK);
    expect(names).not.toMatch(/\bif:/);
    expect(stepBlock(schemaJob, 'Setup environment')).not.toMatch(/\bif:/);
  });

  it('checks the names before an index makes a collection under a new one', () => {
    const names = schemaJob.indexOf('- name: Refuse the old collection names');
    const indexes = schemaJob.indexOf('- name: Create the declared indexes');

    expect(names).toBeGreaterThan(-1);
    expect(names).toBeLessThan(indexes);
  });

  it('scopes the production DATABASE_URL to the two steps that connect', () => {
    const connecting = ['Refuse the old collection names', 'Create the declared indexes'].map(
      (name) => stepBlock(schemaJob, name)
    );
    const others = connecting.reduce((rest, step) => rest.replace(step, ''), schemaJob);

    for (const step of connecting) {
      expect(step).toMatch(/DATABASE_URL: \$\{\{ secrets\.DATABASE_URL \}\}/);
    }
    expect(others).not.toMatch(/DATABASE_URL/);
  });

  it('holds the container roll until the schema job succeeds', () => {
    expect(jobBlock('deploy')).toMatch(/needs: \[[^\]]*\bschema-push\b[^\]]*\]/);
  });

  it('records the deployed commit on the release commit for the next gate', () => {
    const release = stepBlock(jobBlock('version-bump'), 'Commit, tag, and push');

    expect(release).toMatch(/DEPLOYED_SHA: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/);
    expect(release).toMatch(
      /git commit -m "chore\(release\): v\$\{NEW_VERSION\} \[skip ci\]" -m "Deployed-Sha: \$\{DEPLOYED_SHA\}"/
    );
  });
});

describe('deploy-stripe-webhook.yml — the collection names', () => {
  const names = stepBlock(webhookWorkflow, 'Refuse the old collection names');

  it('are checked before the Lambda is deployed', () => {
    expect(names).toMatch(NAME_CHECK);
    expect(names).not.toMatch(/\bif:/);
    expect(webhookWorkflow.indexOf('- name: Refuse the old collection names')).toBeLessThan(
      webhookWorkflow.indexOf('- name: SAM deploy')
    );
  });

  it('are checked with the production DATABASE_URL, scoped to that step', () => {
    expect(names).toMatch(/DATABASE_URL: \$\{\{ secrets\.DATABASE_URL \}\}/);
    expect(webhookWorkflow.replace(names, '')).not.toMatch(/DATABASE_URL/);
  });
});
