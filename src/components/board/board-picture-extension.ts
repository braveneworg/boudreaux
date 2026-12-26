/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';

import { toBoardPictureWrap } from '@/lib/constants/board-pictures';
import type { BoardPictureWrap } from '@/lib/constants/board-pictures';

import { BoardPictureNodeView } from './board-picture-node-view';

import type { Editor } from '@tiptap/react';

export const BOARD_PICTURE_NODE = 'boardPicture';

/** A picture as the editor holds it, and as it asks for it to be posted. */
export interface BoardPictureNodeAttributes {
  pictureId: string;
  wrap: BoardPictureWrap;
  /** What it shows, in its author's words. */
  alt: string;
  /** The song that plays under it; `null` for none. */
  songId: string | null;
  /** That song's title, for the editor to show. It is not posted. */
  songTitle: string | null;
}

/** An attribute the node keeps in one `data-` attribute of its `<figure>`. */
const keptAs = (name: string, read: (value: string | null) => string | null) => ({
  default: read(null),
  parseHTML: (element: HTMLElement) => read(element.getAttribute(name)),
});

/**
 * A picture in the message editor (ADR-0039): one block that is picked up,
 * moved and deleted whole. Its HTML names the picture and never says where
 * it is read from; the server takes the description and the song from here
 * when the message is posted.
 */
export const BoardPictureExtension = Node.create({
  name: BOARD_PICTURE_NODE,
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      pictureId: keptAs('data-picture', (value) => value ?? ''),
      wrap: keptAs('data-wrap', toBoardPictureWrap),
      alt: keptAs('data-alt', (value) => value ?? ''),
      songId: keptAs('data-song', (value) => value),
      songTitle: keptAs('data-song-title', (value) => value),
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-picture]' }];
  },

  renderHTML({ node }) {
    const { pictureId, wrap, alt, songId, songTitle } = node.attrs as BoardPictureNodeAttributes;

    return [
      'figure',
      {
        'data-picture': pictureId,
        'data-wrap': wrap,
        'data-alt': alt,
        ...(songId !== null && { 'data-song': songId, 'data-song-title': songTitle ?? '' }),
      },
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(BoardPictureNodeView);
  },
});

/** How many pictures an editor holds. */
export const boardPictureCount = (editor: Editor): number => {
  let count = 0;
  editor.state.doc.descendants((node) => {
    count += node.type.name === BOARD_PICTURE_NODE ? 1 : 0;
  });

  return count;
};

/**
 * Put a picture where the caret is. One with text beside it goes in front of
 * the paragraph being written, since text only runs round what comes before
 * it. One on its own line goes after that paragraph, and the caret goes under it.
 */
export const insertBoardPicture = (editor: Editor, attrs: BoardPictureNodeAttributes): void => {
  const { doc, selection } = editor.state;
  const { $from } = selection;
  const picture = { type: BOARD_PICTURE_NODE, attrs };
  const isInText = $from.depth > 0;
  const isBeside = attrs.wrap !== 'none' || $from.parent.content.size === 0;
  if (isInText && isBeside) {
    editor
      .chain()
      .insertContentAt($from.before(1), picture, { updateSelection: false })
      .focus()
      .run();
    return;
  }

  const at = isInText ? $from.after(1) : selection.to;
  const isLast = at === doc.content.size;
  editor
    .chain()
    .insertContentAt(at, isLast ? [picture, { type: 'paragraph' }] : picture)
    .focus(at + 2)
    .run();
};
