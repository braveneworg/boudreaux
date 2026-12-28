/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { MouseEvent, ReactElement, ReactNode } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

/** What a moderator or member is asked before the board does something for them. */
export interface BoardQuestion {
  /** The question itself. */
  title: string;
  /** What going ahead does. */
  description: string;
  /** The words on the button that goes ahead: the action's own name. */
  confirmLabel: string;
}

/** A question its own control opens. Focus goes back to that control. */
interface AskedByTrigger {
  /** The control that asks: pressing it opens the question. */
  trigger: ReactElement;
  open?: undefined;
  onOpenChange?: undefined;
  restoreFocus?: undefined;
}

/** A question its caller opens, once something else has been checked. */
interface AskedByCaller {
  trigger?: undefined;
  open: boolean;
  /** Told when the reader closes the question, and when it closes after a yes. */
  onOpenChange: (open: boolean) => void;
  /**
   * Puts focus back once the question has closed. There is no control of
   * its own for focus to return to, and without this it is left on the page.
   */
  restoreFocus: () => void;
}

type BoardConfirmProps = BoardQuestion &
  (AskedByTrigger | AskedByCaller) & {
    /** What yes runs. Cancel and Escape run nothing. */
    onConfirm: () => Promise<void>;
    /** What else the reader can choose with a yes, under the question. */
    children?: ReactNode;
  };

/**
 * The question the board asks before it approves or removes a message,
 * removes a member, takes a moderator's role back, or sends a report of
 * abuse. Nothing happens until the reader says yes.
 *
 * A yes is taken once. It holds the question open until the action has
 * settled and then closes it, and no other yes is taken meanwhile, nor while
 * the question fades out with its buttons still in the page. A question
 * that closes this way returns focus to a control its caller has freed by
 * then.
 *
 * Yes is marked unavailable, not disabled: a disabled button drops focus,
 * and the keyboard would leave the question. Cancel and Escape close the
 * question at any time, so an action that never answers does not hold the
 * reader in it. A yes already given still runs to its end, and a caller
 * whose control is still switched off for it gets no focus back: that is
 * left on the page.
 */
export const BoardConfirm = ({
  title,
  description,
  confirmLabel,
  onConfirm,
  trigger,
  open,
  onOpenChange,
  restoreFocus,
  children,
}: BoardConfirmProps) => {
  const [isOpenHere, setIsOpenHere] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);
  const isOpen = open ?? isOpenHere;
  const setOpen = onOpenChange ?? setIsOpenHere;
  const takesNoAnswer = isAnswering || !isOpen;

  const answer = async (event: MouseEvent<HTMLButtonElement>): Promise<void> => {
    // The dialog would close on this press. It closes below, once the action has settled.
    event.preventDefault();
    if (takesNoAnswer) {
      return;
    }

    setIsAnswering(true);
    try {
      await onConfirm();
    } finally {
      setIsAnswering(false);
      setOpen(false);
    }
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={setOpen}>
      {trigger !== undefined && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent
        onCloseAutoFocus={
          restoreFocus &&
          ((event) => {
            event.preventDefault();
            restoreFocus();
          })
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            aria-disabled={takesNoAnswer}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            onClick={(event) => void answer(event)}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

/**
 * The question asked before a member is removed from the board, wherever a
 * moderator or an admin does it.
 *
 * @param name - The member as the question names them.
 */
export const removalQuestion = (name: string): BoardQuestion => ({
  title: `Remove ${name} from the board?`,
  description:
    'They will not be able to post, and every message they wrote will be hidden. A moderator can let them back.',
  confirmLabel: 'Remove from the board',
});
