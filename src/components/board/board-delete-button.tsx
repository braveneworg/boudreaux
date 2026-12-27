/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useRef, useState } from 'react';

import { Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { BoardViewer } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BOARD_ACTIONS } from './board-action-entries';
import { BoardConfirm } from './board-confirm';
import { archiveSubjectOf, deleteWordsOf } from './board-delete-words';
import { returnBoardFocus } from './board-return-focus';
import { useBoardAction } from './use-board-action';

import type { BoardDeletable } from './board-delete-words';

interface BoardDeleteButtonProps {
  /** What the button deletes. */
  subject: BoardDeletable;
  viewer: BoardViewer | null;
  /** Words beside the icon, where there is room for them. */
  children?: string;
  className?: string;
  /** Told once it is deleted and the board has been read again. */
  onDeleted?: () => void;
}

/** What the checkbox says it does, by who is asked and how it stands. */
const helpOf = (isSoft: boolean, isAdmin: boolean): string => {
  if (!isSoft) {
    return 'Nobody will be able to restore it, admins included.';
  }

  const kept = 'Kept in the archive, where any moderator can restore it.';

  return isAdmin
    ? `${kept} Uncheck it to delete for good.`
    : `${kept} Only an admin can delete for good.`;
};

/**
 * A moderator's button that takes a topic, a message with its replies, a
 * tag or a category off the board, whoever it is by. It asks first. The
 * question is set to a soft delete, which archives, each time it is opened:
 * an admin alone can uncheck that and delete for good. It is a checkbox,
 * which the app does without elsewhere, because the owner asked for one
 * (ADR-0040). The outcome, a refusal included, is said in a toast.
 *
 * It is not there for anyone else, nor for the category General, which the
 * topics of a deleted category move to.
 */
export const BoardDeleteButton = ({
  subject,
  viewer,
  children,
  className,
  onDeleted,
}: BoardDeleteButtonProps) => {
  const checkboxId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [isSoft, setIsSoft] = useState(true);
  const archive = useBoardAction(BOARD_ACTIONS.archive);
  const deleteForGood = useBoardAction(BOARD_ACTIONS.deleteForGood);
  const isGeneral = subject.kind === 'category' && subject.value === 'GENERAL';

  if (viewer?.isModerator !== true || isGeneral) {
    return null;
  }

  const { control, title, description } = deleteWordsOf(subject);

  const ask = (): void => {
    // A phone hides a topic's panel once the topic is gone, and the focus with it.
    panelRef.current =
      subject.kind === 'topic'
        ? null
        : (buttonRef.current?.closest<HTMLElement>('[data-board-panel]') ?? null);
    setIsSoft(true);
    setIsAsking(true);
  };

  const remove = async (): Promise<void> => {
    const given = archiveSubjectOf(subject);
    const { success } = isSoft
      ? await archive.run(given, { done: 'Moved to the archive.' })
      : await deleteForGood.run(given, { done: 'Deleted for good.' });
    if (success) {
      onDeleted?.();
    }
  };

  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        aria-label={control}
        onClick={ask}
        className={cn(
          'h-8 gap-1.5 border border-black bg-zinc-50 text-sm font-semibold text-zinc-950 hover:bg-zinc-200',
          children === undefined ? 'w-8 p-0 has-[>svg]:px-0' : 'px-2.5 has-[>svg]:px-2.5',
          className
        )}
      >
        <Trash2 aria-hidden="true" className="size-4" />
        {children}
      </Button>
      <BoardConfirm
        title={title}
        description={description}
        confirmLabel={isSoft ? 'Delete' : 'Delete for good'}
        open={isAsking}
        onOpenChange={setIsAsking}
        restoreFocus={() =>
          returnBoardFocus({ control: buttonRef.current, panel: panelRef.current })
        }
        onConfirm={remove}
      >
        <div className="flex items-start gap-3 border-2 border-black bg-zinc-50 p-3">
          <Checkbox
            id={checkboxId}
            checked={isSoft}
            disabled={!viewer.isAdmin}
            onCheckedChange={(checked) => setIsSoft(checked === true)}
            aria-describedby={`${checkboxId}-help`}
            className="border-2 border-black"
          />
          <div className="min-w-0 text-sm text-zinc-950">
            <label htmlFor={checkboxId} className="font-semibold">
              Soft delete
            </label>
            <p id={`${checkboxId}-help`} className="m-0 mt-0.5 text-zinc-700">
              {helpOf(isSoft, viewer.isAdmin)}
            </p>
          </div>
        </div>
      </BoardConfirm>
    </>
  );
};
