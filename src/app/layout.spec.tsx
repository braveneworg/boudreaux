/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, render, screen } from '@testing-library/react';

import RootLayout, { dynamic, metadata, viewport } from './layout';

// Mock next/font/local. The two class names are deliberately distinct:
// `variable` defines `--font-jost` (the theme's `--font-sans` reads it, so it
// belongs on <html>); `className` would set font-family directly and must not
// be used, or the theme and the class would be two competing mechanisms.
vi.mock('next/font/local', () => ({
  default: () => ({
    variable: 'mock-jost-variable',
    className: 'mock-jost-font',
  }),
}));

/** The <body> element of the rendered layout tree. */
const findBody = (jsx: React.JSX.Element): React.JSX.Element => {
  const children = jsx.props.children;
  return Array.isArray(children)
    ? children.find((c: React.JSX.Element) => c.type === 'body')
    : children;
};

/** The class list of an element, split on whitespace. */
const classesOf = (element: React.JSX.Element): string[] =>
  String(element.props.className ?? '').split(/\s+/);

// Mock CSS imports (vitest has css: false, but explicit mocks prevent resolution errors)
vi.mock('./globals.css', () => ({}));

// Mock child components
vi.mock('@/components/header/header', () => ({
  Header: () => <div data-testid="header">Header</div>,
}));

vi.mock('@/components/footer/footer', () => ({
  Footer: () => <div data-testid="footer">Footer</div>,
}));

vi.mock('@/components/providers', () => ({
  Providers: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="providers">{children}</div>
  ),
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: ({ position }: { position: string }) => (
    <div data-testid="toaster" data-position={position}>
      Toaster
    </div>
  ),
}));

