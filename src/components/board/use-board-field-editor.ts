/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { useEditor } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';

import { isHttpsUrl } from '@/lib/utils/is-https-url';

import { BoardPictureExtension } from './board-picture-extension';

import type { BoardComposerField } from './board-composer';
import type { Editor } from '@tiptap/react';

/**
 * What a message can hold: paragraphs, line breaks, bold, italic, https
 * links and pictures. Everything else StarterKit offers is off, so a paste carrying a
 * list or a heading lands as plain paragraphs. The server sanitizes again
 * and marks the mentions: this is a convenience, never the control.
 */
const EXTENSIONS = [
  StarterKit.configure({
    blockquote: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    underline: false,
    heading: false,
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: 'https',
      isAllowedUri: (url) => isHttpsUrl(url),
    },
  }),
  BoardPictureExtension,
];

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
  const [startsWith] = useState(written);
  const wasSending = useRef(false);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: EXTENSIONS,
    content: startsWith,
    // What is kept is the editor's own HTML, which has no space that is not written.
    parseOptions: { preserveWhitespace: 'full' },
    onUpdate: ({ editor: now }) => write(now.isEmpty ? '' : now.getHTML()),
    editorProps: {
      attributes: {
        'aria-label': label,
        role: 'textbox',
        'aria-multiline': 'true',
        class: className,
      },
    },
  });

  // Read when a send ends, and no reason of its own to follow the send again.
  const holdsNothing = useEffectEvent(() => written() === '');
  useEffect(() => {
    if (editor === null) {
      return;
    }

    editor.setEditable(!sending, false);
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
