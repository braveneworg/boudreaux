/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { ServerSession } from '@/lib/auth/get-server-session';
import { signalBoardChange } from '@/lib/board/board-change-signal';
import { BOARD_ACTION_LIMIT, boardActionLimiter } from '@/lib/config/rate-limit-tiers';
import {
  BoardForbiddenError,
  BoardLanguageError,
  BoardRuleError,
} from '@/lib/services/board-rules';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardActionResult, BoardViewer } from '@/lib/types/domain/board';
import { DataError, isDataErrorWithCode } from '@/lib/types/domain/errors';
import type { DataErrorCode } from '@/lib/types/domain/errors';
import { loggers } from '@/lib/utils/logger';
import { fieldErrorsFromZodIssues } from '@/lib/utils/zod-field-errors';

import type { z } from 'zod';

/**
 * Shared plumbing for the message board's Server Actions (ADR-0032). It
 * lives outside the `'use server'` modules because those may only export
 * async functions.
 */

const logger = loggers.board;

/**
 * Codes whose message is written for the member and may be shown as is:
 * every rule the board services raise, and the refusals a board repository
 * raises itself inside a write's transaction (a draft that is gone, a
 * member removed while their write was on its way). What a repository
 * translated from the database carries a cause and is collapsed below,
 * whatever its code.
 */
const USER_FACING_CODES: ReadonlySet<DataErrorCode> = new Set([
  'NOT_FOUND',
  'INVALID_INPUT',
  'LIMIT_EXCEEDED',
]);

/** The codes a failure the board did not author can carry: a repository's. */
const REPOSITORY_CODES: readonly DataErrorCode[] = [
  'DUPLICATE',
  'INVALID_INPUT',
  'LIMIT_EXCEEDED',
  'NOT_FOUND',
  'UNAVAILABLE',
  'VALIDATION',
  'TIMEOUT',
];

/**
 * The code of a failure that is collapsed. Read by the error's name, never
 * by `instanceof`: a repository compiled into another route raises a data
 * error that fails that test on the dev server
 * (`docs/lessons/mongo/a-data-error-is-told-by-its-name.md`).
 */
const collapsedCodeOf = (error: unknown): DataErrorCode =>
  REPOSITORY_CODES.find((code) => isDataErrorWithCode(error, code)) ?? 'UNKNOWN';

/** Map a failed Zod parse into the field-errors failure shape. */
export const boardInvalidInput = (issues: z.core.$ZodIssue[]): BoardActionResult<never> => ({
  success: false,
  error: 'Check the highlighted fields and try again.',
  code: 'INVALID_INPUT',
  fieldErrors: fieldErrorsFromZodIssues(issues, { formKey: '_form' }),
});

/**
 * Map a thrown error to the action failure shape. A moderator-only refusal
 * is `FORBIDDEN`. A refusal written for the member (a rule a service
 * raised, or a board repository's own, with no cause) keeps its code and
 * its message, lands on its field when it names one, and says so when it is
 * for the member's language. Anything else, a
 * database failure included, collapses to `fallback`, so internals never
 * reach the client.
 *
 * The first two are told by their class: the services and repositories
 * that raise them are reached from the action that calls this, and
 * compiled with it, so `instanceof` holds.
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
      ...(error instanceof BoardLanguageError && { blockedLanguage: true }),
    };
  }

  logger.error(fallback, { error: error instanceof Error ? error.message : String(error) });

  return { success: false, error: fallback, code: collapsedCodeOf(error) };
};

/**
 * What an action hands the runners below: its input, its shape, its failure
 * message, and whether its success is news to every reader.
 */
interface BoardActionInput<S extends z.ZodType> {
  /** The shape the action's input must have. */
  schema: S;
  /** What the client sent, untrusted. */
  input: unknown;
  /** The message for a failure that is not a rule. */
  fallback: string;
  /**
   * Whether a success tells every open board to read again at once. For
   * what adds or takes away topics and messages. Anything else (a vote, a
   * role, a reader's own marker) waits for the boards' next read: each
   * signal makes every open board ask again, against the read limit its
   * address shares.
   */
  signalsChange: boolean;
}

/**
 * Validate an action's input, run its work, signal the open boards when the
 * action says its success changes what readers see, and map whatever the
 * work threw. Work that throws signals nothing. For an admin's actions,
 * where the action gate alone decides who may act.
 */
export const runValidatedBoardAction = async <S extends z.ZodType, T>(
  { schema, input, fallback, signalsChange }: BoardActionInput<S>,
  work: (data: z.infer<S>) => Promise<T>
): Promise<BoardActionResult<T>> => {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return boardInvalidInput(parsed.error.issues);
  }

  try {
    const data = await work(parsed.data);
    if (signalsChange) {
      signalBoardChange();
    }

    return { success: true, data };
  } catch (error) {
    return boardFailureFromError(error, fallback);
  }
};

/**
 * A refusal about a named user lands on the one field the form that names
 * them has. Being refused the action itself is not about that user, and
 * stays off it.
 *
 * @param field - The field the action's input names the user in.
 */
export const onBoardUserField = <T>(
  result: BoardActionResult<T>,
  field: 'username' | 'emailOrUsername'
): BoardActionResult<T> =>
  result.success || result.fieldErrors !== undefined || result.code === 'FORBIDDEN'
    ? result
    : { ...result, fieldErrors: { [field]: [result.error] } };

/** {@link onBoardUserField} for a form that names the user by username alone. */
export const onBoardUsername = <T>(result: BoardActionResult<T>): BoardActionResult<T> =>
  onBoardUserField(result, 'username');

const TOO_FAST: BoardActionResult<never> = {
  success: false,
  error: 'You are doing that very fast. Wait a minute, then try again.',
  code: 'LIMIT_EXCEEDED',
};

/** Whether the member is past the board's limit on writes, which this call counts against. */
const isPastActionLimit = async (userId: string): Promise<boolean> => {
  try {
    await boardActionLimiter.check(BOARD_ACTION_LIMIT, userId);

    return false;
  } catch {
    return true;
  }
};

/**
 * What a member's or a moderator's action does once its gate is crossed:
 * the same, counted against the member's own limit on writes, with the
 * session's user read as the board sees them, so the services can apply the
 * board's own rules (a username, not removed, a moderator) on every call.
 *
 * @param session - The session the action's gate admitted.
 * @param action - The action's input, its shape, its failure message and
 *   whether its success signals the open boards.
 * @param work - The service call, given the viewer and the validated input.
 */
export const runBoardAction = async <S extends z.ZodType, T>(
  { user }: ServerSession,
  action: BoardActionInput<S>,
  work: (viewer: BoardViewer, data: z.infer<S>) => Promise<T>
): Promise<BoardActionResult<T>> => {
  if (await isPastActionLimit(user.id)) {
    return TOO_FAST;
  }

  return runValidatedBoardAction(action, async (data) =>
    work(await BoardViewerService.resolve(user), data)
  );
};
