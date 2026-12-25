/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { tailwindRuleOf } from '@/test-utils/tailwind-rule';

import { SITE_HEADER_HEIGHT } from './header-height';

interface HeightStep {
  /** The widths the step holds at; `null` for every width. */
  media: string | null;
  height: string | undefined;
}

/** What each class of a height does, as Tailwind compiles it: where it holds, and the height it gives. */
const stepsOf = (classes: string): Promise<HeightStep[]> =>
  Promise.all(
    classes.split(' ').map(async (className) => {
      const { media, declarations } = await tailwindRuleOf(className);

      return { media, height: declarations.get('height') };
    })
  );

describe('the site header’s height', () => {
  it('is 3.625rem, then 7.625rem from md, then 8rem from xl: 58, 122 and 128px', async () => {
    expect(await stepsOf(SITE_HEADER_HEIGHT.header)).toEqual([
      { media: null, height: '3.625rem' },
      { media: '(width >= 48rem)', height: '7.625rem' },
      { media: '(width >= 80rem)', height: '8rem' },
    ]);
  });

  it('leaves the window below it what the header does not take, at each of those widths', async () => {
    const header = await stepsOf(SITE_HEADER_HEIGHT.header);

    expect(await stepsOf(SITE_HEADER_HEIGHT.windowBelow)).toEqual(
      header.map(({ media, height }) => ({ media, height: `calc(100svh - ${height})` }))
    );
  });
});
