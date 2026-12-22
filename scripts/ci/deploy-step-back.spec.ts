/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * The switch's forward deploy (#984) runs with the step back off: when the
 * new containers fail, the version found on the host is not started again,
 * because it reads the collection names the switch has just renamed. The
 * owner turns it off with the repository variable DEPLOY_STEP_BACK=off for
 * the window; every other deploy keeps it. deploy-remote.spec.ts drives the
 * script itself; these pin how the workflows hand it the setting.
 */

const WORKFLOWS = join(__dirname, '..', '..', '.github', 'workflows');

const deploy = readFileSync(join(WORKFLOWS, 'deploy.yml'), 'utf8');
const rollHost = readFileSync(join(WORKFLOWS, 'roll-host.yml'), 'utf8');

/** The text of one `workflow_call` input: from its `      <name>:` line to the next input. */
const inputBlock = (workflow: string, name: string): string => {
  const start = workflow.indexOf(`\n      ${name}:\n`);
  if (start === -1) {
    return '';
  }
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {0,6}[a-z][\w-]*:/);
  return next === -1 ? rest : rest.slice(0, next + 2);
};

/** The text of one step, from its `- name:` line to the next step. */
const stepBlock = (workflow: string, name: string): string => {
  const start = workflow.indexOf(`- name: ${name}`);
  if (start === -1) {
    return '';
  }
  const rest = workflow.slice(start);
  const next = rest.slice(1).search(/\n\s+- name: /);
  return next === -1 ? rest : rest.slice(0, next + 1);
};

/** The text of deploy.yml's `deploy` job, up to the next job. */
const deployJob = deploy.slice(
  deploy.indexOf('\n  deploy:\n'),
  deploy.indexOf('\n  version-bump:\n')
);

describe('roll-host.yml — the step back', () => {
  it('takes it as a boolean input that is on unless a caller turns it off', () => {
    const input = inputBlock(rollHost, 'step_back');

    expect(input).toMatch(/type: boolean/);
    expect(input).toMatch(/default: true/);
  });

  it('hands it to the remote script', () => {
    const ssh = stepBlock(rollHost, 'Deploy via SSH');

    expect(ssh).toMatch(/STEP_BACK: \$\{\{ inputs\.step_back \}\}/);
    expect(ssh).toMatch(/envs: [^\n]*\bSTEP_BACK\b/);
  });
});

describe('deploy.yml — the step back', () => {
  it('turns it off only while the repository variable DEPLOY_STEP_BACK is off', () => {
    expect(deployJob).toMatch(/step_back: \$\{\{ vars\.DEPLOY_STEP_BACK != 'off' \}\}/);
  });
});
