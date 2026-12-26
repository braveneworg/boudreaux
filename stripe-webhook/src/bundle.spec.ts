/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The Lambda runs one bundled file, not these modules. A package that cannot be
// bundled the way `template.yaml` says fails as the Lambda starts, with every
// other spec green and every purchase refused. So bundle it, and start it.

/** The format `template.yaml` has the webhook built in. */
const templateFormat = (): string => {
  const sections = readFileSync('template.yaml', 'utf8').split('BuildProperties:').slice(1);
  const webhook = sections.find((section) => section.includes('- handler.ts')) ?? '';
  return /Format: (\w+)/.exec(webhook)?.[1] ?? 'none';
};

/** Bundle the webhook and start it as the program it is; answers what it printed on failing. */
const startBundle = (format: string): string => {
  const outdir = mkdtempSync(join(tmpdir(), 'webhook-bundle-'));
  try {
    execFileSync('node_modules/.bin/esbuild', [
      'src/handler.ts',
      '--bundle',
      '--minify',
      '--platform=node',
      '--target=es2024',
      `--format=${format}`,
      '--external:@aws-sdk/*',
      '--log-level=error',
      `--outdir=${outdir}`,
    ]);
    // The Lambda runtime brings the AWS SDK; here it is the installed one.
    const env = { PATH: process.env.PATH, NODE_PATH: join(process.cwd(), 'node_modules') };
    const { status, stderr } = spawnSync(process.execPath, [join(outdir, 'handler.js')], {
      env,
      encoding: 'utf8',
    });
    return status === 0 ? '' : stderr;
  } finally {
    rmSync(outdir, { recursive: true });
  }
};

/** The source files esbuild puts into the bundles of both functions of `template.yaml`. */
const bundledSources = (): string[] => {
  const outdir = mkdtempSync(join(tmpdir(), 'webhook-bundle-'));
  try {
    const metafile = join(outdir, 'meta.json');
    execFileSync('node_modules/.bin/esbuild', [
      'src/handler.ts',
      'src/refresh-ip-allowlist-handler.ts',
      '--bundle',
      '--platform=node',
      '--external:@aws-sdk/*',
      '--log-level=error',
      `--metafile=${metafile}`,
      `--outdir=${outdir}`,
    ]);
    const { inputs } = JSON.parse(readFileSync(metafile, 'utf8')) as { inputs: object };
    return Object.keys(inputs);
  } finally {
    rmSync(outdir, { recursive: true });
  }
};

describe('the bundled webhook', () => {
  it('starts, built the way the template says', () => {
    expect(startBundle(templateFormat())).toBe('');
  });

  it('holds its own handler, and nothing of the local runner', () => {
    const sources = bundledSources();

    expect({
      handler: sources.includes('src/handler.ts'),
      localRunner: sources.filter((source) => source.includes('local-runner')),
    }).toEqual({ handler: true, localRunner: [] });
  });
});
