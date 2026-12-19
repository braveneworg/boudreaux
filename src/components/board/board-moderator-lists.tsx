/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { Button } from '@/components/ui/button';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardConfirm } from './board-confirm';
import { BoardTime } from './board-time';

const LIST_CLASS = 'max-w-md divide-y border-y';
const ROW_CLASS = 'flex items-center justify-between gap-3 py-2';
const NAME_CLASS = 'min-w-0 truncate font-medium';

interface ModeratorListProps {
  moderators: BoardMemberRow[];
  isWorking: boolean;
  /** Takes the role back; its question stays open until this settles. */
  onRemove: (username: string) => Promise<void>;
}

/** The moderators, each with the way to take the role back, which asks first. */
export const BoardModeratorList = ({ moderators, isWorking, onRemove }: ModeratorListProps) =>
  moderators.length === 0 ? (
    <p className="text-sm">No moderators yet. Admins moderate the board.</p>
  ) : (
    <ul aria-label="Moderators" className={LIST_CLASS}>
      {moderators.map(({ userId, username }) => (
        <li key={userId} className={ROW_CLASS}>
          <span className={NAME_CLASS}>{username ?? 'No username'}</span>
          {/* The role is taken back by username: without one there is no button. */}
          {username !== null && (
            <BoardConfirm
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isWorking}
                  aria-label={`Remove ${username} as a moderator`}
                >
                  Remove
                </Button>
              }
              title={`Remove ${username} as a moderator?`}
              description="They will no longer approve messages or remove members. You can make them a moderator again."
              confirmLabel="Remove moderator"
              onConfirm={() => onRemove(username)}
            />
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
export const BoardRemovedList = ({ removed, isWorking, onRestore }: RemovedListProps) =>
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
