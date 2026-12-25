/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { loggers } from '@/lib/utils/logger';

import { answeredYes, boardAttachmentCleanup } from './board-attachment-cleanup';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));

const logged = vi.mocked(loggers.board.error);

describe('boardAttachmentCleanup', () => {
  it('runs the work', async () => {
    const work = vi.fn(async () => undefined);

    await boardAttachmentCleanup(work, 'tidying');

    expect(work).toHaveBeenCalledTimes(1);
  });

  it('never fails what it follows, and logs what went wrong', async () => {
    const work = vi.fn(async () => Promise.reject(new Error('storage is down')));

    await expect(boardAttachmentCleanup(work, 'tidying')).resolves.toBeUndefined();
    expect(logged.mock.calls).toEqual([
      ['[board attachments] tidying failed', { error: 'storage is down' }],
    ]);
  });
});

describe('answeredYes', () => {
  it.each([true, false])('answers %s as the check does', async (answer) => {
    await expect(answeredYes(async () => answer, 'checking')).resolves.toBe(answer);
  });

  it('answers no, and logs, when the check could not be made', async () => {
    const check = async (): Promise<boolean> => Promise.reject(new Error('database is down'));

    await expect(answeredYes(check, 'checking')).resolves.toBe(false);
    expect(logged.mock.calls).toEqual([
      ['[board attachments] checking failed', { error: 'database is down' }],
    ]);
  });
});
