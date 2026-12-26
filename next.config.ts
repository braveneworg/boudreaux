import { MERCH_STORE_URL } from './src/lib/constants/external-links';
import { IMAGE_VARIANT_DEVICE_SIZES } from './src/lib/constants/image-variants';

import type { NextConfig } from 'next';

// We previously emitted a single-width LCP banner preload via an HTTP
// `Link` response header. Because the rendered `<Image fill sizes="100vw">`
// in `BannerCarousel` resolves to a different variant from its responsive
// srcset depending on viewport (e.g. `_w1080.webp` on desktop), the fixed
// `_w750` preload was almost never consumed by the rendered image,
// surfacing as "preloaded but not used" warnings. We now rely on
// `next/image`'s built-in `priority` preload on the initial banner slide,
// which emits matching `imagesrcset`/`imagesizes` so the browser's preload
// picker selects the same variant the rendered `<img>` will use.

// Build the Content-Security-Policy header value based on environment.
// Known widenings and why they remain:
//   - 'unsafe-inline' on script-src/style-src: Next.js inlines small runtime
//     scripts and CSS-in-JS. Moving to a nonce-based CSP requires wiring
//     `headers()` into middleware so the nonce is per-request.
//   - 'unsafe-eval' is required by Next.js HMR in dev only. Production
//     drops it by default (modern Stripe.js no longer needs eval).
//     Escape hatch: set CSP_ALLOW_UNSAFE_EVAL=true to restore the legacy
//     widening without a code change if a third-party script regresses.
const buildContentSecurityPolicy = (): string => {
  const isDev = process.env.NODE_ENV !== 'production';
  const allowUnsafeEval = isDev || process.env.CSP_ALLOW_UNSAFE_EVAL === 'true';

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(allowUnsafeEval ? ["'unsafe-eval'"] : []),
    'https://challenges.cloudflare.com',
    'https://cdn.fakefourrecords.com',
    'https://js.stripe.com',
  ].join(' ');

  const cspParts = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    // Next.js requires 'unsafe-inline' for CSS-in-JS / <style jsx>.
    "style-src 'self' 'unsafe-inline' https://cdn.fakefourrecords.com",
    // Tight img-src: enumerate the CDN + S3 rather than allowing any https:.
    // This prevents the page from being weaponized as a tracking pixel relay.
    "img-src 'self' data: blob: https://cdn.fakefourrecords.com https://*.s3.amazonaws.com https://*.amazonaws.com https://challenges.cloudflare.com https://www.gravatar.com",
    "font-src 'self' data: https://cdn.fakefourrecords.com",
    // Third-party iframes we embed: Turnstile + Stripe.
    "frame-src 'self' https://challenges.cloudflare.com https://js.stripe.com https://hooks.stripe.com",
    "worker-src 'self' blob:",
    // Stripe API + Maps + own CDN. Add more connect targets here (do NOT use https:).
    "connect-src 'self' https://api.stripe.com https://maps.googleapis.com https://cdn.fakefourrecords.com https://*.s3.amazonaws.com https://*.amazonaws.com",
    // Restrict media to own CDN and S3 buckets (drop the wildcard https:).
    "media-src 'self' blob: https://cdn.fakefourrecords.com https://*.s3.amazonaws.com https://*.amazonaws.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  // In E2E builds, the app runs on http://localhost in CI/Playwright.
  // Forcing upgrade-insecure-requests would rewrite localhost URLs to HTTPS
  // and break client hydration/scripts in standalone test runs.
  const shouldUpgradeInsecureRequests =
    process.env.NODE_ENV === 'production' && process.env.SKIP_CDN_ASSET_PREFIX !== 'true';

  if (shouldUpgradeInsecureRequests) {
    cspParts.push('upgrade-insecure-requests');
  }

  return cspParts.join('; ');
};

