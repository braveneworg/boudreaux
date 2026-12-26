/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { BoardAttachingRow } from '@/lib/types/domain/board';

import { BoardConfirm } from './board-confirm';

interface BoardAttachingListProps {
  /** The members a moderator let attach, the most recently let first. */
  members: BoardAttachingRow[];
  /** Whether the reader is an admin, who alone makes a super user from here, or stops one. */
  isAdmin: boolean;
  /** While a change to who can attach is on its way. */
  isWorking: boolean;
  /** Takes the leave to attach back; its question stays open until this settles. */
  onStop: (username: string) => Promise<void>;
  /** Makes the member a super user, whose uploads are not held, or stops that. */
  onExempt: (username: string, exempt: boolean) => void;
}

/**
 * The members who can attach video and audio, each with whether what they
 * attach waits for approval. A moderator takes the leave back, which asks
 * first; an admin also makes or unmakes a super user. Both act by username, so a
 * member whose account has none any more is listed without controls.
 */
export const BoardAttachingList = ({
  members,
  isAdmin,
  isWorking,
  onStop,
  onExempt,
}: BoardAttachingListProps) => (
  <ul
    aria-label="Members who can attach"
    className="divide-y-2 divide-black border-y-2 border-black"
  >
    {members.map(({ userId, username, exempt }) => (
      <li
        key={userId}
        className="flex flex-wrap items-center justify-between gap-3 bg-white px-5 py-3"
      >
        <span className="min-w-0">
          <span className="block truncate text-base font-semibold text-zinc-950">
            {username ?? 'No username'}
          </span>
          <span className="block text-sm text-zinc-800">
            {exempt
              ? 'Super user: nothing they upload waits'
              : 'What they upload waits for approval'}
          </span>
        </span>
        {username !== null && (
          <span className="flex items-center gap-4">
            {isAdmin && (
              <span className="flex items-center gap-2">
                <Switch
                  id={`exempt-${userId}`}
                  checked={exempt}
                  disabled={isWorking}
                  aria-label={`Make ${username} a super user`}
                  onCheckedChange={(checked) => onExempt(username, checked)}
                />
                <label htmlFor={`exempt-${userId}`} className="text-sm font-medium text-zinc-950">
                  Super user
                </label>
              </span>
            )}
            <BoardConfirm
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isWorking}
                  aria-label={`Stop letting ${username} attach`}
                >
                  Stop
                </Button>
              }
              title={`Stop letting ${username} attach?`}
              description="They will no longer attach video or audio to a message. What they have posted stays. If they are a super user, that ends too."
              confirmLabel="Stop letting attach"
              onConfirm={() => onStop(username)}
            />
          </span>
        )}
      </li>
    ))}
  </ul>
);
