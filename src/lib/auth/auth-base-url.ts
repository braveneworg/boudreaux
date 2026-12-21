/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { getAuthUrl } from '@/lib/config/runtime-config';

import type { BetterAuthOptions } from 'better-auth';

/**
 * Resolve better-auth's base URL as a dynamic, per-request config so auth works
 * same-origin whether the app is served from the apex or the `www` subdomain
 * (host-only session cookies — no `crossSubDomainCookies` — require auth to stay
 * first-party). better-auth resolves the base URL from the request's `Host`
 * header — NGINX forwards the public host (`proxy_set_header Host $host`), and
 * better-auth ≥1.7 ignores `x-forwarded-host` unless
 * `advanced.trustedProxyHeaders` is set — when it matches `allowedHosts`, and
 * trusts those origins for CSRF. The allowlist —
 * the apex and any subdomain of it, derived from `AUTH_URL` — is what keeps an
 * injected host header from impersonating another origin; any other host
 * (localhost in dev/E2E, an unlisted preview) falls back to `AUTH_URL`,
 * preserving the previous static behavior there. Mirrors `auth-client.ts`,
 * which targets the served origin on the client.
 */
export const buildAuthBaseURL = (): BetterAuthOptions['baseURL'] => {
  const authUrl = getAuthUrl();
  if (!authUrl) {
    return undefined;
  }

  let parsed: URL;
  try {
    parsed = new URL(authUrl);
  } catch {
    // Malformed AUTH_URL — hand it back unchanged (static string baseURL).
    return authUrl;
  }

  const apexHost = parsed.host.replace(/^www\./, '');
  return {
    allowedHosts: [apexHost, `*.${apexHost}`],
    protocol: parsed.protocol === 'http:' ? 'http' : 'https',
    fallback: authUrl,
  };
};
