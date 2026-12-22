/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ALL_CONTAINERS,
  composeUps,
  ERROR_LINE,
  healthCurls,
  NEW_NGINX,
  NEW_WEBSITE,
  PREV_NGINX,
  PREV_WEBSITE,
  runDeploy,
} from './deploy-remote-harness';

// Each case runs the real script and about 25 stub commands. Alongside the
// other shell spec files that has taken 4 s, close to the 5 s default.
const SCRIPT_MS = 20_000;

describe('deploy-remote.sh — a forward deploy', { timeout: SCRIPT_MS }, () => {
  it('serves the new images and exits 0 when the health check passes', () => {
    const result = runDeploy();

    expect(result.status).toBe(0);
    expect(result.serving).toBe(NEW_WEBSITE);
    expect(result.running).toEqual(expect.arrayContaining(['website', 'nginx']));
    expect(result.output).toContain('✓ Both containers are running');
    expect(result.output).not.toMatch(ERROR_LINE);
    expect(result.calls).not.toContain(`docker pull ${PREV_WEBSITE}`);
    expect(composeUps(result.calls)).toHaveLength(1);
    expect(result.digests).toContain(`"current": "${NEW_WEBSITE}"`);
    expect(result.digests).toContain(`"current": "${NEW_NGINX}"`);
  });

  it('fails the run, naming why, after rolling back a website whose health check fails', () => {
    const result = runDeploy({ unhealthy: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/^::error::.*health check.*rolled back/im);
    expect(result.serving).toBe(PREV_WEBSITE);
    expect(result.running).toEqual(expect.arrayContaining(['website', 'nginx']));
    expect(result.calls).toContain(`docker pull ${PREV_WEBSITE}`);
    expect(result.calls).toContain(`docker pull ${PREV_NGINX}`);
    expect(composeUps(result.calls)).toHaveLength(2);
  });

  it('leaves the digest audit naming the version that serves after a rollback', () => {
    const result = runDeploy({ unhealthy: [NEW_WEBSITE] });

    expect(result.digests ?? '').not.toContain(`"current": "${NEW_WEBSITE}"`);
  });

  it('rolls back, and fails the run, when compose cannot start the new containers', () => {
    const result = runDeploy({ upFails: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.serving).toBe(PREV_WEBSITE);
    expect(result.running).toEqual(expect.arrayContaining(['website', 'nginx']));
    expect(result.output).toMatch(/^::error::.*start.*rolled back/im);
  });

  it('rolls back, and fails the run, when the website container is not running', () => {
    const result = runDeploy({ websiteNotRunning: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.serving).toBe(PREV_WEBSITE);
    expect(result.running).toEqual(expect.arrayContaining(['website', 'nginx']));
    expect(result.output).toMatch(/^::error::.*1 of 2 containers.*rolled back/im);
  });

  it('rolls back, and fails the run, when no container is running at all', () => {
    const result = runDeploy({ nothingRuns: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.serving).toBe(PREV_WEBSITE);
    expect(result.running).toEqual(expect.arrayContaining(['website', 'nginx']));
    expect(result.output).toMatch(/^::error::.*0 of 2 containers.*rolled back/im);
  });

  it('checks the rolled-back version with the self-signed TLS options too', () => {
    const result = runDeploy({ selfSigned: true, unhealthy: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/^::error::.*rolled back/im);
    expect(result.output).not.toMatch(/manual intervention/i);
    expect(result.serving).toBe(PREV_WEBSITE);
    for (const call of healthCurls(result.calls)) {
      expect(call).toMatch(/ -k /);
    }
  });

  it('asks for manual intervention when the rolled-back version fails its health check too', () => {
    const result = runDeploy({ unhealthy: [NEW_WEBSITE, PREV_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/^::error::.*manual intervention/im);
    expect(composeUps(result.calls)).toHaveLength(2);
  });

  it('fails without a second start when there is no previous version to roll back to', () => {
    const result = runDeploy({ previous: null, unhealthy: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(composeUps(result.calls)).toHaveLength(1);
    expect(result.output).toMatch(/^::error::.*no previous version/im);
  });

  it('stops before touching the containers when the new image cannot be pulled', () => {
    const result = runDeploy({ pullFails: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.calls.some((call) => / down /.test(call))).toBe(false);
    expect(composeUps(result.calls)).toHaveLength(0);
    expect(result.serving).toBe(PREV_WEBSITE);
    expect(result.running).toEqual(ALL_CONTAINERS);
  });
});

describe('deploy-remote.sh — a rollback run (ROLLBACK_RUN=true)', { timeout: SCRIPT_MS }, () => {
  // WEBSITE_DIGEST is the target; the digests found on the host are the live
  // version being escaped, so a failure never re-pulls them (ADR-0021).

  it('serves the target and exits 0 when the health check passes', () => {
    const result = runDeploy({ rollbackRun: true });

    expect(result.status).toBe(0);
    expect(result.serving).toBe(NEW_WEBSITE);
    expect(result.output).not.toMatch(ERROR_LINE);
    expect(composeUps(result.calls)).toHaveLength(1);
  });

  it('exits non-zero with the containers as they are when the health check fails', () => {
    const result = runDeploy({ rollbackRun: true, unhealthy: [NEW_WEBSITE] });

    expect(result.status).toBe(1);
    expect(result.serving).toBe(NEW_WEBSITE);
    expect(result.calls).not.toContain(`docker pull ${PREV_WEBSITE}`);
    expect(composeUps(result.calls)).toHaveLength(1);
  });

  it('exits non-zero without re-pulling the live version when compose cannot start', () => {
    const result = runDeploy({ rollbackRun: true, upFails: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.calls).not.toContain(`docker pull ${PREV_WEBSITE}`);
    expect(composeUps(result.calls)).toHaveLength(1);
  });

  it('exits non-zero without re-pulling the live version when a container is missing', () => {
    const result = runDeploy({ rollbackRun: true, websiteNotRunning: [NEW_WEBSITE] });

    expect(result.status).not.toBe(0);
    expect(result.calls).not.toContain(`docker pull ${PREV_WEBSITE}`);
    expect(composeUps(result.calls)).toHaveLength(1);
  });
});

describe(
  'deploy-remote.sh — a forward deploy while the site is in maintenance',
  { timeout: SCRIPT_MS },
  () => {
    // The switch deploy (#984): the version on the host reads the old
    // collection names, so starting it again would serve a renamed database.

    it('serves the new images and exits 0 when the health check passes', () => {
      const result = runDeploy({ maintenance: true });

      expect([result.status, result.serving]).toEqual([0, NEW_WEBSITE]);
    });

    it('fails, naming why, with the new containers as they are when the health check fails', () => {
      const result = runDeploy({ maintenance: true, unhealthy: [NEW_WEBSITE] });

      expect(result.status).not.toBe(0);
      expect(result.serving).toBe(NEW_WEBSITE);
      expect(result.calls).not.toContain(`docker pull ${PREV_WEBSITE}`);
      expect(result.output).toMatch(
        /^::error::Deploy failed: the health check .*the site is in maintenance/m
      );
    });

    it('starts nothing older when compose cannot start the new containers', () => {
      const result = runDeploy({ maintenance: true, upFails: [NEW_WEBSITE] });

      expect(result.status).not.toBe(0);
      expect(result.calls).not.toContain(`docker pull ${PREV_WEBSITE}`);
      expect(composeUps(result.calls)).toHaveLength(1);
    });
  }
);
