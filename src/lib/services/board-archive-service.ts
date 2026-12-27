/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { isBoardAdmin } from '@/lib/board/board-standing';
import { BoardArchiveRepository } from '@/lib/repositories/board-archive-repository';
import { BoardDeletionRepository } from '@/lib/repositories/board-deletion-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardArchiveSubject } from '@/lib/types/domain/board-archive';

import { BoardArchiveFiles } from './board-archive-files';
import { assertModerator, BoardForbiddenError, BoardRuleError } from './board-rules';

const UNCHANGED_MESSAGE = 'Nothing changed: it is gone, or another moderator got there first.';
const GENERAL_MESSAGE = 'General can’t be deleted. Topics that lose their category go there.';

/** Refuse General: the topics of a category that goes are shown under it. */
const refuseGeneral = (subject: BoardArchiveSubject): void => {
  if (subject.kind === 'category' && subject.value === 'GENERAL') {
    throw new BoardRuleError('INVALID_INPUT', GENERAL_MESSAGE);
  }
};

const refuseUnchanged = (changed: boolean): void => {
  if (!changed) {
    throw new BoardRuleError('NOT_FOUND', UNCHANGED_MESSAGE);
  }
};

/**
 * What a moderator takes off the board and puts back: a topic, a message
 * with its replies, one reply, a tag or a category. Archiving hides it and
 * restoring undoes that; deleting for good is an admin's alone and cannot
 * be undone. Where the files of what they hide are is `BoardArchiveFiles`'s
 * to decide. Each method refuses whoever may not do it, whatever the caller
 * already checked, and says so when there was nothing left to change.
 */
export class BoardArchiveService {
  /** Archive something, by any member. Moderators only. General stays. */
  static async archive(
    viewer: BoardViewer,
    subject: BoardArchiveSubject,
    now: Date = new Date()
  ): Promise<void> {
    assertModerator(viewer);
    refuseGeneral(subject);

    const write = (): Promise<boolean> => {
      switch (subject.kind) {
        case 'topic':
          return BoardArchiveRepository.archiveTopic(subject.id, viewer.id, now);
        case 'message':
          return BoardArchiveRepository.archiveMessage(subject.id, viewer.id, now);
        default:
          return BoardArchiveRepository.archivePick(subject, viewer.id, now);
      }
    };

    refuseUnchanged(await ('id' in subject ? BoardArchiveFiles.archived(subject, write) : write()));
  }

  /** Put back what any moderator archived. Moderators only. */
  static async restore(viewer: BoardViewer, subject: BoardArchiveSubject): Promise<void> {
    assertModerator(viewer);

    const write = (): Promise<boolean> => {
      switch (subject.kind) {
        case 'topic':
          return BoardArchiveRepository.restoreTopic(subject.id);
        case 'message':
          return BoardArchiveRepository.restoreMessage(subject.id);
        default:
          return BoardArchiveRepository.restorePick(subject);
      }
    };

    refuseUnchanged(await ('id' in subject ? BoardArchiveFiles.restored(subject, write) : write()));
  }

  /** Delete something so that nobody can restore it, archived or not. Admins only. General stays. */
  static async deleteForGood(
    viewer: BoardViewer,
    subject: BoardArchiveSubject,
    now: Date = new Date()
  ): Promise<void> {
    if (!isBoardAdmin(viewer)) {
      throw new BoardForbiddenError();
    }
    refuseGeneral(subject);

    switch (subject.kind) {
      case 'topic':
        return refuseUnchanged(
          await BoardArchiveFiles.deleted(() => BoardDeletionRepository.deleteTopic(subject.id))
        );
      case 'message':
        return refuseUnchanged(
          await BoardArchiveFiles.deleted(() => BoardDeletionRepository.deleteMessage(subject.id))
        );
      default:
        return refuseUnchanged(await BoardDeletionRepository.deletePick(subject, viewer.id, now));
    }
  }
}
