/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { submitAbuseReportAction } from '@/lib/actions/submit-abuse-report-action';
import type { SubmitAbuseReportActionResult } from '@/lib/actions/submit-abuse-report-action';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { BoardReportDialog } from './board-report-dialog';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({ submitAbuseReportAction: vi.fn() }));
// The dialog reaches the report through `boardActionCalls`, which also holds the board's own actions.
vi.mock('@/lib/actions/board-actions', () => ({}));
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

const submit = async (username: string): Promise<void> => {
  render(<BoardReportDialog open onOpenChange={onOpenChange} />);
  await userEvent.type(screen.getByLabelText('Username'), username);
  await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
};

beforeEach(() => {
  report.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('BoardReportDialog', () => {
  it('says the report is anonymous and goes to the label’s admins', () => {
    render(<BoardReportDialog open onOpenChange={onOpenChange} />);

    expect(screen.getByRole('dialog', { name: 'Report abuse' })).toHaveTextContent(
      'The person you report is not told who reported them.'
    );
  });

  it('reports the username that was typed, without its @', async () => {
    report.mockResolvedValueOnce({ success: true });

    await submit(' @ann ');

    expect(report.mock.calls).toEqual([[{ reportedUsername: 'ann' }]]);
    expect(await screen.findByText('Report sent. Thank you.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
  });

  it('asks for a username when none is typed, and sends nothing', async () => {
    render(<BoardReportDialog open onOpenChange={onOpenChange} />);

    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a username.');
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
