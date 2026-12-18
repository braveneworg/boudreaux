/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { useRouter } from 'next/navigation';

import { toast } from 'sonner';

import { Button } from '@/app/components/ui/button';
import { Input } from '@/app/components/ui/input';
import { Label } from '@/app/components/ui/label';
import { useHydrated } from '@/hooks/use-hydrated';
import {
  grantBoardModeratorAction,
  removeBoardModeratorAction,
  restoreBoardMemberAction,
} from '@/lib/actions/board-moderation-actions';
import type { BoardActionResult, BoardMemberRow } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardTime } from './board-time';

export interface BoardModeratorControlsProps {
  /** Every moderator and every member removed from the board. */
  members: BoardMemberRow[];
}

const LIST_CLASS = 'max-w-md divide-y border-y';
const ROW_CLASS = 'flex items-center justify-between gap-3 py-2';
const NAME_CLASS = 'min-w-0 truncate font-medium';

interface ModeratorListProps {
  moderators: BoardMemberRow[];
  isWorking: boolean;
  onRemove: (username: string) => void;
}

/** The moderators, each with the way to take the role back. */
const ModeratorList = ({ moderators, isWorking, onRemove }: ModeratorListProps) =>
  moderators.length === 0 ? (
    <p className="text-sm">No moderators yet. Admins moderate the board.</p>
  ) : (
    <ul aria-label="Moderators" className={LIST_CLASS}>
      {moderators.map(({ userId, username }) => (
        <li key={userId} className={ROW_CLASS}>
          <span className={NAME_CLASS}>{username ?? 'No username'}</span>
          {/* The role is taken back by username: without one there is no button. */}
          {username !== null && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isWorking}
              aria-label={`Remove ${username} as a moderator`}
              onClick={() => onRemove(username)}
            >
              Remove
            </Button>
          )}
        </li>
      ))}
    </ul>
  );

interface RemovedListProps {
  removed: BoardMemberRow[];
  isWorking: boolean;
  onRestore: (member: BoardMemberRow) => void;
}

/** The members removed from the board, each with the day it happened and the way back. */
const RemovedList = ({ removed, isWorking, onRestore }: RemovedListProps) =>
  removed.length === 0 ? (
    <p className="text-sm">Nobody is removed from the board.</p>
  ) : (
    <ul aria-label="Removed from the board" className={LIST_CLASS}>
      {removed.map((member) => (
        <li key={member.userId} className={ROW_CLASS}>
          <span className="min-w-0">
            <span className={cn(NAME_CLASS, 'block')}>{member.username ?? 'No username'}</span>
            {member.removedAt !== null && (
              <BoardTime iso={member.removedAt} className="text-muted-foreground block text-sm" />
            )}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isWorking}
            aria-label={`Let ${member.username ?? 'this member'} back on the board`}
            onClick={() => onRestore(member)}
          >
            Let back
          </Button>
        </li>
      ))}
    </ul>
  );

/**
 * Where an admin says who moderates the message board, and lets a member
 * who was removed from it back. A moderator approves held messages and
 * removes members; the role is the board's own, apart from the site's. A
 * change holds from that person's next request.
 */
export const BoardModeratorControls = ({ members }: BoardModeratorControlsProps) => {
  const router = useRouter();
  const usernameId = useId();
  const errorId = useId();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const hydrated = useHydrated();
  const moderators = members.filter(({ role }) => role === 'MODERATOR');
  const removed = members.filter(({ removedAt }) => removedAt !== null);

  /** Run a change; a refusal goes to `refused`, a success is said and the list read again. */
  const run = async <T,>(
    change: () => Promise<BoardActionResult<T>>,
    done: string,
    refused: (reason: string) => void
  ): Promise<boolean> => {
    setIsWorking(true);
    const result = await change();
    setIsWorking(false);
    if (!result.success) {
      refused(result.fieldErrors?.username?.at(0) ?? result.error);
      return false;
    }

    toast.success(done);
    router.refresh();
    return true;
  };

  const grant = async (): Promise<void> => {
    // A username is often pasted from a message, where it carries its @.
    const username = typed.trim().replace(/^@/, '');
    if (username === '') {
      return;
    }

    setError('');
    const granted = await run(
      () => grantBoardModeratorAction({ username }),
      `${username} is now a moderator.`,
      setError
    );
    if (granted) {
      setTyped('');
    }
  };

  return (
    // "false" in the server markup, "true" once the handlers are attached:
    // an E2E click must wait for it or the click is lost.
    <div data-hydrated={hydrated} className="space-y-8">
      <form
        className="max-w-md space-y-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void grant();
        }}
      >
        <Label htmlFor={usernameId}>Username</Label>
        <div className="flex min-w-0 items-center gap-2">
          <Input
            id={usernameId}
            value={typed}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error !== ''}
            aria-describedby={error !== '' ? errorId : undefined}
            className="min-w-0 flex-1"
            onChange={(event) => {
              setTyped(event.target.value);
              setError('');
            }}
          />
          <Button type="submit" disabled={isWorking}>
            Make moderator
          </Button>
        </div>
        {error !== '' && (
          <p id={errorId} role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
      </form>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Moderators</h2>
        <ModeratorList
          moderators={moderators}
          isWorking={isWorking}
          onRemove={(username) =>
            void run(
              () => removeBoardModeratorAction({ username }),
              `${username} is no longer a moderator.`,
              toast.error
            )
          }
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Removed from the board</h2>
        <RemovedList
          removed={removed}
          isWorking={isWorking}
          onRestore={({ userId, username }) =>
            void run(
              () => restoreBoardMemberAction({ userId }),
              `${username ?? 'This member'} is back on the board.`,
              toast.error
            )
          }
        />
      </section>
    </div>
  );
};
