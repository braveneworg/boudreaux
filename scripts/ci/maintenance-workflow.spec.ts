/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * The maintenance switch spans files that must name the same things: the
 * workflow sets a flag file on the host and an SSM parameter; the deploy
 * makes the flag's folder, compose mounts it into nginx, the image carries
 * nginx/maintenance.conf, which reads the flag, and the webhook's template
 * names the parameter. A rename in one of
 * them would leave the site or the webhook open during a database change.
 * scripts/ci/nginx-maintenance-test.sh proves nginx's side in the real image.
 */

const ROOT = join(__dirname, '..', '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

const workflow = read('.github/workflows/maintenance.yml');
const compose = read('docker-compose.prod.yml');
const nginxConf = read('nginx/nginx.conf');
const switchConf = read('nginx/maintenance.conf');
const nginxImage = read('nginx/Dockerfile');
const template = read('stripe-webhook/template.yaml');
const ci = read('.github/workflows/ci.yml');
const deployRemote = read('scripts/ci/deploy-remote.sh');

const PAUSE_PARAMETER = '/fakefour/stripe/webhook-paused';

describe('maintenance.yml', () => {
  it('runs only by hand, asked for on or off', () => {
    expect(workflow).toMatch(
      /on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}state:[\s\S]*?type: choice\n {8}options:\n {10}- 'on'\n {10}- 'off'\n/
    );
  });

  it('writes the parameter the webhook template reads', () => {
    expect(workflow).toContain(`--name ${PAUSE_PARAMETER}`);
    expect(template).toContain(`SSM_PATH_STRIPE_WEBHOOK_PAUSED: '${PAUSE_PARAMETER}'`);
    expect(template).toContain(`parameter${PAUSE_PARAMETER}'`);
  });

  it('sets the flag file that nginx reads through the compose mount', () => {
    expect(workflow).toContain('touch ~/boudreaux/maintenance/on');
    expect(workflow).toContain('rm -f ~/boudreaux/maintenance/on');
    expect(compose).toContain('- ./maintenance:/etc/nginx/maintenance:ro');
    expect(switchConf).toContain('if (-f /etc/nginx/maintenance/on)');
  });

  it('ships the switch in the nginx image and includes it in the HTTPS server', () => {
    expect(nginxImage).toContain(
      'COPY ./nginx/maintenance.conf /etc/nginx/snippets/maintenance.conf'
    );
    expect(nginxConf).toContain('    include /etc/nginx/snippets/maintenance.conf;');
  });

  // Docker would make a missing folder as root, and the workflow could then
  // not write the flag.
  it('finds the flag folder made by the deploy, before any container starts', () => {
    const made = deployRemote.indexOf('mkdir -p ~/boudreaux/maintenance\n');
    expect(made).toBeGreaterThan(-1);
    expect(made).toBeLessThan(deployRemote.indexOf('compose up -d'));
  });

  it('lets through only the address the owner names, by the file nginx looks for', () => {
    expect(workflow).toContain('touch "$HOME/boudreaux/maintenance/allow-$ALLOW_IP"');
    expect(switchConf).toContain('if (-f /etc/nginx/maintenance/allow-$remote_addr)');
  });

  it('forgets every address let through when the site opens or closes again', () => {
    expect(workflow.match(/rm -f ~\/boudreaux\/maintenance\/allow-\*/g)).toHaveLength(2);
  });

  // A name that is not an address would be a path on the host.
  it('refuses an allow_ip that is not an IP address before it changes anything', () => {
    const checked = workflow.indexOf('ipaddress.ip_address(');
    expect(checked).toBeGreaterThan(-1);
    expect(checked).toBeLessThan(workflow.indexOf('aws ssm put-parameter'));
  });

  it('pauses the webhook before it closes the site', () => {
    expect(workflow.indexOf('aws ssm put-parameter')).toBeLessThan(
      workflow.indexOf('touch ~/boudreaux/maintenance/on')
    );
  });

  it('closes the runner’s SSH access even when a step fails', () => {
    expect(workflow).toMatch(
      /if: always\(\)\n\s+env:[\s\S]*?run: bash scripts\/ci\/revoke-runner-ip\.sh/
    );
  });

  it('never cancels a switch that is running', () => {
    expect(workflow).toMatch(
      /concurrency:\n {2}group: maintenance\n {2}cancel-in-progress: false\n/
    );
  });
});

describe('ci.yml', () => {
  it('proves the switch in the nginx image it has just built', () => {
    expect(ci).toMatch(
      /run: bash scripts\/ci\/nginx-config-test\.sh \.\n[\s\S]*?run: bash scripts\/ci\/nginx-maintenance-test\.sh\n/
    );
  });
});
