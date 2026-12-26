/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useEffectEvent, useRef } from 'react';

import { useBoardRichText } from './use-board-rich-text';

import type { BoardComposerField } from './board-composer';
import type { Editor } from '@tiptap/react';

interface BoardFieldEditorOptions {
  /** The field's name for assistive technology. */
  label: string;
  /** The classes of the element that is typed in. */
  className: string;
}

/**
 * The editor that shows one of the composer's fields. It is an adapter
 * between the two: it starts with what the composer holds for the place,
 * tells the composer of every change, and follows a send. The words are the
 * composer's, so they are there again when another editor is made for the
 * same place.
 *
 * While a body is on its way the editor is read-only, so nothing typed
 * meanwhile is lost with it. Once the send has ended the editor shows what
 * the composer still holds for the place: nothing when the body was posted,
 * the words as written when it was not. The caret goes back into it either
 * way, for the next message or the fix.
 *
 * @returns The editor; `null` until it is ready.
 */
export const useBoardFieldEditor = (
  { written, write, sending }: BoardComposerField,
  { label, className }: BoardFieldEditorOptions
): Editor | null => {
  const wasSending = useRef(false);
  // Sets whether it can be written in before the effect below puts the caret back.
  const editor = useBoardRichText({
    startsWith: written,
    onWrite: write,
    isEditable: !sending,
    attributes: { 'aria-label': label, class: className },
  });

  // Read when a send ends, and no reason of its own to follow the send again.
  const holdsNothing = useEffectEvent(() => written() === '');
  useEffect(() => {
    if (editor === null) {
      return;
    }

    if (wasSending.current && !sending) {
      if (holdsNothing()) {
        editor.commands.clearContent();
      }
      editor.commands.focus();
    }
    wasSending.current = sending;
  }, [editor, sending]);

  return editor;
};
