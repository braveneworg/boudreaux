/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import localFont from 'next/font/local';

import { Footer } from '@/components/footer/footer';
import { Header } from '@/components/header/header';
import { Providers } from '@/components/providers';
import { ServiceWorkerRegister } from '@/components/pwa/service-worker-register';
import { MAIN_CONTENT_ID, SkipNavLink } from '@/components/skip-nav-link';
import { Toaster } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';

import type { Metadata, Viewport } from 'next';

import './globals.css';

// Jost is the body font, loaded from the two variable-weight files in
// `./fonts` (latin subset, SIL OFL — see `fonts/Jost-LICENSE.txt`) rather than
// through `next/font/google`. The Google loader downloads the font while the
// app builds, so a failed download fails the build; with the files in the
// repo a build needs no network. They are still emitted to
// `_next/static/media` and served from the CDN like every other asset.
//
// We disable next/font's auto-preload because the loader would emit a
// `<link rel=preload>` for both files while first paint is mostly upright
// text (italic appears only in bio captions and legal notes).
// Preloading both would compete with the LCP image fetch for early
// bandwidth; the `@font-face` rules arrive with the (render-blocking)
// stylesheet, so the upright face is discovered at first style resolution
// anyway and `display: 'swap'` paints the fallback until it lands.
// `display: 'swap'` lets the page render with the fallback first and swap
// to Jost when the font is fetched, and `next/font`'s automatic
// `adjustFontFallback` (size-adjust descriptors on an Arial fallback)
// prevents the swap from causing layout shift.
//
// Only `jost.variable` is used, on <html>: it defines `--font-jost`, which
// globals.css's `@theme` reads for `--font-sans`, and Tailwind's preflight
// reads `--font-sans` for the document default. That one path covers every
// page and the `font-sans` utility alike; `jost.className` would be a second,
// competing mechanism (and `font-sans` subtrees would override it anyway).
const jost = localFont({
  src: [
    { path: './fonts/jost-latin-wght-normal.woff2', weight: '100 900', style: 'normal' },
    { path: './fonts/jost-latin-wght-italic.woff2', weight: '100 900', style: 'italic' },
  ],
  variable: '--font-jost',
  display: 'swap',
  preload: false,
});

// Client-side: Detect and warn about HTTPS/HTTP mismatch in development
/* v8 ignore next 7 -- development-only HTTPS localhost warning; requires specific window.location mock */
if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
  if (window.location.protocol === 'https:' && window.location.hostname === 'localhost') {
    console.error(
      '🚨 HTTPS DETECTED: You are accessing localhost via HTTPS. ' +
        'This will cause authentication and API issues. ' +
        'Please use http://localhost:3000 instead.'
    );
  }
}

/**
 * Render every route dynamically. The app is request-driven (auth/session,
 * per-user content, live DB data) and intentionally prerenders nothing — there
 * is no `generateStaticParams` anywhere. The root layout was previously dynamic
 * implicitly because it read the request `User-Agent` to pick a header layout;
 * that detection was removed once the header became viewport-responsive (CSS),
 * which let Next.js try to statically prerender pages and fail on request-time
 * APIs such as `useSearchParams()`. Declaring it
 * here restores the previous behavior explicitly, matching the per-page
 * `force-dynamic` already used on the home and admin routes.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fake Four Inc.',
  description:
    'Official site of Fake Four Inc., an independent record label based in New Haven, CT, dedicated to promoting innovative and genre-defying music from around the world.',
  applicationName: 'Fake Four Inc.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Fake Four Inc.',
  },
  icons: {
    apple: '/icons/apple-touch-icon.png',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: '#000000',
};

/**
 * What the body is under the message board, below `md`. The board's page
 * marks itself with `data-board-page`. Its frame is as tall as the window
 * with the toolbar showing (`board-frame.ts`) and the footer is under it,
 * so there:
 *
 * - the body's least height is that same window (`100svh`), which the page
 *   always reaches, in place of `min-h-screen`. That is `100vh`, on iOS the
 *   window with the toolbar folded away. Where it is taller than the header,
 *   the frame and the footer together, `main` grows under the board. On iOS
 *   18.5 the two windows are 82px apart and the footer is 92px, so this
 *   guards a margin of 10px and changes nothing that was measured;
 * - the body, and with it the page behind everything, is the footer's
 *   background colour. Safari (iOS 26 and later) shows the page past the
 *   window's bottom edge under its toolbar, and where the page has ended
 *   that was white under the footer.
 */
const UNDER_BOARD_PAGE_CLASS =
  'max-md:has-data-board-page:min-h-svh max-md:has-data-board-page:bg-zinc-950';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={jost.variable} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://cdn.fakefourrecords.com" />
        <link rel="dns-prefetch" href="https://cdn.fakefourrecords.com" />
        {/* No global Stripe hint: it shipped in every page's head but Stripe
            only loads at checkout — PurchaseCheckoutStep preconnects where
            loadStripe actually fires. */}
        {/* crossOrigin is mandatory: font fetches are CORS-mode, so omitting it makes Chrome double-fetch the file. */}
        <link
          rel="preload"
          href="/media/FakeFourCutout-Regular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body
        className={cn(
          'xl:zine-desk flex min-h-screen max-w-full flex-col overflow-x-clip antialiased',
          UNDER_BOARD_PAGE_CLASS
        )}
        suppressHydrationWarning
      >
        <Providers>
          <SkipNavLink />
          <Header />
          <main
            id={MAIN_CONTENT_ID}
            tabIndex={-1}
            className="xl:zine-page-edges mx-auto flex w-full grow flex-col overflow-x-clip outline-none xl:max-w-[83rem] xl:px-6"
          >
            {children}
          </main>
          <Footer />
        </Providers>
        <Toaster position="bottom-center" />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
