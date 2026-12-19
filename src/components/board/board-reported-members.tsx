/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useInfiniteReportedUsersQuery } from '@/hooks/queries/use-infinite-reported-users-query';
import { useDebounce } from '@/hooks/use-debounce';
import { useHydrated } from '@/hooks/use-hydrated';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import { queryKeys } from '@/lib/query-keys';
import {
  REPORTED_USERS_SEARCH_MAX,
  type ReportedUserDto,
} from '@/lib/validation/abuse-report-schema';

import { boardActionCalls, toastBoardFailure } from './board-action-calls';
import { BoardConfirm, removalQuestion } from './board-confirm';
import { BoardTime } from './board-time';

const NOT_SENT = 'That did not go through. Check your connection and try again.';

const calls = boardActionCalls(NOT_SENT);

interface ReportedMemberRowProps {
  member: ReportedUserDto;
  isWorking: boolean;
  /** Removes the member or lets them back; the removal's question stays open until this settles. */
  onChange: (member: ReportedUserDto) => Promise<void>;
}

/**
 * One reported member: who, how often, when last, and the way off or back
 * on the board. The way off asks first; the way back does not.
 */
const ReportedMemberRow = ({ member, isWorking, onChange }: ReportedMemberRowProps) => {
  /** The member as a button and its question name them. */
  const who = member.username ?? 'this member';
  const reports = `${member.reportCount} ${member.reportCount === 1 ? 'report' : 'reports'}`;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="truncate font-medium">{member.username ?? 'No username'}</p>
        <p className="text-muted-foreground truncate text-sm">{member.email}</p>
        <p className="text-sm">
          {reports}, the latest{' '}
          <BoardTime iso={member.latestReportedAt} className="whitespace-nowrap" />
        </p>
        {member.removedFromBoard && <p className="text-sm font-medium">Removed from the board</p>}
      </div>
      {member.removedFromBoard ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isWorking}
          aria-label={`Let ${who} back on the board`}
          onClick={() => void onChange(member)}
        >
          Let back
        </Button>
      ) : (
        <BoardConfirm
          {...removalQuestion(who)}
          trigger={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isWorking}
              aria-label={`Remove ${who} from the board`}
            >
              Remove from the board
            </Button>
          }
          onConfirm={() => onChange(member)}
        />
      )}
    </li>
  );
};

interface ReportedMemberListProps {
  members: ReportedUserDto[];
  /** What the list was searched for; empty when it was not. */
  sought: string;
  isWorking: boolean;
  onChange: (member: ReportedUserDto) => Promise<void>;
}

/** The members, or why there are none: nobody reported, or nobody matching the search. */
const ReportedMemberList = ({ members, sought, isWorking, onChange }: ReportedMemberListProps) =>
  members.length === 0 ? (
    <p className="text-sm">
      {sought ? 'No reported member matches that search.' : 'Nobody has been reported.'}
    </p>
  ) : (
    <ul aria-label="Reported members" className="divide-y border-y">
      {members.map((member) => (
        <ReportedMemberRow
          key={member.userId}
          member={member}
          isWorking={isWorking}
          onChange={onChange}
        />
      ))}
    </ul>
  );

/**
 * The users who have been reported for abuse, for the admins who decide
 * what to do about them: each can be removed from the message board, which
 * hides everything they posted, or let back. Who reported them is never
 * shown.
 */
export const BoardReportedMembers = () => {
  const [search, setSearch] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const hydrated = useHydrated();
  const sought = useDebounce(search);
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } =
    useInfiniteReportedUsersQuery(sought);

  useInfiniteScroll(sentinelRef, { hasNextPage, isFetchingNextPage, fetchNextPage });

  /** Remove a member or let them back. The buttons are freed whichever way it ends. */
  const change = async ({ userId, username, removedFromBoard }: ReportedUserDto): Promise<void> => {
    const name = username ?? 'This member';
    setIsWorking(true);
    try {
      const result = await (removedFromBoard ? calls.restore({ userId }) : calls.kick({ userId }));
      if (!result.success) {
        toastBoardFailure(result);
        return;
      }

      toast.success(
        removedFromBoard ? `${name} is back on the board.` : `${name} is removed from the board.`
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.abuseReports.all });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    // "false" in the server markup, "true" once the handlers are attached:
    // an E2E click must wait for it or the click is lost.
    <div data-hydrated={hydrated} className="max-w-2xl space-y-4">
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by username or email"
        aria-label="Search reported members"
        maxLength={REPORTED_USERS_SEARCH_MAX}
        autoComplete="off"
        className="max-w-md"
      />

      {isPending && <p role="status">Loading the reported members…</p>}

      {isError && (
        <p role="alert" className="flex flex-wrap items-center gap-3">
          The reported members could not be loaded.
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </p>
      )}

      {data !== undefined && (
        <ReportedMemberList
          members={data.pages.flatMap(({ rows }) => rows)}
          sought={sought}
          isWorking={isWorking}
          onChange={change}
        />
      )}

      <div ref={sentinelRef} className="min-h-8">
        {isFetchingNextPage && <p role="status">Loading more reported members…</p>}
      </div>
    </div>
  );
};
