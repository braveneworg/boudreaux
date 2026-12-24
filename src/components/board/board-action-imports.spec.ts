/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { appSources, moduleNamed, moduleNamingsOf } from '@/test-utils/app-sources';
import type { AppSource, ModuleNaming } from '@/test-utils/app-sources';
import { lineOf } from '@/test-utils/repository-sources';

/**
 * Scans of the app's sources for what `boardActionCalls` exists to stop
 * being forgotten: a Server Action the board calls, imported past it, and
 * a board component saying a failure in an error toast of its own.
 *
 * They are searches of text, and each says below what it searches for. A
 * path put together at run time is not found. A comment that quotes such a
 * path is found: reword it.
 */

/**
 * `boardActionCalls`' module, as a path from `src`, and the entries that
 * take its place: both import the actions while the controls move from one
 * to the other.
 */
const SEAMS = [
  'components/board/board-action-calls.ts',
  'components/board/board-action-entries.ts',
];
/** `useBoardAction`'s module, which says a failure in a toast for the controls that have moved. */
const RUN = 'components/board/use-board-action.ts';
const BOARD_COMPONENTS = 'components/board/';

/** The directive that makes a module's exports Server Actions. */
const USE_SERVER = /^['"]use server['"];?\s*$/m;
/** A module of the board's own Server Actions, by where it is and what it is called. */
const BOARD_ACTION_MODULE_PATH = /^lib\/actions\/board-[\w-]+\.ts$/;
/** `toast.error` given anything but one plain string, whole and written on the spot. */
const FAILURE_IN_A_RAW_TOAST = /toast\.error(?!\(\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`$\n]*`)\s*\))/g;

/** The sources marked `'use server'`: the modules whose exports are Server Actions. */
const actionSources = (sources: AppSource[]): AppSource[] =>
  sources.filter(({ source }) => USE_SERVER.test(source));

const names = (sources: AppSource[]): string[] => sources.map(({ path }) => moduleNamed(path));

/** Each place a source names one of the modules in a quoted path, whatever comes before the file name. */
const namingsOf = (source: string, modules: string[]): ModuleNaming[] =>
  moduleNamingsOf(source).filter(({ module }) => modules.includes(module));

/** The lines of a source a pattern matches on. */
const linesOf = (source: string, pattern: RegExp): number[] =>
  [...source.matchAll(pattern)].map(({ index }) => lineOf(source, index));

describe('how the scans read a source', () => {
  it('takes a module to hold Server Actions when it is marked use server', () => {
    const sources = [
      { path: 'lib/actions/board-actions.ts', source: "/* header */\n'use server';\n" },
      { path: 'lib/actions/board-action-helpers.ts', source: "import 'server-only';\n" },
      { path: 'lib/utils/verify-turnstile.ts', source: '"use server"\n' },
      { path: 'components/board/board.tsx', source: "'use client';\n" },
    ];

    expect(names(actionSources(sources))).toEqual(['board-actions', 'verify-turnstile']);
  });

  it('sees a module named with an alias, a relative path, an extension or backticks', () => {
    const source = [
      "import { kickBoardMemberAction } from '@/lib/actions/board-moderation-actions';",
      'import * as board from "../../lib/actions/board-actions";',
      "export { postBoardMessageAction } from '@/app/lib/actions/board-actions';",
      'const later = await import(`@/lib/actions/board-actions.ts`);',
      "import type { Result } from '@/lib/actions/board-moderation-actions';",
    ].join('\n');
    const modules = ['board-actions', 'board-moderation-actions'];

    expect(namingsOf(source, modules).map(({ line }) => line)).toEqual([1, 2, 3, 4, 5]);
  });

  it('passes over a module that only shares part of a name, and a name that is no path', () => {
    const source = [
      "import { useBoardActions } from './use-board-actions';",
      "import { runBoardAction } from '@/lib/actions/board-action-helpers';",
      "const key = 'board-actions';",
    ].join('\n');

    expect(namingsOf(source, ['board-actions'])).toEqual([]);
  });

  it('sees toast.error given a failure’s words, bare, wrapped, or as a callback', () => {
    const source = [
      'toast.error(result.error);',
      'const say = ({ error }) => toast.error(error);',
      'run(change, done, toast.error);',
      'toast.error(`${result.error}`);',
      "toast.error('Not sent: ' + result.error);",
    ].join('\n');

    expect(linesOf(source, FAILURE_IN_A_RAW_TOAST)).toEqual([1, 2, 3, 4, 5]);
  });

  it('passes over toast.error given one plain string', () => {
    const source = ["toast.error('Enter a title.');", 'toast.error(`Enter a title.`);'].join('\n');

    expect(linesOf(source, FAILURE_IN_A_RAW_TOAST)).toEqual([]);
  });
});

describe('the Server Actions the board calls', () => {
  const sources = appSources();
  const everyActionModule = names(actionSources(sources));
  const seams = sources.filter(({ path }) => SEAMS.includes(path));
  /** The modules of Server Actions `boardActionCalls` and the entries import. */
  const held = [
    ...new Set(
      seams
        .flatMap(({ source }) => namingsOf(source, everyActionModule))
        .map(({ module }) => module)
    ),
  ];
  /** The board's own: marked `'use server'` and named `board-*`, directly under `lib/actions`. */
  const boardsOwn = names(
    actionSources(sources).filter(({ path }) => BOARD_ACTION_MODULE_PATH.test(path))
  );
  const boardComponents = sources.filter(
    ({ path }) => path.startsWith(BOARD_COMPONENTS) && !SEAMS.includes(path)
  );

  it('include the two modules of the board’s own actions the scan knows by name', () => {
    expect(boardsOwn).toEqual(
      expect.arrayContaining(['board-actions', 'board-moderation-actions'])
    );
  });

  it('are imported by boardActionCalls, every board-* module of them', () => {
    expect(
      boardsOwn.filter((module) => !held.includes(module)),
      'Add the module’s actions to boardActionCalls.'
    ).toEqual([]);
  });

  it('are named by no other source, for the modules boardActionCalls imports', () => {
    const elsewhere = sources
      .filter(({ path }) => !SEAMS.includes(path))
      .flatMap(({ path, source }) =>
        namingsOf(source, held).map(({ module, line }) => `${path}:${line} names ${module}`)
      );

    expect(elsewhere, 'Call the action through boardActionCalls.').toEqual([]);
  });

  it('reach a board component through boardActionCalls: none names a use-server module', () => {
    const direct = boardComponents.flatMap(({ path, source }) =>
      namingsOf(source, everyActionModule).map(
        ({ module, line }) => `${path}:${line} names ${module}`
      )
    );

    expect(direct, 'Add the action to boardActionCalls and call it through that.').toEqual([]);
  });

  it('have their failures said by toastBoardFailure: no board component hands toast.error anything but one plain string', () => {
    const raw = boardComponents
      .filter(({ path }) => path !== RUN)
      .flatMap(({ path, source }) =>
        linesOf(source, FAILURE_IN_A_RAW_TOAST).map((line) => `${path}:${line}`)
      );

    expect(raw, 'Say a failure with toastBoardFailure.').toEqual([]);
  });
});
