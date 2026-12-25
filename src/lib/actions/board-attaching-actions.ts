/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use server';

import 'server-only';

import { gateAction } from '@/lib/auth/action-gate';
import { BoardStandingService } from '@/lib/services/board-standing-service';
import type { BoardActionResult } from '@/lib/types/domain/board';
import {
  boardAttachExemptInputSchema,
  boardUsernameInputSchema,
} from '@/lib/validation/board-schema';

import { onBoardUsername, runBoardAction } from './board-action-helpers';

/**
 * Server Actions for who may attach video and audio to a message
 * (ADR-0034). Each crosses the action gate as `'signed-in'`: a moderator is
 * a board role, which the site's gate does not know. `BoardStandingService`
 * refuses a member who is not a moderator, and refuses the exemption to
 * anyone who is not an admin on the board; the action then answers
 * `FORBIDDEN`.
 *
 * None signals the open boards: the member learns of it from their own
 * counts on the board's next read.
 */

const ALLOW_FAILED = 'We could not let that member attach. Please try again.';
const DISALLOW_FAILED = 'We could not change that. Please try again.';
const EXEMPT_FAILED = 'We could not change that exemption. Please try again.';

type NamedResult = BoardActionResult<{ username: string }>;

/** Let the user with a username attach video and audio. Moderators only. */
export const allowBoardAttachingAction = async (input: unknown): Promise<NamedResult> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return onBoardUsername(
    await runBoardAction(
      gate.session,
      { schema: boardUsernameInputSchema, input, fallback: ALLOW_FAILED, signalsChange: false },
      async (viewer, { username }) => {
        await BoardStandingService.allowAttaching(viewer, username);

        return { username };
      }
    )
  );
};

/** Take the leave to attach back from the user with a username. Moderators only. */
export const disallowBoardAttachingAction = async (input: unknown): Promise<NamedResult> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: boardUsernameInputSchema, input, fallback: DISALLOW_FAILED, signalsChange: false },
    async (viewer, { username }) => {
      await BoardStandingService.disallowAttaching(viewer, username);

      return { username };
    }
  );
};

/**
 * Exempt the attachments of the member with a username from approval, or
 * stop exempting them. Admins only.
 */
export const exemptBoardAttachingAction = async (input: unknown): Promise<NamedResult> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: boardAttachExemptInputSchema, input, fallback: EXEMPT_FAILED, signalsChange: false },
    async (viewer, { username, exempt }) => {
      await BoardStandingService.setAttachExempt(viewer, username, exempt);

      return { username };
    }
  );
};
