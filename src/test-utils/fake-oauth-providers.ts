/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { AuthBrowser } from './auth-browser';

/** The social sign-ins the site offers. */
export type SocialProvider = 'apple' | 'facebook' | 'google' | 'twitter';

/** Who a provider says is signing in. */
export interface ProviderProfile {
  accountId: string;
  email: string;
  name: string;
}

/** Fake credentials for each provider, as the environment names them. */
export const FAKE_PROVIDER_ENV: Readonly<Record<string, string>> = {
  APPLE_CLIENT_ID: 'fake-apple-id',
  APPLE_CLIENT_SECRET: 'fake-apple-secret',
  FACEBOOK_CLIENT_ID: 'fake-facebook-id',
  FACEBOOK_CLIENT_SECRET: 'fake-facebook-secret',
  GOOGLE_CLIENT_ID: 'fake-google-id',
  GOOGLE_CLIENT_SECRET: 'fake-google-secret',
  TWITTER_CLIENT_ID: 'fake-twitter-id',
  TWITTER_CLIENT_SECRET: 'fake-twitter-secret',
};

const encoded = (part: object): string => Buffer.from(JSON.stringify(part)).toString('base64url');

/** An unsigned id token: the callback reads one it fetched itself without checking a signature. */
const idTokenOf = ({ accountId, email, name }: ProviderProfile): string =>
  [{ alg: 'none' }, { sub: accountId, email, name, email_verified: true }, {}]
    .map(encoded)
    .join('.');

const TOKENS = { access_token: 'fake-access', refresh_token: 'fake-refresh', expires_in: 3600 };

/** What each provider answers, by the start of the URL asked. The first that fits is used. */
const answersFor = (profile: ProviderProfile): Array<[url: string, answer: object]> => {
  const { accountId: id, email, name } = profile;
  const withIdToken = { ...TOKENS, id_token: idTokenOf(profile) };
  const facebookToken = { is_valid: true, app_id: 'fake-facebook-id', user_id: id };
  return [
    ['https://oauth2.googleapis.com/token', withIdToken],
    ['https://appleid.apple.com/auth/token', withIdToken],
    ['https://graph.facebook.com/debug_token', { data: facebookToken }],
    ['https://graph.facebook.com/me', { id, name, email, picture: { data: { url: null } } }],
    ['https://graph.facebook.com/', TOKENS],
    ['https://api.x.com/2/oauth2/token', TOKENS],
    ['https://api.x.com/2/users/me', { data: { id, name, confirmed_email: email } }],
  ];
};

/**
 * Have every provider say this is who signs in. Stubs the global `fetch`,
 * which nothing else in an auth contract calls.
 *
 * @throws From the stub, when a URL no provider owns is asked for.
 */
export const providersSay = (profile: ProviderProfile): void => {
  const answers = answersFor(profile);
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    const found = answers.find(([start]) => url.startsWith(start));
    if (!found) throw new Error(`No provider answers ${url}`);
    return Response.json(found[1]);
  });
};

/** Go to a provider and come back as it sends the visitor; answers where the site sends them next. */
const comeBackFrom = async (
  browser: AuthBrowser,
  provider: SocialProvider,
  leaving: Response
): Promise<string> => {
  const { url = '', ...refusal }: { url?: string } = await leaving.json();
  if (!url)
    throw new Error(`Not sent to ${provider}: ${leaving.status} ${JSON.stringify(refusal)}`);
  const state = new URL(url).searchParams.get('state') ?? '';
  const query = new URLSearchParams({ code: 'fake-code', state });
  const returned = await browser.get(`/callback/${provider}?${query.toString()}`);
  return returned.headers.get('location') ?? '';
};

/** Sign in with a provider, from the button to the page the visitor lands on. */
export const signInWith = async (browser: AuthBrowser, provider: SocialProvider): Promise<string> =>
  comeBackFrom(
    browser,
    provider,
    await browser.post('/sign-in/social', { provider, callbackURL: '/' })
  );

/** Connect a provider to the signed-in user's account, from their profile page. */
export const connect = async (browser: AuthBrowser, provider: SocialProvider): Promise<string> =>
  comeBackFrom(
    browser,
    provider,
    await browser.post('/link-social', { provider, callbackURL: '/profile' })
  );
