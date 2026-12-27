/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { submitAbuseReportAction } from '@/lib/actions/submit-abuse-report-action';
import type { SubmitAbuseReportActionResult } from '@/lib/actions/submit-abuse-report-action';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { boardQuestion, pendingAction } from '@/test-utils/press-and-confirm';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { BoardReportDialog } from './board-report-dialog';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({ submitAbuseReportAction: vi.fn() }));
// The dialog reaches the report through `BOARD_ACTIONS`, which also lists the board's own actions.
vi.mock('@/lib/actions/board-actions', () => ({}));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));

const report = vi.mocked(submitAbuseReportAction);

type Refusal = Omit<Extract<SubmitAbuseReportActionResult, { success: false }>, 'success'>;

/** Each way the action refuses a report, and what the reader is told. */
const refusals: Array<[Refusal, string]> = [
  [
    { error: 'rate_limited', retryAfterSeconds: 40 },
    'You reported someone a moment ago. Try again in 40 seconds.',
  ],
  [{ error: 'rate_limited' }, 'You reported someone a moment ago. Try again in a little while.'],
  [{ error: 'self_report' }, 'You cannot report your own account.'],
  [{ error: 'unauthorized' }, 'Sign in to report abuse.'],
  [
    { error: 'invalid', fieldErrors: { reportedUsername: ['No member has that username.'] } },
    'No member has that username.',
  ],
  [{ error: 'invalid' }, 'Enter a username.'],
  [{ error: 'unknown_error' }, 'The report was not sent. Try again.'],
];
const onOpenChange = vi.fn();

/** Type a username and press Send report: the dialog then asks before it sends. */
const ask = async (username: string): Promise<void> => {
  render(<BoardReportDialog open onOpenChange={onOpenChange} />, {
    wrapper: createQueryWrapper(),
  });
  await userEvent.type(screen.getByLabelText('Username'), username);
  await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
  await screen.findByRole('alertdialog');
};

/** Answer the question the dialog asks before it sends. */
const answer = (name: 'Send report' | 'Cancel'): Promise<void> =>
  userEvent.click(within(boardQuestion()).getByRole('button', { name }));

/** Type a username, press Send report, and say yes to the question. */
const submit = async (username: string): Promise<void> => {
  await ask(username);
  await answer('Send report');
};

/**
 * The form's own button, by what it says. While the question is up the
 * report dialog is hidden from role queries, so this throws, and a `waitFor`
 * around it waits, until the question has gone. Asked for by name alone it
 * would find the question's button, which says Send report too.
 */
const formButton = (name: 'Send report' | 'Sending…'): HTMLElement =>
  within(screen.getByRole('dialog', { name: 'Report abuse' })).getByRole('button', { name });

beforeEach(() => {
  report.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('BoardReportDialog', () => {
  it('says the report is anonymous and goes to the label’s admins', () => {
    render(<BoardReportDialog open onOpenChange={onOpenChange} />, {
      wrapper: createQueryWrapper(),
    });

    expect(screen.getByRole('dialog', { name: 'Report abuse' })).toHaveTextContent(
      'The person you report is not told who reported them.'
    );
  });

  it('asks before it sends, naming who is reported and saying they are not told by whom', async () => {
    await ask(' @ann ');

    expect(boardQuestion()).toHaveAccessibleName('Report @ann for abuse?');
    expect(boardQuestion()).toHaveAccessibleDescription(
      'The label’s admins will be told. @ann is not told who reported them.'
    );
  });

  it('sends nothing for the question being asked', async () => {
    await ask('ann');

    expect(report).not.toHaveBeenCalled();
  });

  it('sends nothing when the reader cancels, and keeps what was typed', async () => {
    await ask('ann');

    await answer('Cancel');

    expect(report).not.toHaveBeenCalled();
    expect(await screen.findByLabelText('Username')).toHaveValue('ann');
  });

  it('reports the username that was typed, without its @, once the reader says yes', async () => {
    report.mockResolvedValueOnce({ success: true });

    await submit(' @ann ');

    expect(report.mock.calls).toEqual([[{ reportedUsername: 'ann' }]]);
    expect(await screen.findByText('Report sent. Thank you.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
  });

  it('keeps the question up until the report has been answered', async () => {
    const { running, settle } = pendingAction();
    report.mockReturnValueOnce(running.then(() => ({ success: true })));

    await submit('ann');

    expect(boardQuestion()).toBeInTheDocument();
    settle();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('puts focus back on Send report when the reader cancels', async () => {
    await ask('ann');

    await answer('Cancel');

    await waitFor(() => expect(formButton('Send report')).toHaveFocus());
  });

  it('puts focus back on Send report when the report is refused', async () => {
    report.mockResolvedValueOnce({ success: false, error: 'self_report' });

    await submit('ann');

    await waitFor(() => expect(formButton('Send report')).toHaveFocus());
  });

  it('frees Send report once a report has been refused', async () => {
    report.mockResolvedValueOnce({ success: false, error: 'self_report' });

    await submit('ann');

    await waitFor(() => expect(formButton('Send report')).toBeEnabled());
  });

  describe('when the question is closed while the report is still on its way', () => {
    const closeWhileSending = async (): Promise<void> => {
      report.mockReturnValueOnce(pendingAction().running.then(() => ({ success: true })));
      await submit('ann');
      await answer('Cancel');
    };

    it('takes no other report until this one is answered', async () => {
      await closeWhileSending();

      await waitFor(() => expect(formButton('Sending…')).toBeDisabled());
    });

    it('puts focus in the username field, the button being off', async () => {
      await closeWhileSending();

      await waitFor(() => expect(screen.getByLabelText('Username')).toHaveFocus());
    });
  });

  it('moves focus to Close once the report is sent and the form is gone', async () => {
    report.mockResolvedValueOnce({ success: true });

    await submit('ann');

    // Two buttons close the dialog: the corner's, and the one under the line that says it was sent.
    await waitFor(() => expect(screen.getByText('Close', { selector: 'button' })).toHaveFocus());
  });

  it('asks for a username when none is typed, and sends nothing', async () => {
    render(<BoardReportDialog open onOpenChange={onOpenChange} />, {
      wrapper: createQueryWrapper(),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a username.');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(report).not.toHaveBeenCalled();
  });

  it('ties what is wrong to the field, for a reader who cannot see it', async () => {
    report.mockResolvedValueOnce({ success: false, error: 'self_report' });

    await submit('ann');

    const field = screen.getByLabelText('Username');
    const reason = await screen.findByRole('alert');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(reason.id);
  });

  it.each(refusals)('says why a report was refused: %o', async (refusal, message) => {
    report.mockResolvedValueOnce({ success: false, ...refusal });

    await submit('ann');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('says the report was not sent when the server could not be reached', async () => {
    report.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await submit('ann');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The report was not sent. Try again.'
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('tells a reader whose page is older than the deploy to reload, with a button that does', async () => {
    report.mockRejectedValueOnce(staleActionError());

    await submit('ann');

    expect(await screen.findByRole('alert')).toHaveTextContent(STALE_PAGE_MESSAGE);
    expect(vi.mocked(toast.error).mock.calls).toEqual([reloadToastCall()]);
  });
});
