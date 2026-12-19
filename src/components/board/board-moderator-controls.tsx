/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useHydrated } from '@/hooks/use-hydrated';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import { boardUsernameFormSchema } from '@/lib/validation/board-form-schema';
import type {
  BoardUsernameFormInput,
  BoardUsernameFormValues,
} from '@/lib/validation/board-form-schema';

import { boardActionCalls, toastBoardFailure } from './board-action-calls';
import { BoardModeratorList, BoardRemovedList } from './board-moderator-lists';

import type { BoardCallFailure, BoardCallResult } from './board-action-calls';

export interface BoardModeratorControlsProps {
  /** Every moderator and every member removed from the board. */
  members: BoardMemberRow[];
}

const NOT_SENT = 'That did not go through. Check your connection and try again.';

const calls = boardActionCalls(NOT_SENT);

/**
 * Where an admin says who moderates the message board, and lets a member
 * who was removed from it back. A moderator approves held messages and
 * removes members; the role is the board's own, apart from the site's. A
 * change holds from that person's next request.
 */
export const BoardModeratorControls = ({ members }: BoardModeratorControlsProps) => {
  const router = useRouter();
  const form = useForm<BoardUsernameFormInput, unknown, BoardUsernameFormValues>({
    resolver: zodResolver(boardUsernameFormSchema),
    defaultValues: { username: '' },
  });
  const [isWorking, setIsWorking] = useState(false);
  const hydrated = useHydrated();
  const moderators = members.filter(({ role }) => role === 'MODERATOR');
  const removed = members.filter(({ removedAt }) => removedAt !== null);

  /**
   * Run a change. A refusal, or a request that never arrived, goes to
   * `refused`, saying what is wrong with the username when the action said
   * so. A success is said and the list read again. The buttons are freed
   * whichever way it ends.
   */
  const run = async <T,>(
    change: () => Promise<BoardCallResult<T>>,
    done: string,
    refused: (failure: BoardCallFailure) => void
  ): Promise<boolean> => {
    setIsWorking(true);
    try {
      const result = await change();
      if (!result.success) {
        refused({ ...result, error: result.fieldErrors?.username?.at(0) ?? result.error });
        return false;
      }

      toast.success(done);
      router.refresh();
      return true;
    } finally {
      setIsWorking(false);
    }
  };

  const grant = async ({ username }: BoardUsernameFormValues): Promise<void> => {
    const granted = await run(
      () => calls.grantModerator({ username }),
      `${username} is now a moderator.`,
      ({ error }) => form.setError('username', { type: 'server', message: error })
    );
    if (granted) {
      form.reset();
    }
  };

  return (
    // "false" in the server markup, "true" once the handlers are attached:
    // an E2E click must wait for it or the click is lost.
    <div data-hydrated={hydrated} className="space-y-8">
      <Form {...form}>
        <form className="max-w-md" noValidate onSubmit={form.handleSubmit(grant)}>
          <FormField
            control={form.control}
            name="username"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Username</FormLabel>
                <div className="flex min-w-0 items-center gap-2">
                  <FormControl>
                    <Input
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="min-w-0 flex-1"
                      {...field}
                    />
                  </FormControl>
                  <Button type="submit" disabled={isWorking}>
                    Make moderator
                  </Button>
                </div>
                <FormMessage role="alert" />
              </FormItem>
            )}
          />
        </form>
      </Form>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Moderators</h2>
        <BoardModeratorList
          moderators={moderators}
          isWorking={isWorking}
          onRemove={async (username) => {
            await run(
              () => calls.removeModerator({ username }),
              `${username} is no longer a moderator.`,
              toastBoardFailure
            );
          }}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Removed from the board</h2>
        <BoardRemovedList
          removed={removed}
          isWorking={isWorking}
          onRestore={({ userId, username }) =>
            void run(
              () => calls.restore({ userId }),
              `${username ?? 'This member'} is back on the board.`,
              toastBoardFailure
            )
          }
        />
      </section>
    </div>
  );
};
