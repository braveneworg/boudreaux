/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface BoardLanguageWarningProps {
  open: boolean;
  /** Why it was refused: which word, where, and why it is not allowed. */
  message: string;
  onClose: () => void;
  /** Puts focus back in what is to be changed, once the warning has gone. */
  restoreFocus: () => void;
}

/**
 * The warning shown when a message or a topic is refused for a word the language filter
 * blocks. What was written is kept behind it, to be changed and sent again.
 */
export const BoardLanguageWarning = ({
  open,
  message,
  onClose,
  restoreFocus,
}: BoardLanguageWarningProps) => (
  <AlertDialog open={open} onOpenChange={onClose}>
    <AlertDialogContent
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>Your post wasn’t sent</AlertDialogTitle>
        <AlertDialogDescription className="text-base wrap-anywhere text-zinc-950">
          {message}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogAction>Change it</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);
