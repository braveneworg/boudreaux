/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use server';

import 'server-only';

import { gateAction } from '@/lib/auth/action-gate';
import { BoardArchiveService } from '@/lib/services/board-archive-service';
import type { BoardActionResult } from '@/lib/types/domain/board';
import type { BoardArchiveSubject } from '@/lib/types/domain/board-archive';
import { logSecurityEvent } from '@/lib/utils/audit-log';
import { boardArchiveSubjectSchema } from '@/lib/validation/board-archive-schema';

import { runBoardAction } from './board-action-helpers';

/**
 * Server Actions for what a moderator takes off the message board and puts
 * back. Each one crosses the action gate in its own body: a moderator's as
 * `'signed-in'`, as in `board-moderation-actions.ts`, and deleting for good
 * as `'admin'`. Who did it, and to what, goes in the audit log: restoring and
 * deleting for good leave no stamp on a row. The result is what the action was given, as it was read.
 */

const ARCHIVE_FAILED = 'We could not remove that. Please try again.';
const RESTORE_FAILED = 'We could not restore that. Please try again.';
const DELETE_FAILED = 'We could not delete that. Please try again.';

const schema = boardArchiveSubjectSchema;

/**
 * Archive a topic, a message with its replies, a reply, a tag or a category:
 * nobody sees it until a moderator restores it. Moderators only.
 */
export const archiveBoardContentAction = async (
  input: unknown
): Promise<BoardActionResult<BoardArchiveSubject>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema, input, fallback: ARCHIVE_FAILED, signalsChange: true },
    async (viewer, subject) => {
      await BoardArchiveService.archive(viewer, subject);
      logSecurityEvent({
        event: 'board.content.archived',
        userId: viewer.id,
        metadata: subject,
      });

      return subject;
    }
  );
};

/** Put back what a moderator archived. Moderators only. */
export const restoreBoardContentAction = async (
  input: unknown
): Promise<BoardActionResult<BoardArchiveSubject>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema, input, fallback: RESTORE_FAILED, signalsChange: true },
    async (viewer, subject) => {
      await BoardArchiveService.restore(viewer, subject);
      logSecurityEvent({
        event: 'board.content.restored',
        userId: viewer.id,
        metadata: subject,
      });

      return subject;
    }
  );
};

/** Delete something from the board so that nobody can restore it. Admins only. */
export const deleteBoardContentAction = async (
  input: unknown
): Promise<BoardActionResult<BoardArchiveSubject>> => {
  const gate = await gateAction('admin');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema, input, fallback: DELETE_FAILED, signalsChange: true },
    async (viewer, subject) => {
      await BoardArchiveService.deleteForGood(viewer, subject);
      logSecurityEvent({
        event: 'board.content.deleted',
        userId: viewer.id,
        metadata: subject,
      });

      return subject;
    }
  );
};
