/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { ServerSession } from '@/lib/auth/get-server-session';
import { BoardForbiddenError, BoardRuleError } from '@/lib/services/board-rules';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardActionResult, BoardViewer } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';
import type { DataErrorCode } from '@/lib/types/domain/errors';
import { loggers } from '@/lib/utils/logger';
import { fieldErrorsFromZodIssues } from '@/lib/utils/zod-field-errors';

import type { z } from 'zod';

/**
 * Shared plumbing for the message board's Server Actions (ADR-0031). It
 * lives outside the `'use server'` modules because those may only export
 * async functions.
 */

const logger = loggers.chat;

/** The admin screen that lists the board's moderators and removed members. */
export const BOARD_MODERATORS_PATH = '/admin/community/moderators';

/**
 * Codes whose service-authored message is written for the member and may be
 * shown as is: every rule the board services raise. A repository's error
 * carries a cause and is collapsed below, whatever its code.
 */
const USER_FACING_CODES: ReadonlySet<DataErrorCode> = new Set([
  'NOT_FOUND',
  'INVALID_INPUT',
  'LIMIT_EXCEEDED',
]);

/** Map a failed Zod parse into the field-errors failure shape. */
export const boardInvalidInput = (issues: z.core.$ZodIssue[]): BoardActionResult<never> => ({
  success: false,
  error: 'Check the highlighted fields and try again.',
  code: 'INVALID_INPUT',
  fieldErrors: fieldErrorsFromZodIssues(issues, { formKey: '_form' }),
});

/**
 * Map a thrown error to the action failure shape. A moderator-only refusal
 * is `FORBIDDEN`. A rule a service raised keeps its code and its message,
 * and lands on its field when it names one. Anything else, a database
 * failure included, collapses to `fallback`, so internals never reach the
 * client.
 */
export const boardFailureFromError = (
  error: unknown,
  fallback: string
): BoardActionResult<never> => {
  if (error instanceof BoardForbiddenError) {
    return { success: false, error: 'Unauthorized', code: 'FORBIDDEN' };
  }

  if (
    error instanceof DataError &&
    USER_FACING_CODES.has(error.code) &&
    error.cause === undefined
  ) {
    const field = error instanceof BoardRuleError ? error.field : undefined;

    return {
      success: false,
      error: error.message,
      code: error.code,
      ...(field !== undefined && { fieldErrors: { [field]: [error.message] } }),
    };
  }

  logger.error(fallback, { error: error instanceof Error ? error.message : String(error) });

  return {
    success: false,
    error: fallback,
    code: error instanceof DataError ? error.code : 'UNKNOWN',
  };
};

/** What an action hands the runners below: its input, its shape and its failure message. */
interface BoardActionInput<S extends z.ZodType> {
  /** The shape the action's input must have. */
  schema: S;
  /** What the client sent, untrusted. */
  input: unknown;
  /** The message for a failure that is not a rule. */
  fallback: string;
}

/**
 * Validate an action's input, run its work, and map whatever it threw. For
 * an admin's actions, where the action gate alone decides who may act.
 */
export const runValidatedBoardAction = async <S extends z.ZodType, T>(
  { schema, input, fallback }: BoardActionInput<S>,
  work: (data: z.infer<S>) => Promise<T>
): Promise<BoardActionResult<T>> => {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return boardInvalidInput(parsed.error.issues);
  }

  try {
    return { success: true, data: await work(parsed.data) };
  } catch (error) {
    return boardFailureFromError(error, fallback);
  }
};

/**
 * What a member's or a moderator's action does once its gate is crossed:
 * the same, with the session's user read as the board sees them, so the
 * services can apply the board's own rules (a username, not removed, a
 * moderator) on every call.
 *
 * @param session - The session the action's gate admitted.
 * @param action - The action's input, its shape and its failure message.
 * @param work - The service call, given the viewer and the validated input.
 */
export const runBoardAction = <S extends z.ZodType, T>(
  { user }: ServerSession,
  action: BoardActionInput<S>,
  work: (viewer: BoardViewer, data: z.infer<S>) => Promise<T>
): Promise<BoardActionResult<T>> =>
  runValidatedBoardAction(action, async (data) =>
    work(await BoardViewerService.resolve(user), data)
  );
