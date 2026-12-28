/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';

import { gateAction } from '@/lib/auth/action-gate';
import { BOARD_MODERATORS_PATH, BOARD_REMOVED_MEMBERS_PATH } from '@/lib/board/board-paths';
import { BoardModerationService } from '@/lib/services/board-moderation-service';
import { BoardStandingService } from '@/lib/services/board-standing-service';
import type { BoardActionResult, BoardMessageView } from '@/lib/types/domain/board';
import { logSecurityEvent } from '@/lib/utils/audit-log';
import {
  boardDecisionInputSchema,
  boardMemberInputSchema,
  boardModeratorGrantInputSchema,
  boardSuperUserInputSchema,
  boardUsernameInputSchema,
} from '@/lib/validation/board-schema';

import {
  onBoardUserField,
  onBoardUsername,
  runBoardAction,
  runValidatedBoardAction,
} from './board-action-helpers';

/**
 * Server Actions for moderating the message board (ADR-0032). Each one
 * crosses the action gate in its own body.
 *
 * - A moderator's actions cross as `'signed-in'`: a moderator is a board
 *   role, which the site's gate does not know. The service the action
 *   calls refuses everyone who is neither a moderator nor an admin, and the
 *   action answers `FORBIDDEN`.
 * - Granting or removing the moderator role crosses as `'admin'`.
 */

const DECISION_FAILED = 'We could not record that decision. Please try again.';
const SUPER_USER_FAILED = 'We could not make that member a super user. Please try again.';
const KICK_FAILED = 'We could not remove that member. Please try again.';
const ROLE_FAILED = 'We could not change that role. Please try again.';
const RESTORE_FAILED = 'We could not let that member back. Please try again.';

/** Have the two pages that list who is removed read again: the admin's, and the moderators'. */
const revalidateRemovedLists = (): void => {
  revalidatePath(BOARD_MODERATORS_PATH);
  revalidatePath(BOARD_REMOVED_MEMBERS_PATH);
};

/**
 * Approve a held message, so everyone can read it, or remove it, so only
 * its author still can. Moderators only. The result is the decided message.
 */
export const decideBoardMessageAction = async (
  input: unknown
): Promise<BoardActionResult<BoardMessageView>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: boardDecisionInputSchema, input, fallback: DECISION_FAILED, signalsChange: true },
    (viewer, { messageId, status }) => BoardModerationService.decide(viewer, messageId, status)
  );
};

/**
 * Make the author of an approved message with a picture, video or audio a
 * super user, so nothing they upload needs approval from now on. Moderators
 * only.
 */
export const makeBoardSuperUserAction = async (
  input: unknown
): Promise<BoardActionResult<{ messageId: string }>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    {
      schema: boardSuperUserInputSchema,
      input,
      fallback: SUPER_USER_FAILED,
      signalsChange: false,
    },
    async (viewer, { messageId }) => {
      await BoardStandingService.makeSuperUser(viewer, messageId);

      return { messageId };
    }
  );
};

/**
 * Remove a member from the board: they can read it and no more, and every
 * message they posted is hidden. Moderators only; any of them can let them
 * back.
 */
export const kickBoardMemberAction = async (
  input: unknown
): Promise<BoardActionResult<{ userId: string }>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: boardMemberInputSchema, input, fallback: KICK_FAILED, signalsChange: true },
    async (viewer, { userId }) => {
      await BoardStandingService.removeMember(viewer, userId);
      revalidateRemovedLists();

      return { userId };
    }
  );
};

/**
 * Make the user an email or a username names a moderator of the board, and
 * answer their username. Admins only.
 */
export const grantBoardModeratorAction = async (
  input: unknown
): Promise<BoardActionResult<{ username: string }>> => {
  const gate = await gateAction('admin');
  if (!gate.success) return gate;

  return onBoardUserField(
    await runValidatedBoardAction(
      {
        schema: boardModeratorGrantInputSchema,
        input,
        fallback: ROLE_FAILED,
        signalsChange: false,
      },
      async ({ emailOrUsername: key }) => {
        const username = await BoardStandingService.grantModerator(key);
        revalidatePath(BOARD_MODERATORS_PATH);

        return { username };
      }
    ),
    'emailOrUsername'
  );
};

/** Return the moderator with a username to a plain member. Admins only. */
export const removeBoardModeratorAction = async (
  input: unknown
): Promise<BoardActionResult<{ username: string }>> => {
  const gate = await gateAction('admin');
  if (!gate.success) return gate;

  return onBoardUsername(
    await runValidatedBoardAction(
      { schema: boardUsernameInputSchema, input, fallback: ROLE_FAILED, signalsChange: false },
      async ({ username }) => {
        await BoardStandingService.removeModerator(username);
        revalidatePath(BOARD_MODERATORS_PATH);

        return { username };
      }
    )
  );
};

/**
 * Let a removed member back on the board: their messages and topics show
 * again. Moderators only. Who did it goes in the audit log: letting back
 * leaves no stamp on the member's row.
 */
export const restoreBoardMemberAction = async (
  input: unknown
): Promise<BoardActionResult<{ userId: string }>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: boardMemberInputSchema, input, fallback: RESTORE_FAILED, signalsChange: true },
    async (viewer, { userId }) => {
      await BoardStandingService.restoreMember(viewer, userId);
      logSecurityEvent({ event: 'board.member.restored', userId: viewer.id, metadata: { userId } });
      revalidateRemovedLists();

      return { userId };
    }
  );
};
