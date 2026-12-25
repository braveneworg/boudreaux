/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { tailwindRuleOf } from './tailwind-rule';

// Every class asked for here is one the site already ships, or one Tailwind
// writes nothing for: Tailwind reads spec files too, and a class written
// only here would add its rule to the site's stylesheet.
describe('what Tailwind writes for a class', () => {
  it('is one rule, at every width, for a class with no variant', async () => {
    const rule = await tailwindRuleOf('min-h-svh');

    expect({ ...rule, declarations: [...rule.declarations] }).toEqual({
      selector: '.min-h-svh',
      media: null,
      declarations: [['min-height', '100svh']],
    });
  });

  it('gives a length on the spacing scale in rem, so it can be compared with one written out', async () => {
    const { declarations } = await tailwindRuleOf('h-14.5');

    expect(declarations.get('height')).toBe('3.625rem');
  });

  it('leaves a length that was written out as it was written', async () => {
    const { declarations } = await tailwindRuleOf('h-[calc(100svh-3.625rem)]');

    expect(declarations.get('height')).toBe('calc(100svh - 3.625rem)');
  });

  it('says the widths a breakpoint keeps the rule to', async () => {
    const { media } = await tailwindRuleOf('xl:h-32');

    expect(media).toBe('(width >= 80rem)');
  });

  it('keeps what a variant adds to the selector', async () => {
    const { selector, media } = await tailwindRuleOf('max-md:has-data-board-page:min-h-svh');

    expect({ selector, media }).toEqual({
      selector: String.raw`.max-md\:has-data-board-page\:min-h-svh:has([data-board-page])`,
      media: '(width < 48rem)',
    });
  });

  it('is compiled with the site’s own theme, which names colours Tailwind does not', async () => {
    const { declarations } = await tailwindRuleOf('bg-menu-item-tan-100');

    expect(declarations.get('background-color')).toBe('var(--color-menu-item-tan-100)');
  });

  it('refuses a class Tailwind writes nothing for, by name', async () => {
    await expect(tailwindRuleOf('h-of-the-header')).rejects.toThrow(
      'Tailwind writes no rule for "h-of-the-header"'
    );
  });
});
