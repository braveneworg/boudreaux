/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use server';

import 'server-only';

import { z } from 'zod';

import { gateAction } from '@/lib/auth/action-gate';
import { BoardAnnouncementService } from '@/lib/services/board-announcement-service';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import type {
  BoardActionResult,
  BoardMessageView,
  BoardTopicRow,
  BoardVoteOutcome,
} from '@/lib/types/domain/board';
import {
  boardVoteInputSchema,
  createBoardTopicInputSchema,
  postBoardMessageInputSchema,
} from '@/lib/validation/board-schema';

import { runBoardAction } from './board-action-helpers';

/**
 * Server Actions for what a member does on the message board (ADR-0032).
 * Each one crosses the action gate in its own body as `'signed-in'`: any
 * signed-in user who is not banned. Whether that user may take part (a
 * username, not removed from the board) is the services' rule, checked on
 * every call. A moderator's actions are in `board-moderation-actions.ts`.
 */

const TOPIC_FAILED = 'We could not start your topic. Please try again.';
const POST_FAILED = 'We could not post your message. Please try again.';
const VOTE_FAILED = 'We could not record your vote. Please try again.';
const READ_FAILED = 'We could not mark the announcements as read. Please try again.';

/** An action that takes no input. */
const noInput = z.undefined();

/** Start a topic. The result is its row in the topic list. */
export const createBoardTopicAction = async (
  input: unknown
): Promise<BoardActionResult<BoardTopicRow>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: createBoardTopicInputSchema, input, fallback: TOPIC_FAILED, signalsChange: true },
    (viewer, topic) => BoardTopicService.create(viewer, topic)
  );
};

/**
 * Post a message in a topic, or a reply under a message. The result is the
 * message as its author sees it: `HELD` when it awaits a moderator.
 */
export const postBoardMessageAction = async (
  input: unknown
): Promise<BoardActionResult<BoardMessageView>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: postBoardMessageInputSchema, input, fallback: POST_FAILED, signalsChange: true },
    (viewer, message) => BoardMessageService.post(viewer, message)
  );
};

/**
 * Vote a message up or down. Casting the vote already held takes it back.
 * The result is the message's counts and the member's own vote.
 */
export const voteBoardMessageAction = async (
  input: unknown
): Promise<BoardActionResult<BoardVoteOutcome>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: boardVoteInputSchema, input, fallback: VOTE_FAILED, signalsChange: false },
    (viewer, { messageId, value }) => BoardMessageService.vote(viewer, messageId, value)
  );
};

/** Record that the member opened the announcements: none is unread after. */
export const markBoardAnnouncementsReadAction = async (): Promise<BoardActionResult> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: noInput, input: undefined, fallback: READ_FAILED, signalsChange: false },
    async (viewer) => {
      await BoardAnnouncementService.markRead(viewer);

      return undefined;
    }
  );
};
