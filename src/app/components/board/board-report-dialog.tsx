/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';
import type { SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { submitAbuseReportAction } from '@/lib/actions/submit-abuse-report-action';
import type { SubmitAbuseReportActionResult } from '@/lib/actions/submit-abuse-report-action';

interface BoardReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const NOT_SENT = 'The report was not sent. Try again.';

type ReportRefusal = Extract<SubmitAbuseReportActionResult, { success: false }>;

/** Why a report was refused, in the reader's words. */
const refusalMessage = ({ error, retryAfterSeconds, fieldErrors }: ReportRefusal): string => {
  const wait = retryAfterSeconds === undefined ? 'a little while' : `${retryAfterSeconds} seconds`;
  const messages = new Map<ReportRefusal['error'], string>([
    ['rate_limited', `You reported someone a moment ago. Try again in ${wait}.`],
    ['self_report', 'You cannot report your own account.'],
    ['unauthorized', 'Sign in to report abuse.'],
    ['invalid', fieldErrors?.reportedUsername?.[0] ?? 'Enter a username.'],
  ]);

  return messages.get(error) ?? NOT_SENT;
};

/**
 * Reports a member to the label's admins through the site's abuse reports.
 * It takes a username; the report is anonymous to the person reported. A
 * refusal is said under the field, and a report that went through replaces
 * the form with a line that says so.
 */
export const BoardReportDialog = ({ open, onOpenChange }: BoardReportDialogProps) => {
  const inputId = useId();
  const [username, setUsername] = useState('');
  const [refusal, setRefusal] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  // A username is often pasted from a message, where it carries its @.
  const reportedUsername = username.trim().replace(/^@/, '');

  const handleOpenChange = (next: boolean): void => {
    if (!next) {
      setUsername('');
      setRefusal('');
      setSent(false);
    }
    onOpenChange(next);
  };

  const submit = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (reportedUsername === '' || sending) return;

    setSending(true);
    setRefusal('');
    const result = await submitAbuseReportAction({ reportedUsername }).catch(() => null);
    setSending(false);
    if (result?.success) {
      setSent(true);
      return;
    }

    setRefusal(result === null ? NOT_SENT : refusalMessage(result));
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
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form noValidate onSubmit={(event) => void submit(event)} className="min-w-0 space-y-4">
            <div className="space-y-2">
              <Label htmlFor={inputId}>Username</Label>
              <Input
                id={inputId}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                aria-invalid={refusal !== ''}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setRefusal('');
                }}
              />
              {refusal !== '' && (
                <p role="alert" className="text-destructive text-sm">
                  {refusal}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={reportedUsername === '' || sending}>
                {sending ? 'Sending…' : 'Send report'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
