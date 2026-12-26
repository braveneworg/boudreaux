/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  appLocations,
  CONFIG,
  isRegexLocation,
  limitReqLines,
  proxyDirectives,
  regexMatches,
  resolveLocation,
} from './nginx-conf-reader';

/**
 * Guard for the production reverse-proxy config. nginx.conf is baked into the
 * nginx image at deploy time and never exercised by CI E2E (which talks to the
 * standalone server directly), so routing regressions only surface in prod.
 *
 * The regression this guards against: the OAuth callback
 * (`/api/auth/callback/<provider>`) once sat behind a 5-requests-per-minute
 * per-IP zone. Apple's `form_post` callback costs two hits (POST, then a 302
 * to the same URL as GET), so any two sign-ins inside a minute produced a
 * bare nginx 429 and both Google and Apple sign-in failed.
 */

// Every provider `social-providers-config.ts` can wire; a callback that lands
// in a strict zone fails the OAuth round-trip (docs/lessons/nginx/).
const OAUTH_CALLBACK_PATHS = [
  '/api/auth/callback/google',
  '/api/auth/callback/apple',
  '/api/auth/callback/facebook',
  '/api/auth/callback/twitter',
] as const;

const SESSION_PATH = '/api/auth/get-session';

describe('nginx.conf rate-limit zones', () => {
  it('defines no strict `auth` zone', () => {
    expect(CONFIG).not.toMatch(/zone=auth[\s:]/);
  });

  // The location it limited went with the app's Stripe webhook route
  // (docs/adr/0038); a zone nothing uses would read as a limit in force.
  it('defines no `webhook` zone', () => {
    expect(CONFIG).not.toMatch(/zone=webhook[\s:]/);
  });

  it('keeps the general /api/ zone defined', () => {
    expect(CONFIG).toMatch(/limit_req_zone \$binary_remote_addr zone=api:/);
  });

  // An admin edit page mounts ~6 /api/ calls; list → edit → list → edit inside
  // a second, or two quick reloads, plus the client's retry wave, drained the
  // old burst=20 and 429'd the bio-generation status read (2026-09-21).
  it('gives the /api/ location burst headroom for an admin page mount', () => {
    const location = resolveLocation(appLocations, '/api/artists/x/bio-generation');
    const burst = Number(/limit_req zone=api burst=(\d+)/.exec(location?.body ?? '')?.[1]);

    expect(burst).toBeGreaterThanOrEqual(50);
  });

  // ADR-0013: 10 r/s sustained, burst 50 per IP is the anonymous AND admin
  // /api/ budget — a decision, not an accident. Change it on purpose.
  it('pins the /api/ budget at 10 r/s, burst 50', () => {
    const location = resolveLocation(appLocations, '/api/artists/search');

    expect(CONFIG).toMatch(/limit_req_zone \$binary_remote_addr zone=api:10m rate=10r\/s;/);
    expect(limitReqLines(location)).toEqual(['limit_req zone=api burst=50 nodelay;']);
  });

  it('defines a per-IP session zone at 30 r/s', () => {
    expect(CONFIG).toMatch(/limit_req_zone \$binary_remote_addr zone=session:10m rate=30r\/s;/);
  });
});

describe('nginx.conf session-read routing', () => {
  it('serves /api/auth/get-session from its own exact-match location', () => {
    const location = resolveLocation(appLocations, SESSION_PATH);

    expect(location).toMatchObject({ modifier: '=', pattern: SESSION_PATH });
  });

  it('limits /api/auth/get-session by the session zone only', () => {
    const location = resolveLocation(appLocations, SESSION_PATH);

    expect(limitReqLines(location)).toEqual(['limit_req zone=session burst=150 nodelay;']);
  });

  it('proxies /api/auth/get-session exactly like the /api/ location', () => {
    const session = resolveLocation(appLocations, SESSION_PATH);
    const api = resolveLocation(appLocations, '/api/artists/search');

    expect(proxyDirectives(session)).toEqual(proxyDirectives(api));
    expect(proxyDirectives(session).length).toBeGreaterThan(0);
  });

  it.each(['/api/auth/sign-in/social', '/api/auth/sign-out', `${SESSION_PATH}/x`])(
    '%s stays in the general /api/ location',
    (path) => {
      const location = resolveLocation(appLocations, path);

      expect(location).toMatchObject({ modifier: '', pattern: '/api/' });
    }
  );
});

describe('nginx.conf OAuth callback routing', () => {
  it.each(OAUTH_CALLBACK_PATHS)('%s is served by the general /api/ prefix location', (path) => {
    const location = resolveLocation(appLocations, path);

    expect(location).toMatchObject({ modifier: '', pattern: '/api/' });
  });

  it.each(OAUTH_CALLBACK_PATHS)('%s is limited only by the general api zone', (path) => {
    const location = resolveLocation(appLocations, path);

    expect(location?.body).toMatch(/limit_req zone=api\b/);
  });

  it.each(OAUTH_CALLBACK_PATHS)('%s is captured by no regex location', (path) => {
    const captors = appLocations
      .filter(isRegexLocation)
      .filter((location) => regexMatches(location, path))
      .map(({ pattern }) => pattern);

    expect(captors).toEqual([]);
  });
});

describe('nginx.conf Stripe webhook', () => {
  // The app has no Stripe webhook route (docs/adr/0038): Stripe posts to the
  // Lambda behind API Gateway, never to this nginx. A location for the old
  // path would look like a route.
  it('names /api/stripe/webhook nowhere', () => {
    expect(CONFIG).not.toContain('/api/stripe/webhook');
  });

  it('leaves /api/stripe/webhook to the general /api/ location', () => {
    const location = resolveLocation(appLocations, '/api/stripe/webhook');

    expect(location).toMatchObject({ modifier: '', pattern: '/api/' });
  });
});

describe('nginx.conf security headers', () => {
  // Mirrors the next.config.ts check: `interest-cohort` (FLoC) is a retired
  // token Chrome reports as an unrecognized feature; `browsing-topics` is the
  // Topics API opt-out that replaced it.
  it('opts out of the Topics API with a feature name browsers still recognize', () => {
    const permissionsPolicy = /add_header Permissions-Policy "([^"]*)"/.exec(CONFIG)?.[1];

    expect(permissionsPolicy).toContain('browsing-topics=()');
    expect(permissionsPolicy).not.toContain('interest-cohort');
  });
});

describe('nginx.conf location resolver (parser sanity)', () => {
  it('sees the exact-match health check location ahead of the catch-all', () => {
    const location = resolveLocation(appLocations, '/health');

    expect(location).toMatchObject({ modifier: '=', pattern: '/health' });
  });

  it('sees the regex bundle-download location ahead of the /api/ prefix', () => {
    const location = resolveLocation(appLocations, '/api/releases/abc123/download/bundle');

    expect(location?.modifier).toBe('~');
  });

  it('sees the upload prefix location', () => {
    const location = resolveLocation(appLocations, '/api/tracks/metadata');

    expect(location?.body).toMatch(/limit_req zone=upload\b/);
  });

  it('falls back to the catch-all location for pages', () => {
    const location = resolveLocation(appLocations, '/releases');

    expect(location).toMatchObject({ modifier: '', pattern: '/' });
  });
});
