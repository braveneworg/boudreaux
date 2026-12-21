/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

/** Who a commit is by: the gate reads release commits only from the bot. */
type Author = 'bot' | 'human';

const BOT = {
  name: 'github-actions[bot]',
  email: '41898282+github-actions[bot]@users.noreply.github.com',
};
const HUMAN = { name: 'Some Developer', email: 'dev@example.com' };

interface CommitOptions {
  author?: Author;
  files?: Record<string, string>;
  /** The message's paragraphs, the subject first. */
  message: string[];
}

/** What a decision script answered: its word on stdout, its reasons on stderr. */
interface ScriptResult {
  decision: string;
  status: number;
  stderr: string;
}

/** A throwaway git repository with a `main` branch, for the specs of the schema scripts. */
export class TempGitRepo {
  readonly root: string;

  constructor() {
    this.root = mkdtempSync(join(tmpdir(), 'schema-script-spec-'));
    this.git(['init', '--quiet', '--initial-branch=main']);
  }

  git(args: string[], author: Author = 'human'): string {
    const { name, email } = author === 'bot' ? BOT : HUMAN;
    const identity = ['-c', `user.name=${name}`, '-c', `user.email=${email}`];
    const result = spawnSync('git', [...identity, '-c', 'commit.gpgsign=false', ...args], {
      cwd: this.root,
      encoding: 'utf8',
    });
    if (result.status !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  /** Writes the files, commits everything, and returns the new commit SHA. */
  commit({ author = 'human', files = {}, message }: CommitOptions): string {
    for (const [relativePath, contents] of Object.entries(files)) {
      const target = join(this.root, relativePath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, contents);
    }
    this.git(['add', '--all']);
    this.git(
      ['commit', '--quiet', '--allow-empty', ...message.flatMap((part) => ['-m', part])],
      author
    );
    return this.git(['rev-parse', 'HEAD']);
  }

  /** Runs a script inside the repository. */
  run(script: string, args: string[]): ScriptResult {
    const result = spawnSync('bash', [script, ...args], { cwd: this.root, encoding: 'utf8' });
    return {
      decision: (result.stdout ?? '').trim(),
      status: result.status ?? -1,
      stderr: result.stderr ?? '',
    };
  }

  dispose(): void {
    rmSync(this.root, { force: true, recursive: true });
  }
}
