/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { createContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { readyBoardDraftId } from '@/lib/board/board-draft';
import type { BoardAttaches } from '@/lib/constants/board-attachments';
import { queryKeys } from '@/lib/query-keys';
import type { BoardDraftState } from '@/lib/types/domain/board-attachment';

import { BOARD_ACTIONS } from './board-action-entries';
import { useBoardAction } from './use-board-action';

import type { BoardComposerField, BoardComposerPlace } from './board-composer';

const HELD_NOTICE = 'A moderator will look at your message before anyone else can see it.';

/** How a field's last send stands: on its way or not, why it was refused, and whether to warn of it. */
type FieldSend = Pick<BoardComposerField, 'sending' | 'refusal' | 'warnsOfLanguage'>;

const NOTHING_SENT: FieldSend = { sending: false, refusal: null, warnsOfLanguage: false };

/** One name for each place: a topic's own field, or the reply field under one of its messages. */
const placeKey = ({ topicId, parentId }: BoardComposerPlace): string =>
  `${topicId}/${parentId ?? ''}`;

/** The composer's fields, as `board-composer` hands them out. */
export interface BoardComposerFields {
  fieldAt: (place: BoardComposerPlace) => BoardComposerField;
}

export const BoardComposerFieldsContext = createContext<BoardComposerFields | undefined>(undefined);

/** How many messages of its own the member has posted in each topic, by the topic's id. */
export const BoardComposerPostedContext = createContext<ReadonlyMap<string, number> | undefined>(
  undefined
);

interface BoardComposerFieldsPartProps {
  /**
   * How the member attaches: a message carries their draft attachment only
   * when they can, and its pictures are held unless they attach freely.
   */
  attaches: BoardAttaches;
  children: ReactNode;
}

/**
 * The half of the composer that writes and sends: what is written at each
 * place, whether it is on its way, why it was refused, and "posted, show
 * it" for the topic it was posted in.
 *
 * A message held for a moderator is posted all the same, and its author is
 * told so. A message that carried a draft attachment and was refused has
 * it read again, since the refusal may be that it is gone.
 */
export const BoardComposerFieldsPart = ({ attaches, children }: BoardComposerFieldsPartProps) => {
  const queryClient = useQueryClient();
  const post = useBoardAction(BOARD_ACTIONS.post);
  // Not state: only a field shows what is written, and it holds its own copy
  // while it is on screen. A send reads this, so it never sends a stale render's words.
  const written = useRef(new Map<string, string>());
  // Read by `send` before React has drawn "sending": two presses send once.
  const onTheirWay = useRef(new Set<string>());
  const [sends, setSends] = useState<ReadonlyMap<string, FieldSend>>(new Map());
  const [posted, setPosted] = useState<ReadonlyMap<string, number>>(new Map());

  const noteSend = (key: string, send: FieldSend): void => {
    setSends((now) => new Map(now).set(key, send));
  };

  /** The draft attachment a message from a place carries: a ready one, on a message of the topic's own. */
  const attachmentFor = ({ parentId }: BoardComposerPlace): string | null => {
    if (parentId !== null || attaches === 'never') {
      return null;
    }

    return readyBoardDraftId(
      queryClient.getQueryData<BoardDraftState>(queryKeys.board.draftAttachment())
    );
  };

  /** Post one body to a place. Resolves to how the send ended: refused, or not once it is posted. */
  const postTo = async (place: BoardComposerPlace, bodyHtml: string): Promise<FieldSend> => {
    const { topicId, parentId } = place;
    const attachmentId = attachmentFor(place);
    const result = await post.run({
      topicId,
      parentId,
      bodyHtml,
      ...(attachmentId !== null && { attachmentId }),
    });
    if (!result.success) {
      if (attachmentId !== null) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.board.draftAttachment() });
      }

      return {
        sending: false,
        refusal: result.error,
        warnsOfLanguage: result.blockedLanguage === true,
      };
    }

    if (result.data.status === 'HELD') {
      toast.message(HELD_NOTICE);
    }
    if (parentId === null) {
      setPosted((now) => new Map(now).set(topicId, (now.get(topicId) ?? 0) + 1));
    }

    return NOTHING_SENT;
  };

  const send = async (place: BoardComposerPlace): Promise<void> => {
    const key = placeKey(place);
    const bodyHtml = written.current.get(key) ?? '';
    if (bodyHtml === '' || onTheirWay.current.has(key)) {
      return;
    }

    onTheirWay.current.add(key);
    noteSend(key, { ...NOTHING_SENT, sending: true });
    let ended = NOTHING_SENT;
    try {
      ended = await postTo(place, bodyHtml);
      if (ended.refusal === null) {
        written.current.delete(key);
      }
    } finally {
      onTheirWay.current.delete(key);
      noteSend(key, ended);
    }
  };

  const fieldAt = (place: BoardComposerPlace): BoardComposerField => {
    const key = placeKey(place);
    const lastSend = sends.get(key) ?? NOTHING_SENT;

    return {
      ...lastSend,
      closeWarning: () => noteSend(key, { ...lastSend, warnsOfLanguage: false }),
      picturesWait: attaches !== 'freely',
      written: () => written.current.get(key) ?? '',
      write: (bodyHtml) => {
        if (bodyHtml === '') {
          written.current.delete(key);
        } else {
          written.current.set(key, bodyHtml);
        }
      },
      send: () => send(place),
    };
  };

  return (
    <BoardComposerFieldsContext.Provider value={{ fieldAt }}>
      <BoardComposerPostedContext.Provider value={posted}>
        {children}
      </BoardComposerPostedContext.Provider>
    </BoardComposerFieldsContext.Provider>
  );
};
