/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import config from './next.config';

interface HeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

const headerRules = async (): Promise<HeaderRule[]> => (await config.headers()) as HeaderRule[];

describe('next.config headers', () => {
  it('sets no Access-Control-Allow-Origin, leaving CDN asset CORS to the S3 bucket rule', async () => {
    const corsHeaders = (await headerRules()).flatMap(({ headers }) =>
      headers.filter(({ key }) => key.toLowerCase() === 'access-control-allow-origin')
    );

    expect(corsHeaders).toEqual([]);
  });

  it('adds no header rule for /_next/static, whose cache headers Next.js owns', async () => {
    const sources = (await headerRules()).map(({ source }) => source);

    expect(sources).not.toContain('/_next/static/:path*');
  });

  it('still sends the security headers on every route', async () => {
    const catchAll = (await headerRules()).find(({ source }) => source === '/(.*)');

    expect(catchAll?.headers.map(({ key }) => key)).toEqual(
      expect.arrayContaining([
        'X-Content-Type-Options',
        'X-Frame-Options',
        'Strict-Transport-Security',
        'Content-Security-Policy',
      ])
    );
  });

  it('lets the page connect to no realtime service, now that the live chat is gone', async () => {
    const catchAll = (await headerRules()).find(({ source }) => source === '/(.*)');
    const policy = catchAll?.headers.find(({ key }) => key === 'Content-Security-Policy')?.value;
    const connect = policy?.split(';').find((part) => part.trim().startsWith('connect-src'));

    expect(connect?.trim().split(' ')).toEqual([
      'connect-src',
      "'self'",
      'https://api.stripe.com',
      'https://maps.googleapis.com',
      'https://cdn.fakefourrecords.com',
      'https://*.s3.amazonaws.com',
      'https://*.amazonaws.com',
    ]);
  });

  // `interest-cohort` was the FLoC opt-out. FLoC was retired in 2022 and
  // Chrome no longer knows the token, so every page load logged
  // "Error with Permissions-Policy header: Unrecognized feature". The Topics
  // API replaced FLoC and is opted out of with `browsing-topics`.
  it('opts out of the Topics API with a feature name browsers still recognize', async () => {
    const catchAll = (await headerRules()).find(({ source }) => source === '/(.*)');
    const permissionsPolicy = catchAll?.headers.find(
      ({ key }) => key === 'Permissions-Policy'
    )?.value;

    expect(permissionsPolicy).toContain('browsing-topics=()');
    expect(permissionsPolicy).not.toContain('interest-cohort');
  });
});

describe('next.config CSS delivery', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
  });

  it('ships the stylesheet as an external, cacheable file rather than inlining it', async () => {
    // `experimental.inlineCss` writes the whole Tailwind sheet into every
    // document three times (the head <style> plus two copies in the RSC
    // payload), which was ~130 KiB gzipped per page on top of the HTML.
    const { default: productionConfig } = await import('./next.config');

    expect(productionConfig.experimental).not.toHaveProperty('inlineCss', true);
  });
});

describe('next.config agent upgrades', () => {
  it('keeps agent-driven upgrades on the security policy', () => {
    // `latest` and `experimental-future` would also recommend feature
    // releases and Future Defaults; `false` would silence the reminder that
    // the installed release has a published advisory.
    expect(config.experimental?.agentUpgrade).toBe('security');
  });
});

describe('next.config local packages', () => {
  it('transpiles the packages that ship raw TypeScript', () => {
    expect(config.transpilePackages).toEqual(['@fakefour/job-contract', '@fakefour/data-models']);
  });
});

interface RedirectRule {
  source: string;
  destination: string;
  permanent: boolean;
}

const redirectRules = async (): Promise<RedirectRule[]> =>
  (await config.redirects()) as RedirectRule[];

describe('next.config redirects', () => {
  it('sends the retired /merch page to the external shirt store for good', async () => {
    const merch = (await redirectRules()).find(({ source }) => source === '/merch');

    expect(merch).toEqual({
      source: '/merch',
      destination: 'https://fakefourshirts.com/',
      permanent: true,
    });
  });
});

describe('next.config build folder', () => {
  const configWith = async (distDir: string | undefined) => {
    vi.stubEnv('E2E_DIST_DIR', distDir);
    vi.resetModules();

    return (await import('./next.config')).default;
  };

  it.each([undefined, ''])(
    'is the one Next.js uses by itself when none is named (%j)',
    async (none) => {
      const { distDir, typescript } = await configWith(none);

      expect(distDir).toBeUndefined();
      expect(typescript?.tsconfigPath).toBeUndefined();
    }
  );

  it('is the one a local E2E run names, with a tsconfig Next.js may write to', async () => {
    const { distDir, typescript } = await configWith('.next/e2e');

    expect(distDir).toBe('.next/e2e');
    expect(typescript?.tsconfigPath).toBe('tsconfig.e2e.json');
  });
});
