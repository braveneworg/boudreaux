/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';

import { NodeViewWrapper } from '@tiptap/react';
import { Music, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { boardPictureFilePath } from '@/lib/board/board-paths';
import { BOARD_PICTURE_WRAPS } from '@/lib/constants/board-pictures';
import { cn } from '@/lib/utils';

import { boardPictureClass } from './board-picture-layout';
import { BoardPictureWrapSketch, boardPictureWrapLabel } from './board-picture-wrap-choice';

import type { BoardPictureNodeAttributes } from './board-picture-extension';
import type { NodeViewProps } from '@tiptap/react';

const TOOL =
  'size-8 rounded-none p-0 text-zinc-950 hover:bg-black/10 aria-pressed:bg-menu-item-yellow-200';

/**
 * A picture as its author sees it while they write: laid out as it will be
 * on the board, with the ways to change that and to take it out, which show
 * when it is pointed at, tapped or reached by keyboard. It can be dragged
 * to another place in the text.
 */
export const BoardPictureNodeView = ({
  node,
  selected,
  editor,
  updateAttributes,
  deleteNode,
}: NodeViewProps) => {
  const { pictureId, wrap, alt, songTitle } = node.attrs as BoardPictureNodeAttributes;
  const [didNotLoad, setDidNotLoad] = useState(false);

  return (
    <NodeViewWrapper
      as="figure"
      data-drag-handle=""
      className={cn(
        'group relative min-h-10 min-w-36 cursor-grab border-2 border-black bg-zinc-200 active:cursor-grabbing',
        boardPictureClass(wrap),
        selected && 'outline-2 outline-offset-2 outline-black'
      )}
    >
      {didNotLoad ? (
        <p className="m-0 px-3 pt-12 pb-3 text-sm">
          This picture did not load. You can still send it, or take it out and add it again.
        </p>
      ) : (
        // Read from the board's own address, which answers its author alone.
        <img
          src={boardPictureFilePath(pictureId, 'card')}
          alt={alt}
          draggable={false}
          onError={() => setDidNotLoad(true)}
          className="block h-auto max-h-56 max-w-full"
        />
      )}
      {songTitle !== null && (
        <p className="m-0 flex h-8 w-0 min-w-full items-center gap-1.5 bg-black px-2 text-[13px] font-semibold text-zinc-50">
          <Music aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate">{songTitle}</span>
        </p>
      )}
      {editor.isEditable && (
        <div
          role="group"
          aria-label={alt === '' ? 'Picture' : `Picture: ${alt}`}
          className={cn(
            'absolute top-1 left-1 flex border-2 border-black bg-zinc-50 transition-opacity',
            !selected &&
              !didNotLoad &&
              'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100'
          )}
        >
          {BOARD_PICTURE_WRAPS.map((option) => (
            <Button
              key={option}
              type="button"
              variant="ghost"
              aria-label={boardPictureWrapLabel(option)}
              aria-pressed={wrap === option}
              className={TOOL}
              onClick={() => updateAttributes({ wrap: option })}
            >
              <BoardPictureWrapSketch wrap={option} className="h-4.5 w-6" />
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            aria-label="Take the picture out"
            className={TOOL}
            onClick={() => {
              deleteNode();
              editor.commands.focus();
            }}
          >
            <Trash2 aria-hidden="true" className="size-4" />
          </Button>
        </div>
      )}
    </NodeViewWrapper>
  );
};