describe('RootLayout', () => {
  describe('metadata export', () => {
    it('has correct title', () => {
      expect(metadata.title).toBe('Fake Four Inc.');
    });

    it('has correct description', () => {
      expect(metadata.description).toContain('Official site of Fake Four Inc.');
      expect(metadata.description).toContain('independent record label');
    });

    it('disables search indexing', () => {
      expect(metadata.robots).toEqual({
        index: false,
        follow: false,
      });
    });
  });

  describe('viewport export', () => {
    it('has correct width', () => {
      expect(viewport.width).toBe('device-width');
    });

    it('has correct initial scale', () => {
      expect(viewport.initialScale).toBe(1);
    });

    it('has correct maximum scale', () => {
      expect(viewport.maximumScale).toBe(5);
    });

    it('enables user scaling', () => {
      expect(viewport.userScalable).toBe(true);
    });
  });

  describe('route config', () => {
    // The app prerenders nothing; forcing dynamic rendering keeps request-time
    // APIs such as useSearchParams out of the static
    // export so the build does not fail with a CSR-bailout error.
    it('forces dynamic rendering for every route', () => {
      expect(dynamic).toBe('force-dynamic');
    });
  });

  describe('rendering', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('renders Header component', async () => {
      render(await RootLayout({ children: <div>Test</div> }));

      expect(screen.getByTestId('header')).toBeInTheDocument();
    });

    it('renders Footer component', async () => {
      render(await RootLayout({ children: <div>Test</div> }));

      expect(screen.getByTestId('footer')).toBeInTheDocument();
    });

    it('renders Toaster with bottom-center position', async () => {
      render(await RootLayout({ children: <div>Test</div> }));

      const toaster = screen.getByTestId('toaster');
      expect(toaster).toHaveAttribute('data-position', 'bottom-center');
    });

    it('offers no install-on-home-screen prompt, even to iOS Safari', async () => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      );

      render(await RootLayout({ children: <div>Test</div> }));

      // The prompt revealed itself in an effect; give it one to run.
      await act(async () => {});
      expect(screen.queryByText('Install Fake Four Inc.')).not.toBeInTheDocument();
    });

    it('wraps content in Providers', async () => {
      render(await RootLayout({ children: <div>Test</div> }));

      expect(screen.getByTestId('providers')).toBeInTheDocument();
    });

    it('renders children within main element', async () => {
      render(await RootLayout({ children: <div data-testid="child">Child Content</div> }));

      expect(screen.getByTestId('child')).toBeInTheDocument();
      expect(screen.getByText('Child Content')).toBeInTheDocument();
    });

    it('renders main element with correct classes', async () => {
      render(await RootLayout({ children: <div>Test</div> }));

      const main = screen.getByRole('main');
      expect(main).toHaveClass(
        'mx-auto',
        'flex',
        'flex-col',
        'w-full',
        // Sheet widened by its own xl padding (xl:px-6) so the torn edges clear
        // the content; the cap grows to match (7xl + 2×px-6 = 83rem), keeping
        // the content column itself at 80rem.
        'xl:max-w-[83rem]',
        'xl:px-6',
        'grow',
        'overflow-x-clip'
      );
    });

    it('paints the kraft desk on body and the torn sheet on main at xl', async () => {
      render(await RootLayout({ children: <div>Test</div> }));

      expect(document.body.className).toContain('xl:zine-desk');
      const main = document.querySelector('main');
      expect(main?.className).toContain('xl:zine-page-edges');
    });
  });

  describe('html structure', () => {
    it('renders html element with lang="en"', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });

      expect(jsx.props.lang).toBe('en');
    });

    it('renders html element with suppressHydrationWarning', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });

      expect(jsx.props.suppressHydrationWarning).toBe(true);
    });

    it('renders body with overflow-x-clip class', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });

      expect(findBody(jsx).props.className).toContain('overflow-x-clip');
    });

    it('renders body with layout classes', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });
      const body = findBody(jsx);

      expect(body.props.className).toContain('antialiased');
      expect(body.props.className).toContain('flex');
      expect(body.props.className).toContain('flex-col');
      expect(body.props.className).toContain('min-h-screen');
    });

    // The message board's page marks itself with `data-board-page`. Below
    // `md` nothing may be under it: a page that scrolls makes iOS Safari fold
    // its toolbar away, which resizes the board.
    describe('under the message board, below md', () => {
      it('is no taller than the window, so the page does not scroll', async () => {
        const jsx = await RootLayout({ children: <div>Test</div> });

        expect(classesOf(findBody(jsx))).toContain('max-md:has-data-board-page:min-h-dvh');
      });

      it('hides the footer, which would make the page scroll', async () => {
        const jsx = await RootLayout({ children: <div>Test</div> });

        expect(classesOf(findBody(jsx))).toContain('max-md:has-data-board-page:[&>footer]:hidden');
      });

      it('is the tan of the bar under the board where that bar shows, which Safari shows under its toolbar', async () => {
        const jsx = await RootLayout({ children: <div>Test</div> });

        expect(classesOf(findBody(jsx))).toContain(
          'max-md:has-data-[board-composer-bar=everywhere]:bg-menu-item-tan-200'
        );
      });

      it('stays white under the topic list, which has no bar under it', async () => {
        const jsx = await RootLayout({ children: <div>Test</div> });

        expect(classesOf(findBody(jsx))).not.toContain(
          'max-md:has-data-board-page:bg-menu-item-tan-200'
        );
      });
    });

    // The theme's `--font-sans` reads `--font-jost`, and Tailwind's preflight
    // reads `--font-sans` from `:root`, so the variable must be defined on
    // <html>: on <body> it is undefined where the root default resolves.
    it('defines the Jost CSS variable on the html element', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });

      expect(classesOf(jsx)).toContain('mock-jost-variable');
    });

    it('does not set the font with the loader class on body (the theme is the one mechanism)', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });

      expect(classesOf(findBody(jsx))).not.toContain('mock-jost-font');
    });

    it('renders body with suppressHydrationWarning', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });
      const body = findBody(jsx);

      expect(body.props.suppressHydrationWarning).toBe(true);
    });

    it('renders preconnect link for CDN', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });
      const children = jsx.props.children;
      const head = Array.isArray(children)
        ? children.find((c: React.JSX.Element) => c.type === 'head')
        : null;

      expect(head).toBeDefined();
      const links = head.props.children;
      const preconnect = Array.isArray(links)
        ? links.find((l: React.JSX.Element) => l.props?.rel === 'preconnect')
        : null;
      expect(preconnect).toBeDefined();
      expect(preconnect.props.href).toBe('https://cdn.fakefourrecords.com');
    });

    it('does not hint the Stripe origin globally', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });
      const children = jsx.props.children;
      const head = Array.isArray(children)
        ? children.find((c: React.JSX.Element) => c.type === 'head')
        : null;

      expect(head).toBeDefined();
      const links = head.props.children;
      // Stripe never loads on public pages — the checkout step preconnects
      // where loadStripe actually fires. A global hint is dead weight in
      // every page's head (flagged as an unused preconnect by Chrome).
      const stripeHint = Array.isArray(links)
        ? links.find((l: React.JSX.Element) => l.props?.href?.includes?.('js.stripe.com'))
        : null;
      expect(stripeHint).toBeUndefined();
    });

    it('renders font preload link for the cutout display font', async () => {
      const jsx = await RootLayout({ children: <div>Test</div> });
      const children = jsx.props.children;
      const head = Array.isArray(children)
        ? children.find((c: React.JSX.Element) => c.type === 'head')
        : null;

      expect(head).toBeDefined();
      const links = head.props.children;
      const preload = Array.isArray(links)
        ? links.find((l: React.JSX.Element) => l.props?.rel === 'preload' && l.props?.as === 'font')
        : null;
      expect(preload).toBeDefined();
      expect(preload.props.href).toBe('/media/FakeFourCutout-Regular.woff2');
      expect(preload.props.type).toBe('font/woff2');
      expect(preload.props.crossOrigin).toBe('anonymous');
    });
  });
});
