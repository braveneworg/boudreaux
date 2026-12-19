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
import { boardUsernameFormSchema } from '@/lib/validation/board-form-schema';
import type {
  BoardUsernameFormInput,
  BoardUsernameFormValues,
} from '@/lib/validation/board-form-schema';

interface BoardAttachingFormProps {
  /** While a change to who can attach is on its way. */
  isWorking: boolean;
  /**
   * Lets the user with that username attach. Resolves to `null` once they
   * can, and to why not otherwise, in words for under the field.
   */
  onAllow: (username: string) => Promise<string | null>;
}

/**
 * The form a moderator names a member in to let them attach video and
 * audio. A refusal is said under the field and what was typed is kept; the
 * field is emptied once the member can attach.
 */
export const BoardAttachingForm = ({ isWorking, onAllow }: BoardAttachingFormProps) => {
  const form = useForm<BoardUsernameFormInput, unknown, BoardUsernameFormValues>({
    resolver: zodResolver(boardUsernameFormSchema),
    defaultValues: { username: '' },
  });

  const allow = async ({ username }: BoardUsernameFormValues): Promise<void> => {
    const refusal = await onAllow(username);
    if (refusal === null) {
      form.reset();
      return;
    }

    form.setError('username', { type: 'server', message: refusal });
  };

  return (
    <Form {...form}>
      <form className="max-w-md" noValidate onSubmit={form.handleSubmit(allow)}>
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
                    className="min-w-0 flex-1 bg-white"
                    {...field}
                  />
                </FormControl>
                <Button type="submit" disabled={isWorking}>
                  Let attach
                </Button>
              </div>
              <FormMessage role="alert" />
            </FormItem>
          )}
        />
      </form>
    </Form>
  );
};