// Build the full list of response-header rules. Split out from `headers()` so
// the config method stays within the function-length limit; behavior is identical.
//
// `/_next/static` deliberately has no rule here:
//   - Cache: Next.js already emits `public, max-age=31536000, immutable` for
//     hashed build assets. Overriding it triggers a dev-mode warning and
//     breaks HMR.
//   - CORS: in production `assetPrefix` points at the CDN, and
//     `scripts/sync-cdn.ts` uploads `.next/static` to S3, so browsers fetch
//     these files from CloudFront and the rules below never reach them. The
//     S3 bucket's CORS rule answers cross-origin font/chunk requests,
//     echoing only the apex and `www` origins (with `Vary: Origin`). Change
//     that rule, not this file, if the site gains another host. Without the
//     CDN prefix (dev, E2E) assets are same-origin and need no CORS header.
const buildResponseHeaders = () => [
  // Favicon — rarely changes; 1-day cache + 7-day SWR
  {
    source: '/favicon.ico',
    headers: [
      {
        key: 'Cache-Control',
        value: 'public, max-age=86400, stale-while-revalidate=604800',
      },
    ],
  },
  // Media assets proxied from CDN — content-addressed, safe to cache forever
  {
    source: '/media/:path*',
    headers: [
      {
        key: 'Cache-Control',
        value: 'public, max-age=31536000, immutable',
      },
    ],
  },
  {
    source: '/(.*)',
    headers: [
      {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
      },
      {
        key: 'X-Frame-Options',
        value: 'DENY',
      },
      {
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains; preload',
      },
      {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
      },
      {
        key: 'Permissions-Policy',
        value:
          'camera=(), microphone=(), geolocation=(), browsing-topics=(), payment=(self "https://js.stripe.com")',
      },
      {
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin',
      },
      {
        key: 'Content-Security-Policy',
        value: buildContentSecurityPolicy(),
      },
    ],
  },
];

