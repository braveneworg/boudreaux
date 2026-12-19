/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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

import { boardActionCalls } from './board-action-calls';
import { BoardConfirm } from './board-confirm';

import type { AbuseReportRefusal } from './board-action-calls';

interface BoardReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const NOT_SENT = 'The report was not sent. Try again.';

const calls = boardActionCalls(NOT_SENT);

/** Why a report was refused, in the reader's words. */
const refusalMessage = ({ error, retryAfterSeconds, fieldErrors }: AbuseReportRefusal): string => {
  const wait = retryAfterSeconds === undefined ? 'a little while' : `${retryAfterSeconds} seconds`;
  const messages = new Map<AbuseReportRefusal['error'], string>([
    ['rate_limited', `You reported someone a moment ago. Try again in ${wait}.`],
    ['self_report', 'You cannot report your own account.'],
    ['unauthorized', 'Sign in to report abuse.'],
    ['invalid', fieldErrors?.reportedUsername?.[0] ?? 'Enter a username.'],
  ]);

  return messages.get(error) ?? NOT_SENT;
};

/**
 * Reports a member to the label's admins through the site's abuse reports.
 * It takes a username, with or without its `@`, and asks before it sends:
 * a report writes to every admin. The report is anonymous to the person
 * reported. A refusal is said under the field, and a report that went
 * through replaces the form with a line that says so.
 *
 * The question is opened from here, once the username is a valid one, so it
 * has no control of its own for focus to return to: this says where focus
 * goes when it closes.
 */
export const BoardReportDialog = ({ open, onOpenChange }: BoardReportDialogProps) => {
  const form = useForm<BoardUsernameFormInput, unknown, BoardUsernameFormValues>({
    resolver: zodResolver(boardUsernameFormSchema),
    defaultValues: { username: '' },
  });
  const [sent, setSent] = useState(false);
  /** The member the question is about. Kept while the question closes, so its words do not change. */
  const [reported, setReported] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  /**
   * A report is on its way. The question covers the form for as long, unless
   * its reader closes it: the form then takes no other report until this one
   * is answered, or the answer would land on a question about someone else.
   */
  const [isSending, setIsSending] = useState(false);
  const sendRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const handleOpenChange = (next: boolean): void => {
    if (!next) {
      form.reset();
      setSent(false);
    }
    onOpenChange(next);
  };

  /**
   * Back to the button that asked. To Close once a sent report has replaced
   * the form, and to the field while that button is off for a report still
   * on its way: a disabled button cannot take focus.
   */
  const restoreFocus = (): void => {
    const canAskAgain = sendRef.current?.disabled === false;
    const button = canAskAgain ? sendRef.current : closeRef.current;
    if (button === null) {
      form.setFocus('username');
      return;
    }

    button.focus();
  };

  /** The username is a valid one: ask before the report is sent. */
  const ask = ({ username }: BoardUsernameFormValues): void => {
    setReported(username);
    setIsAsking(true);
  };

  const refuse = (message: string): void => form.setError('username', { type: 'server', message });

  const send = async (): Promise<void> => {
    setIsSending(true);
    try {
      const result = await calls.reportAbuse({ reportedUsername: reported });
      if (result.success) {
        setSent(true);
        return;
      }

      // A call that threw comes back already in words, a stale page's with
      // the toast that reloads it. The report's own refusals are worded here.
      refuse('code' in result ? result.error : refusalMessage(result));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report abuse</DialogTitle>
          <DialogDescription>
            Tell the label’s admins about a member who is abusing the board. The person you report
            is not told who reported them.
          </DialogDescription>
        </DialogHeader>
        {sent ? (
          <>
            <p role="status" className="m-0 min-w-0 text-base font-semibold">
              Report sent. Thank you.
            </p>
            <DialogFooter>
              <Button ref={closeRef} type="button" onClick={() => handleOpenChange(false)}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : (
          <Form {...form}>
            <form noValidate onSubmit={form.handleSubmit(ask)} className="min-w-0 space-y-4">
              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Username</FormLabel>
                    <FormControl>
                      <Input
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage role="alert" />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                  Cancel
                </Button>
                <Button ref={sendRef} type="submit" disabled={isSending}>
                  {isSending ? 'Sending…' : 'Send report'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
        <BoardConfirm
          open={isAsking}
          onOpenChange={setIsAsking}
          title={`Report @${reported} for abuse?`}
          description={`The label’s admins will be told. @${reported} is not told who reported them.`}
          confirmLabel="Send report"
          restoreFocus={restoreFocus}
          onConfirm={send}
        />
      </DialogContent>
    </Dialog>
  );
};
