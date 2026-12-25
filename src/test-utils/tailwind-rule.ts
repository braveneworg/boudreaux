/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { compile } from 'tailwindcss';

/** The one rule Tailwind writes for a class. */
export interface TailwindRule {
  /** The selector as written: the class, and whatever its variants add to it. */
  selector: string;
  /** The widths the rule is kept to; `null` when it holds at every width. */
  media: string | null;
  /** The value the rule gives each property. */
  declarations: ReadonlyMap<string, string>;
}

const UTILITIES_LAYER = '@layer utilities';
const MEDIA = '@media ';
/** A length on Tailwind's spacing scale: so many steps of `--spacing`. */
const SPACING_STEPS = /calc\(var\(--spacing\) \* ([\d.]+)\)/g;
const SPACING_STEP = /--spacing: ([\d.]+)rem;/;

const SITE_STYLESHEET_DIRECTORY = path.join(import.meta.dirname, '../app');
const TAILWIND_DIRECTORY = path.join(import.meta.dirname, '../../node_modules/tailwindcss');
const TAILWIND_STYLESHEET = path.join(TAILWIND_DIRECTORY, 'index.css');

/** The site's stylesheet as Tailwind compiles it, with its own theme. */
const compileSiteStylesheet = (): ReturnType<typeof compile> =>
  compile(readFileSync(path.join(SITE_STYLESHEET_DIRECTORY, 'globals.css'), 'utf8'), {
    base: SITE_STYLESHEET_DIRECTORY,
    // Tailwind ships one stylesheet that holds its theme, preflight and
    // utilities. The site's other imports are plain CSS, which no class
    // comes from.
    loadStylesheet: async (id, base) =>
      id === 'tailwindcss'
        ? {
            path: TAILWIND_STYLESHEET,
            base: TAILWIND_DIRECTORY,
            content: readFileSync(TAILWIND_STYLESHEET, 'utf8'),
          }
        : { path: id, base, content: '' },
  });

/** The selector of a class: its name with every mark escaped. */
const selectorOf = (className: string): string =>
  `.${className.replaceAll(/[^\w-]/g, String.raw`\$&`)}`;

/**
 * How long one step of the spacing scale is in rem, as the theme in `css`
 * gives it. Tailwind writes that length only where a class built uses it,
 * so it is asked for only by a declaration that does.
 */
const spacingRemOf = (css: string): number => {
  const step = SPACING_STEP.exec(css)?.[1];
  if (step === undefined) {
    throw new Error('Tailwind’s theme names no length for a step of its spacing scale');
  }

  return Number(step);
};

/** What opened each block still open at `end`, outermost first. */
const blocksOpenAt = (css: string, end: number): string[] => {
  const open: string[] = [];
  let from = css.lastIndexOf(UTILITIES_LAYER, end);
  for (let index = from; index < end; index += 1) {
    const mark = css.charAt(index);
    if (mark === '{') open.push(css.slice(from, index).trim());
    if (mark === '}') open.pop();
    if (mark === '{' || mark === '}' || mark === ';') from = index + 1;
  }

  return open;
};

/** `property: value` pairs, each length on the spacing scale given in rem. */
const declarationsOf = (body: string, spacingRem: () => number): Map<string, string> =>
  new Map(
    body
      .split(';')
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration !== '')
      .map((declaration) => {
        const colon = declaration.indexOf(':');
        const value = declaration.slice(colon + 1).trim();

        return [
          declaration.slice(0, colon).trim(),
          value.replaceAll(
            SPACING_STEPS,
            (_, steps: string) => `${Number(steps) * spacingRem()}rem`
          ),
        ];
      })
  );

/**
 * The rule Tailwind writes for `className`, compiled from the site's own
 * stylesheet (`src/app/globals.css`), so the theme is the one the pages get.
 * A spec reads it to prove what a class does, where the DOM it runs on has
 * no stylesheet: that two classes written apart give the same length, or
 * which attribute a `has-*` variant waits for.
 *
 * A length on the spacing scale is given in rem (`h-14.5` is `3.625rem`),
 * so it can be compared with one that was written out. It reads the rule's
 * own declarations; a class that writes more than one rule gives its first.
 *
 * Throws, naming the class, when Tailwind writes nothing for it.
 */
export const tailwindRuleOf = async (className: string): Promise<TailwindRule> => {
  const compiler = await compileSiteStylesheet();
  const css = compiler.build([className]);
  const start = css.indexOf(selectorOf(className), css.lastIndexOf(UTILITIES_LAYER));
  if (start < 0) {
    throw new Error(`Tailwind writes no rule for "${className}"`);
  }

  const opens = css.indexOf('{', start);
  const media = blocksOpenAt(css, start)
    .filter((block) => block.startsWith(MEDIA))
    .map((block) => block.slice(MEDIA.length));

  return {
    selector: css.slice(start, opens).trim(),
    media: media.length > 0 ? media.join(' and ') : null,
    declarations: declarationsOf(css.slice(opens + 1, css.indexOf('}', opens)), () =>
      spacingRemOf(css)
    ),
  };
};