const config = {
  // The shared wire contract (`@fakefour/job-contract`) and the Mongoose schemas
  // (`@fakefour/data-models`) ship raw TypeScript with no build step, so Next
  // must transpile them out of node_modules like app code.
  transpilePackages: ['@fakefour/job-contract', '@fakefour/data-models'],
  // Use full CDN URL for all static assets in production
  // This eliminates the need for NGINX redirects and avoids 301 caching issues
  // Skip CDN prefix for E2E builds so assets are served locally
  assetPrefix:
    process.env.NODE_ENV === 'production' && !process.env.SKIP_CDN_ASSET_PREFIX
      ? 'https://cdn.fakefourrecords.com'
      : undefined,
  devIndicators: false,
  // Next.js 16 blocks cross-origin requests to dev resources (e.g. HMR websocket)
  // unless the origin is explicitly allowed. E2E runs bind the dev server to
  // 127.0.0.1 (see playwright.config.ts) to avoid the macOS IPv6/IPv4 mismatch,
  // so we must allow that host explicitly. Without this, the HMR client fails
  // to connect and React never hydrates client components — the page stays
  // stuck on its server-rendered skeleton.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],

  // Configure images for direct CDN delivery.
  // Uses a global custom loader (`image-loader.ts`) so all <Image> components
  // produce direct CDN URLs instead of routing through /_next/image — which
  // does not exist on the CloudFront/S3 origin and would 403.
  images: {
    loader: 'custom',
    loaderFile: './src/lib/image-loader.ts',
    // Device sizes still inform srcset generation with custom loaders
    deviceSizes: [...IMAGE_VARIANT_DEVICE_SIZES],
    // Pin imageSizes to the same set we actually generate variants for.
    // Next.js builds srcset from `imageSizes ∪ deviceSizes`; leaving the
    // default `[16, 32, 48, 64, 96, 128, 256, 384]` causes the browser to
    // request widths like `_w256.webp` that the variant pipeline never wrote
    // to S3, surfacing as 403s on the CDN (no clean 404 due to bucket policy).
    imageSizes: [...IMAGE_VARIANT_DEVICE_SIZES],
    // Only allow SVG from our own CDN (we control the contents); block active
    // scripts inside optimized SVGs.
    dangerouslyAllowSVG: false,
    contentDispositionType: 'attachment',
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cdn.fakefourrecords.com',
        port: '',
        pathname: '/**',
      },
      // picsum.photos is used for placeholder/seed content only. It is a
      // third-party origin; if you do not use it in production, remove it.
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      // Wikimedia hosts artist bio images discovered during AI bio generation.
      // These are external; bio image components render them with `unoptimized`
      // so the custom CDN loader leaves their URLs untouched.
      {
        protocol: 'https',
        hostname: 'upload.wikimedia.org',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'commons.wikimedia.org',
        port: '',
        pathname: '/**',
      },
    ],
  },
  // Empty turbopack config to allow Turbopack builds (Next.js 16+ default)
  // while keeping webpack config for compatibility
  turbopack: {},
  webpack: (config: { module: { rules: unknown[] } }, { isServer }: { isServer: boolean }) => {
    // Handle Video.js worker files
    if (!isServer) {
      config.module.rules.push({
        test: /\.worker\.js$/,
        use: { loader: 'worker-loader' },
      });
    }
    return config;
  },
  // Output configuration
  output: 'standalone',
  // Only a local E2E run names a folder (playwright.config.ts): its dev server
  // would otherwise write over the one a developer has running here. Next.js
  // adds the folder's types to the tsconfig it is given, so it gets its own.
  ...(process.env.E2E_DIST_DIR && {
    distDir: process.env.E2E_DIST_DIR,
    typescript: { tsconfigPath: 'tsconfig.e2e.json' },
  }),
  // NOTE: trailingSlash set to false because Auth.js API routes don't work with trailing slashes
  // Auth.js expects /api/auth/session, not /api/auth/session/
  trailingSlash: false,

  // Optimize for production
  compress: true,

  // Body size limits
  // Note: For API routes like /api/tracks/metadata that need larger uploads,
  // the nginx config has location-specific client_max_body_size settings.
  // For local development, Next.js uses Node.js defaults which should handle larger files.
  serverExternalPackages: ['node-id3', 'winston'],
  experimental: {
    // The policy for agent-driven Next.js upgrades and for the reminders
    // `next dev` and `next build` print. `security`: a reminder appears only
    // while the installed release has a published advisory, and the upgrade
    // goes to the newest stable release of the earliest major that is clear
    // of them. That can be a minor or a major, not only a patch; a feature
    // release or a Future Default is never recommended for its own sake.
    // While this is on, `next dev` keeps its upgrade block in AGENTS.md.
    agentUpgrade: 'security',
    // CSS stays an external `<link>` on purpose. `inlineCss` was tried to
    // remove the stylesheet round-trip, but Next writes the sheet into every
    // document three times — the head `<style>` plus two copies in the RSC
    // payload (its docs call the duplication a known limitation) — and this
    // app's single Tailwind + video.js sheet is ~230 KiB, so each page carried
    // ~130 KiB gzipped of CSS on top of its HTML. Lighthouse's mobile model
    // cannot paint or start the preloaded LCP image until the whole document
    // has arrived, so the inlined copies cost more than the one cacheable,
    // preconnected CDN request they replaced.
    optimizePackageImports: ['lucide-react', 'date-fns', 'react-share', 'recharts'],
    serverActions: {
      // 50mb is required: raw digital files (FLAC/WAV) go through the
      // upload proxy API route (not governed by this limit), BUT the admin
      // release form can carry multi-MB base64 cover art extracted from
      // audio metadata (release-form.tsx handleMetadataExtracted) through
      // its Server Action submit. Do not lower without first routing that
      // cover art through the presigned-upload path.
      bodySizeLimit: '50mb',
    },
  },

  // Configure headers. CSP assembly and the header-rule list are lifted into
  // `buildContentSecurityPolicy` / `buildResponseHeaders` (module scope) to keep
  // this method within the function-length limit; output is identical.
  async headers() {
    return buildResponseHeaders();
  },

  async redirects() {
    return [
      // The standalone artist search page was folded into the index (its
      // combobox now lives on /artists); the old URL stays reachable.
      { source: '/artists/search', destination: '/artists', permanent: true },
      // Merch moved off-site; old links and bookmarks to the retired
      // placeholder page land on the store instead of a 404.
      { source: '/merch', destination: MERCH_STORE_URL, permanent: true },
    ];
  },

  // Configure rewrites if needed
  async rewrites() {
    return [
      // Serve /media/* assets from CDN so they resolve without a /public/media directory
      {
        source: '/media/:path*',
        destination: 'https://cdn.fakefourrecords.com/media/:path*',
      },
      {
        source: '/signin',
        destination: '/signup',
      },
      {
        source: '/success/signin',
        has: [
          {
            type: 'query',
            key: 'email',
          },
        ],
        destination: '/success/signup?email=:email*',
      },
    ];
  },
} satisfies NextConfig;

export default config;
