/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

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

import { BOARD_ACTIONS } from './board-action-entries';
import { BoardModeratorList, BoardRemovedList } from './board-moderator-lists';
import { useBoardAction } from './use-board-action';

export interface BoardModeratorControlsProps {
  /** Every moderator and every member removed from the board. */
  members: BoardMemberRow[];
}

/**
 * Where an admin says who moderates the message board, and lets a member
 * who was removed from it back, as a moderator does on the board's own
 * page. A moderator approves held messages, removes members and lets them
 * back; the role is the board's own, apart from the site's. A change holds
 * from that person's next request.
 */
export const BoardModeratorControls = ({ members }: BoardModeratorControlsProps) => {
  const form = useForm<BoardUsernameFormInput, unknown, BoardUsernameFormValues>({
    resolver: zodResolver(boardUsernameFormSchema),
    defaultValues: { username: '' },
  });
  const grantModerator = useBoardAction(BOARD_ACTIONS.grantModerator);
  const removeModerator = useBoardAction(BOARD_ACTIONS.removeModerator);
  const restore = useBoardAction(BOARD_ACTIONS.restore);
  /** One change at a time: each of the three disables every button on the page. */
  const isWorking = grantModerator.busy || removeModerator.busy || restore.busy;
  const hydrated = useHydrated();
  const moderators = members.filter(({ role }) => role === 'MODERATOR');
  const removed = members.filter(({ removedAt }) => removedAt !== null);

  /** Make a member a moderator. Why not is said under the field, in its words for the username. */
  const grant = async ({ username }: BoardUsernameFormValues): Promise<void> => {
    const result = await grantModerator.run(
      { username },
      { done: `${username} is now a moderator.` }
    );
    if (!result.success) {
      form.setError('username', { type: 'server', message: result.error });
      return;
    }

    form.reset();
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
            await removeModerator.run(
              { username },
              { done: `${username} is no longer a moderator.` }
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
            void restore.run(
              { userId },
              { done: `${username ?? 'This member'} is back on the board.` }
            )
          }
        />
      </section>
    </div>
  );
};
