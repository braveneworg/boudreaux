/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardArchiveRepository } from '@/lib/repositories/board-archive-repository';
import { BoardDeletionRepository } from '@/lib/repositories/board-deletion-repository';
import {
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardRefusalOf,
} from '@/test-utils/board-record-fixtures';

import { BoardArchiveFiles } from './board-archive-files';
import { BoardArchiveService } from './board-archive-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-archive-repository', () => ({
  BoardArchiveRepository: {
    archiveTopic: vi.fn(async () => true),
    archiveMessage: vi.fn(async () => true),
    archivePick: vi.fn(async () => true),
    restoreTopic: vi.fn(async () => true),
    restoreMessage: vi.fn(async () => true),
    restorePick: vi.fn(async () => true),
  },
}));
vi.mock('@/lib/repositories/board-deletion-repository', () => ({
  BoardDeletionRepository: {
    deleteTopic: vi.fn(async () => ({ attachments: [], pictures: [] })),
    deleteMessage: vi.fn(async () => ({ attachments: [], pictures: [] })),
    deletePick: vi.fn(async () => true),
  },
}));
// Each runs the write it is handed; where the files go is its own spec's.
vi.mock('./board-archive-files', () => ({
  BoardArchiveFiles: {
    archived: vi.fn((_target, write) => write()),
    restored: vi.fn((_target, write) => write()),
    deleted: vi.fn(async (write) => (await write()) !== null),
  },
}));

const NOW = BOARD_FIXTURE_NOW;
const member = BOARD_MEMBER_VIEWER;
const moderator = { ...member, id: 'mod', isModerator: true };
const admin = { ...moderator, id: 'admin', isAdmin: true };
const TOPIC = { kind: 'topic', id: 't1' } as const;
const MESSAGE = { kind: 'message', id: 'm1' } as const;
const TAG = { kind: 'tag', value: 'flexi' } as const;
const CATEGORY = { kind: 'category', value: 'TRADES' } as const;
const GENERAL = { kind: 'category', value: 'GENERAL' } as const;
const FORBIDDEN = { name: 'BoardForbiddenError', code: undefined, message: 'Unauthorized' };
const GONE = {
  name: 'BoardRuleError',
  code: 'NOT_FOUND',
  message: 'Nothing changed: it is gone, or another moderator got there first.',
};
const GENERAL_STAYS = {
  name: 'BoardRuleError',
  code: 'INVALID_INPUT',
  message: 'General can’t be deleted. Topics that lose their category go there.',
};

const repository = vi.mocked(BoardArchiveRepository);
const deletion = vi.mocked(BoardDeletionRepository);

describe('BoardArchiveService.archive', () => {
  it.each([
    ['a topic', TOPIC, repository.archiveTopic, ['t1', 'mod', NOW]],
    ['a message', MESSAGE, repository.archiveMessage, ['m1', 'mod', NOW]],
    ['a tag', TAG, repository.archivePick, [TAG, 'mod', NOW]],
    ['a category', CATEGORY, repository.archivePick, [CATEGORY, 'mod', NOW]],
  ])('archives %s, and records who did and when', async (_what, subject, write, given) => {
    await BoardArchiveService.archive(moderator, subject, NOW);

    expect(write.mock.calls).toEqual([given]);
  });

  it('has the files of what it archives taken off the CDN', async () => {
    await BoardArchiveService.archive(moderator, TOPIC, NOW);

    expect(vi.mocked(BoardArchiveFiles.archived).mock.calls[0]?.[0]).toEqual(TOPIC);
  });

  it('refuses anyone who is not a moderator', async () => {
    await expect(boardRefusalOf(BoardArchiveService.archive(member, TOPIC, NOW))).resolves.toEqual(
      FORBIDDEN
    );
    expect(repository.archiveTopic).not.toHaveBeenCalled();
  });

  it('refuses General, which the topics of an archived category are under', async () => {
    await expect(
      boardRefusalOf(BoardArchiveService.archive(moderator, GENERAL, NOW))
    ).resolves.toEqual(GENERAL_STAYS);
  });

  it('says so when there was nothing left to archive', async () => {
    repository.archiveMessage.mockResolvedValueOnce(false);

    await expect(
      boardRefusalOf(BoardArchiveService.archive(moderator, MESSAGE, NOW))
    ).resolves.toEqual(GONE);
  });
});

describe('BoardArchiveService.restore', () => {
  it.each([
    ['a topic', TOPIC, repository.restoreTopic, ['t1']],
    ['a message', MESSAGE, repository.restoreMessage, ['m1']],
    ['a tag', TAG, repository.restorePick, [TAG]],
  ])('restores %s', async (_what, subject, write, given) => {
    await BoardArchiveService.restore(moderator, subject);

    expect(write.mock.calls).toEqual([given]);
  });

  it('refuses anyone who is not a moderator', async () => {
    await expect(boardRefusalOf(BoardArchiveService.restore(member, TOPIC))).resolves.toEqual(
      FORBIDDEN
    );
  });

  it('says so when it was restored already', async () => {
    repository.restoreTopic.mockResolvedValueOnce(false);

    await expect(boardRefusalOf(BoardArchiveService.restore(moderator, TOPIC))).resolves.toEqual(
      GONE
    );
  });
});

describe('BoardArchiveService.deleteForGood', () => {
  it.each([
    ['a topic', TOPIC, deletion.deleteTopic, ['t1']],
    ['a message', MESSAGE, deletion.deleteMessage, ['m1']],
    ['a tag', TAG, deletion.deletePick, [TAG, 'admin', NOW]],
  ])('deletes %s', async (_what, subject, write, given) => {
    await BoardArchiveService.deleteForGood(admin, subject, NOW);

    expect(write.mock.calls).toEqual([given]);
  });

  it('refuses a moderator who is not an admin', async () => {
    await expect(
      boardRefusalOf(BoardArchiveService.deleteForGood(moderator, TOPIC, NOW))
    ).resolves.toEqual(FORBIDDEN);
    expect(deletion.deleteTopic).not.toHaveBeenCalled();
  });

  it('refuses General', async () => {
    await expect(
      boardRefusalOf(BoardArchiveService.deleteForGood(admin, GENERAL, NOW))
    ).resolves.toEqual(GENERAL_STAYS);
  });

  it('says so when it was gone already', async () => {
    deletion.deleteMessage.mockResolvedValueOnce(null);

    await expect(
      boardRefusalOf(BoardArchiveService.deleteForGood(admin, MESSAGE, NOW))
    ).resolves.toEqual(GONE);
  });
});
