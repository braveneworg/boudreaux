/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
import { submitAbuseReportSchema } from './abuse-report-schema';

describe('submitAbuseReportSchema', () => {
  it('accepts a trimmed username', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: '  alice  ' });
    expect(result.success).toBe(true);
    const data = result.success ? result.data : null;
    expect(data?.reportedUsername).toBe('alice');
  });

  it('rejects an empty string', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: '' });
    expect(result.success).toBe(false);
  });

  it('rejects whitespace-only input', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: '   ' });
    expect(result.success).toBe(false);
  });

  // The report accepts every username the change form can create: one
  // shared limit, so a long username is no longer unreportable.
  it('accepts a username at the shared maximum', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: 'a'.repeat(100) });
    expect(result.success).toBe(true);
  });

  it('rejects a username past the shared maximum', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: 'a'.repeat(101) });
    expect(result.success).toBe(false);
  });
});
