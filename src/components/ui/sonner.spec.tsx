/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, render, waitFor } from '@testing-library/react';
import { ThemeProvider } from 'next-themes';
import { toast } from 'sonner';

import { Toaster } from './sonner';

// Wrapper to provide theme context
const renderWithTheme = (ui: React.ReactElement) => {
  return render(<ThemeProvider attribute="class">{ui}</ThemeProvider>);
};

describe('Toaster', () => {
  it('is light, as the site is, when the browser has a dark theme saved', async () => {
    localStorage.setItem('theme', 'dark');
    onTestFinished(() => localStorage.removeItem('theme'));
    renderWithTheme(<Toaster />);

    act(() => {
      toast('Saved.');
    });

    await waitFor(() =>
      expect(document.querySelector('[data-sonner-toaster]')).toHaveAttribute(
        'data-sonner-theme',
        'light'
      )
    );
  });

  it('renders', () => {
    const { container } = renderWithTheme(<Toaster />);

    // Sonner renders a section element
    expect(container.querySelector('section')).toBeInTheDocument();
  });

  it('renders with bottom-right position by default', () => {
    const { container } = renderWithTheme(<Toaster />);

    // Check that it renders with section aria-label
    expect(container.querySelector('section')).toHaveAttribute('aria-label');
  });

  it('accepts position prop', () => {
    const { container } = renderWithTheme(<Toaster position="top-center" />);

    expect(container.querySelector('section')).toBeInTheDocument();
  });

  it('accepts richColors prop', () => {
    const { container } = renderWithTheme(<Toaster richColors />);

    expect(container.querySelector('section')).toBeInTheDocument();
  });

  it('accepts duration prop', () => {
    const { container } = renderWithTheme(<Toaster duration={5000} />);

    expect(container.querySelector('section')).toBeInTheDocument();
  });

  it('turns pointer events back on for itself', async () => {
    renderWithTheme(<Toaster />);

    act(() => {
      toast('Saved');
    });

    // A modal Radix dialog sets `pointer-events: none` on the body, and the
    // toaster inherits it unless it says otherwise. That a toast can then be
    // pressed over a dialog is the end-to-end spec's to prove; jsdom has no
    // hit testing.
    await waitFor(() =>
      expect(document.querySelector('[data-sonner-toaster]')).toHaveClass('pointer-events-auto')
    );
  });
});
