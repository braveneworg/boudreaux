/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { buildAuthBaseURL } from './auth-base-url';

vi.mock('server-only', () => ({}));

/** The base URL config for a site served at this `AUTH_URL`. */
const servedAt = (authUrl: string): ReturnType<typeof buildAuthBaseURL> => {
  vi.stubEnv('AUTH_URL', authUrl);
  return buildAuthBaseURL();
};

describe('buildAuthBaseURL', () => {
  // better-auth then takes the base URL from the served host (apex or any
  // subdomain), so auth stays same-origin and host-only cookies are set
  // first-party; the allowlist is what keeps it injection-safe.
  it('trusts the apex and its subdomains', () => {
    expect(servedAt('https://fakefourrecords.com')).toEqual({
      allowedHosts: ['fakefourrecords.com', '*.fakefourrecords.com'],
      protocol: 'https',
      fallback: 'https://fakefourrecords.com',
    });
  });

  it('strips a www prefix so the apex and www resolve to the same allowlist', () => {
    expect(servedAt('https://www.fakefourrecords.com')).toMatchObject({
      allowedHosts: ['fakefourrecords.com', '*.fakefourrecords.com'],
      fallback: 'https://www.fakefourrecords.com',
    });
  });

  it('keeps http for a localhost AUTH_URL so dev and E2E stay on http', () => {
    expect(servedAt('http://localhost:3000')).toMatchObject({
      allowedHosts: ['localhost:3000', '*.localhost:3000'],
      protocol: 'http',
    });
  });

  it('is nothing when AUTH_URL is unset', () => {
    expect(servedAt('')).toBeUndefined();
  });

  it('passes a malformed AUTH_URL through unchanged', () => {
    expect(servedAt('not-a-valid-url')).toBe('not-a-valid-url');
  });
});
