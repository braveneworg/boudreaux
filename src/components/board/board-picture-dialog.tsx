/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';
import type { ReactElement } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { BOARD_PICTURES_FULL_MESSAGE } from '@/lib/constants/board-pictures';

import { BoardPictureForm } from './board-picture-form';

import type { BoardPictureNodeAttributes } from './board-picture-extension';
import type { BoardWriting } from './board-writing';

interface BoardPictureDialogProps {
  /** What the picture goes in. */
  writing: BoardWriting;
  /** The control that opens it. Focus goes back there when nothing is inserted. */
  trigger: ReactElement;
  /** Whether a message with a picture waits for a moderator. */
  isHeld: boolean;
  /** Whether the message holds as many pictures as it can. */
  isFull: boolean;
  /** Called with the picture once it is ready, and the dialog has closed. */
  onInsert: (picture: BoardPictureNodeAttributes) => void;
}

/**
 * Adds one picture to a message: the file, what it shows, how the text runs
 * round it, and the song it plays. It says up front that a message with a
 * picture is held for a moderator, when it is, so the wait is no surprise.
 */
export const BoardPictureDialog = ({
  writing,
  trigger,
  isHeld,
  isFull,
  onInsert,
}: BoardPictureDialogProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const chosen = useRef<BoardPictureNodeAttributes | null>(null);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onCloseAutoFocus={(event) => {
          // The dialog holds focus until it has gone: only then can the editor take it.
          if (chosen.current !== null) {
            event.preventDefault();
            onInsert(chosen.current);
            chosen.current = null;
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Add a picture</DialogTitle>
          <DialogDescription>
            {isHeld
              ? `A ${writing} with a picture waits for a moderator before anyone else can see it.`
              : 'Everyone on the board sees it as soon as you post.'}
          </DialogDescription>
        </DialogHeader>
        {isFull ? (
          <p className="m-0 text-base">
            {BOARD_PICTURES_FULL_MESSAGE} Take one out to add another.
          </p>
        ) : (
          <BoardPictureForm
            onCancel={() => setIsOpen(false)}
            onInsert={(picture) => {
              chosen.current = picture;
              setIsOpen(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
