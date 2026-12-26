/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useState } from 'react';

import { useEditor } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';

import { isHttpsUrl } from '@/lib/utils/is-https-url';

import { BoardPictureExtension } from './board-picture-extension';

import type { Editor } from '@tiptap/react';

/**
 * What a message can hold: paragraphs, line breaks, bold, italic, https
 * links and pictures. Everything else StarterKit offers is off, so a paste
 * carrying a list or a heading lands as plain paragraphs. The server
 * sanitizes again and marks the mentions: this is a convenience, never the
 * control.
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

interface BoardRichTextOptions {
  /** What it starts with, as HTML. Read once: from then on it holds its own copy. */
  startsWith: () => string;
  /** Told of every change, with the HTML it now holds; empty when nothing is written. */
  onWrite: (bodyHtml: string) => void;
  /** Whether it can be written in now. */
  isEditable: boolean;
  /** The attributes of the element that is typed in: its name, its classes. */
  attributes: Record<string, string>;
}

/**
 * The board's rich-text editor, as everything a member writes there is
 * written in: a message, a reply, and what a new topic is for.
 *
 * @returns The editor; `null` until it is ready.
 */
export const useBoardRichText = ({
  startsWith,
  onWrite,
  isEditable,
  attributes,
}: BoardRichTextOptions): Editor | null => {
  const [content] = useState(startsWith);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: EXTENSIONS,
    content,
    // What is kept is the editor's own HTML, which has no space that is not written.
    parseOptions: { preserveWhitespace: 'full' },
    onUpdate: ({ editor: now }) => onWrite(now.isEmpty ? '' : now.getHTML()),
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', ...attributes } },
  });

  useEffect(() => {
    editor?.setEditable(isEditable, false);
  }, [editor, isEditable]);

  return editor;
};
