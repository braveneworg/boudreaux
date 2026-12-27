/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useContext } from 'react';
import type { ReactNode } from 'react';

import type { BoardViewerState } from '@/lib/types/domain/board';
import type { BoardDraftState } from '@/lib/types/domain/board-attachment';

import {
  BoardComposerAttachmentContext,
  BoardComposerAttachmentPart,
} from './board-composer-attachment';
import {
  BoardComposerFieldsContext,
  BoardComposerFieldsPart,
  BoardComposerPostedContext,
} from './board-composer-fields';

import type { BoardUploadInFlight } from './use-board-attachment-upload';

/**
 * The board's composer: where a member writes a message or a reply, and the
 * draft attachment going with it. This module is its interface. A caller
 * learns three things from it: write here ({@link useBoardComposerField}),
 * attach ({@link useBoardComposerAttachment}) and send (the field's `send`).
 *
 * The board mounts {@link BoardComposerProvider} once, so what the composer
 * holds outlives whichever bar, editor or reply field is on screen. Those
 * only render what they are handed here.
 */

/** Somewhere a member writes: a topic's own messages, or the thread under one of them. */
export interface BoardComposerPlace {
  /** The topic the message goes in. */
  topicId: string;
  /** The message it answers; `null` for a message of the topic's own. */
  parentId: string | null;
}

/** What is written at one place, and the way to send it. */
export interface BoardComposerField {
  /** What is written here now, as the HTML that is sent; empty when nothing is. */
  written: () => string;
  /** Keep what is written here. It stays with this place while the board is open. */
  write: (bodyHtml: string) => void;
  /** Whether a message with a picture in it waits for a moderator. */
  picturesWait: boolean;
  /** While what was written here is on its way. */
  sending: boolean;
  /** Why the last send from here was refused; `null` when it was not, or none was sent. */
  refusal: string | null;
  /** Whether that was for its language, and the writer has yet to close the warning. */
  warnsOfLanguage: boolean;
  /** Close that warning. The refusal stays until the next send. */
  closeWarning: () => void;
  /**
   * Send what is written here, with the member's draft attachment when it
   * is ready and this is a message of the topic's own. Once posted, nothing
   * is written here any more. Does nothing while nothing is written, or
   * while a send from here is on its way.
   */
  send: () => Promise<void>;
}

/** The member's draft attachment, the file on its way to becoming one, and what can be done with them. */
export interface BoardComposerAttachment {
  /** The draft attachment and whether the member accepted the upload agreement; `undefined` until it is read. */
  state: BoardDraftState | undefined;
  /** Whether the last read of it failed. */
  readFailed: boolean;
  /** Read it again. */
  readAgain: () => void;
  /** The file on its way; `null` when none is. It is the member's, whichever topic is open. */
  onItsWay: BoardUploadInFlight | null;
  /** Why the last file did not become a draft attachment; `null` when it did, or none was tried. */
  error: string | null;
  /** Whether a message of theirs that carries an attachment waits for a moderator. */
  isHeld: boolean;
  /** While the draft attachment is being removed. */
  removing: boolean;
  /**
   * Upload one file and make it the draft attachment. Does nothing while
   * another is on its way.
   *
   * @param acceptAgreement - Whether the member accepts the upload agreement with it.
   */
  attach: (file: File, acceptAgreement: boolean) => void;
  /** Cancel the file on its way, and clear what was said about the last one. */
  cancel: () => void;
  /** Remove the draft attachment. */
  remove: () => void;
}

interface BoardComposerProviderProps {
  /** Who is looking; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  children: ReactNode;
}

/**
 * Holds the composer for as long as the board is open. In memory only:
 * nothing is kept past a reload, and leaving the board cancels a file on
 * its way.
 *
 * Its two halves keep their own state, so a file's progress draws the bar
 * again and leaves the messages and every reply field as they are.
 */
export const BoardComposerProvider = ({ viewerState, children }: BoardComposerProviderProps) => {
  const attaches = viewerState?.viewer?.attaches ?? 'never';

  return (
    <BoardComposerFieldsPart attaches={attaches}>
      <BoardComposerAttachmentPart attaches={attaches}>{children}</BoardComposerAttachmentPart>
    </BoardComposerFieldsPart>
  );
};

const NOT_MOUNTED = 'The board’s composer is read outside BoardComposerProvider.';

/** What one of the composer's contexts holds, or a throw where the board has not mounted it. */
const mounted = <Held,>(held: Held | undefined): Held => {
  if (held === undefined) {
    throw new Error(NOT_MOUNTED);
  }

  return held;
};

/**
 * The composer's field at a place: what the member has written there, and
 * the way to send it. What is written stays with the place while the board
 * is open, whether or not anything on screen shows it.
 *
 * @param place - The topic, and the message answered when it is a reply.
 * @throws Error when no {@link BoardComposerProvider} is mounted above.
 */
export const useBoardComposerField = (place: BoardComposerPlace): BoardComposerField =>
  mounted(useContext(BoardComposerFieldsContext)).fieldAt(place);

/**
 * What the composer hands a member who can attach (ADR-0034): their draft
 * attachment, the file on its way and the ways to attach, cancel and remove.
 *
 * @returns `null` for a reader who cannot attach.
 * @throws Error when no {@link BoardComposerProvider} is mounted above.
 */
export const useBoardComposerAttachment = (): BoardComposerAttachment | null =>
  mounted(useContext(BoardComposerAttachmentContext));

/**
 * How many messages of the topic's own the member has posted in a topic
 * since the board opened. A new value means "posted, show it": the message
 * list scrolls to the newest message.
 *
 * @throws Error when no {@link BoardComposerProvider} is mounted above.
 */
export const useBoardPostedCount = (topicId: string): number =>
  mounted(useContext(BoardComposerPostedContext)).get(topicId) ?? 0;
