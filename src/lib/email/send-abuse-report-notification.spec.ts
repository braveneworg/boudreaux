/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { buildAbuseReportEmailHtml } from './abuse-report-email-html';
import { buildAbuseReportEmailText } from './abuse-report-email-text';
import { sendAbuseReportNotificationEmail } from './send-abuse-report-notification';

vi.mock('server-only', () => ({}));

const sesSend = vi.hoisted(() => vi.fn());
const sendMail = vi.hoisted(() => vi.fn());
const logError = vi.hoisted(() => vi.fn());

vi.mock('@/lib/utils/ses-client', () => ({ sesClient: { send: sesSend } }));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { abuseReports: { info: vi.fn(), error: logError } },
}));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }));
vi.mock('@aws-sdk/client-ses', () => ({
  SendRawEmailCommand: class {
    constructor(readonly input: unknown) {}
  },
}));
vi.mock('./abuse-report-email-html', () => ({
  buildAbuseReportEmailHtml: vi.fn().mockReturnValue('<p>report</p>'),
}));
vi.mock('./abuse-report-email-text', () => ({
  buildAbuseReportEmailText: vi.fn().mockReturnValue('report'),
}));

const INPUT = {
  toEmail: 'admin@example.com',
  recipientUsername: 'admin1',
  reportedUsername: 'rowdy',
};

const REVIEW_URL =
  'https://example.test/signin?callbackUrl=%2Fadmin%2Fcommunity%2Freported-members';

beforeEach(() => {
  vi.stubEnv('EMAIL_FROM', 'noreply@example.test');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://example.test');
  sesSend.mockReset().mockResolvedValue({});
  sendMail.mockReset().mockResolvedValue({ message: Buffer.from('raw') });
  logError.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe('sendAbuseReportNotificationEmail', () => {
  it('links the HTML to the reported members page, through sign-in', async () => {
    await sendAbuseReportNotificationEmail(INPUT);

    expect(vi.mocked(buildAbuseReportEmailHtml).mock.calls.at(-1)?.[0]).toEqual({
      recipientUsername: 'admin1',
      reportedUsername: 'rowdy',
      moderationUrl: REVIEW_URL,
    });
  });

  it('links the plain text to the same page', async () => {
    await sendAbuseReportNotificationEmail(INPUT);

    expect(vi.mocked(buildAbuseReportEmailText).mock.calls.at(-1)?.[0].moderationUrl).toBe(
      REVIEW_URL
    );
  });

  it('sends the message to the admin and says it was sent', async () => {
    const sent = await sendAbuseReportNotificationEmail(INPUT);

    expect([sent, sesSend.mock.calls.at(-1)?.[0].input]).toEqual([
      true,
      {
        Source: 'noreply@example.test',
        Destinations: ['admin@example.com'],
        RawMessage: { Data: Buffer.from('raw') },
      },
    ]);
  });

  it('sends nothing, and says so, when no sender address is configured', async () => {
    vi.stubEnv('EMAIL_FROM', '');

    const sent = await sendAbuseReportNotificationEmail(INPUT);

    expect([sent, sesSend.mock.calls.length, logError.mock.calls.length]).toEqual([false, 0, 1]);
  });

  it('logs a failed send and passes the failure on to the caller', async () => {
    sesSend.mockRejectedValueOnce(new Error('SES is down'));

    await expect(sendAbuseReportNotificationEmail(INPUT)).rejects.toThrow('SES is down');
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
